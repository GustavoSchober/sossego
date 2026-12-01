import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { cp, rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { getNewFrictionItem, getEmptyWebsitesObj, getEmptyAppsObj } from '@shared/defaults'
import type { FrictionItem } from '@shared/types'
import { DIGITALZEN_DIR } from '../paths'
import { data, write } from '../storage/db'
import { logger } from '../logger'

/**
 * Importador do DigitalZen.
 *
 * Os dados dele ficam num LevelDB em `~/.DigitalZen/lowdb`. Como o formato dos
 * itens é o mesmo que usamos (foi de lá que o modelo veio), a importação é
 * quase uma cópia — só preenchemos os campos que são nossos (`timeWindows`) e
 * descartamos o que era de servidor (conta, assinatura, sync).
 *
 * O banco é copiado para um diretório temporário antes de abrir, porque o
 * LevelDB trava o diretório e o DigitalZen pode estar rodando.
 */

export interface ImportSummary {
  found: boolean
  frictionsImported: number
  settingsImported: boolean
  message: string
}

interface DigitalZenFrictionsModel {
  frictionsList?: Partial<FrictionItem>[]
}

async function readLevelDb(dir: string): Promise<Map<string, unknown>> {
  const { ClassicLevel } = await import('classic-level')
  const result = new Map<string, unknown>()
  const db = new ClassicLevel<string, string>(dir, { valueEncoding: 'utf8' })
  try {
    await db.open()
    for await (const [key, value] of db.iterator()) {
      try {
        result.set(key, JSON.parse(value))
      } catch {
        result.set(key, value)
      }
    }
  } finally {
    await db.close().catch(() => undefined)
  }
  return result
}

/** Normaliza um item do DigitalZen para o nosso formato. */
function adoptFriction(raw: Partial<FrictionItem>): FrictionItem {
  const base = getNewFrictionItem()
  return {
    ...base,
    ...raw,
    id: raw.id || base.id,
    appsObj: raw.appsObj ?? getEmptyAppsObj(),
    websitesObj: { ...getEmptyWebsitesObj(), ...(raw.websitesObj ?? {}) },
    // O DigitalZen agenda só por dia; faixas de horário são nossas.
    timeWindows: raw.timeWindows ?? [],
    blockScreenData: raw.blockScreenData ?? { reminders: [], isShowFunnySuggestion: true },
    // Travas não vêm junto: uma trava importada sem a senha original prenderia
    // o usuário para fora do próprio item.
    isActiveLockData: base.isActiveLockData,
    virtual: false,
    updatedAt: Date.now()
  }
}

export async function importFromDigitalZen(): Promise<ImportSummary> {
  const sourceDir = join(DIGITALZEN_DIR, 'lowdb')
  if (!existsSync(sourceDir)) {
    return {
      found: false,
      frictionsImported: 0,
      settingsImported: false,
      message: `Não encontrei o DigitalZen em ${DIGITALZEN_DIR}.`
    }
  }

  const tempDir = await mkdtemp(join(tmpdir(), 'sossego-import-'))
  const workDir = join(tempDir, 'lowdb')
  try {
    await cp(sourceDir, workDir, { recursive: true })
    // O LOCK copiado confunde o LevelDB; abrir uma cópia sem ele é mais limpo.
    await rm(join(workDir, 'LOCK'), { force: true })

    const entries = await readLevelDb(workDir)
    const d = data()
    let frictionsImported = 0
    let settingsImported = false

    const frictionsModel = entries.get('lowdb-frictions') as DigitalZenFrictionsModel | undefined
    const list = frictionsModel?.frictionsList ?? []
    for (const raw of list) {
      if (!raw || raw.virtual) continue
      const item = adoptFriction(raw)
      const existingIndex = d.frictions.findIndex((f) => f.id === item.id)
      if (existingIndex >= 0) d.frictions[existingIndex] = item
      else d.frictions.push(item)
      frictionsImported++
    }

    const clientConfig = entries.get('lowdb-client_config') as Record<string, unknown> | undefined
    if (clientConfig) {
      if (clientConfig.appUsageConfig) {
        Object.assign(d.settings.appUsageConfig, clientConfig.appUsageConfig)
      }
      if (clientConfig.appBehaviorConfig) {
        Object.assign(d.settings.appBehaviorConfig, clientConfig.appBehaviorConfig)
      }
      if (clientConfig.extensionsFeaturesConf) {
        Object.assign(d.settings.extensionsFeaturesConf, clientConfig.extensionsFeaturesConf)
      }
      if (clientConfig.notifications) {
        Object.assign(d.settings.notifications, clientConfig.notifications)
      }
      settingsImported = true
    }

    await write()
    const message =
      frictionsImported === 0 && !settingsImported
        ? 'Encontrei o DigitalZen, mas não havia nada para importar.'
        : `Importados ${frictionsImported} item(ns)${settingsImported ? ' e as configurações' : ''}. ` +
          'As travas não vieram junto — reconfigure as que você quiser manter.'
    logger.info(`importação do DigitalZen: ${message}`)
    return { found: true, frictionsImported, settingsImported, message }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    logger.error(`falha ao importar do DigitalZen: ${msg}`)
    return {
      found: true,
      frictionsImported: 0,
      settingsImported: false,
      message: `Não consegui ler os dados do DigitalZen: ${msg}`
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
  }
}
