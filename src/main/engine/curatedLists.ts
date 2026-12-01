import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { CuratedList, CURATED_LIST_FILES } from '@shared/enums'
import { logger } from '../logger'

/**
 * Listas curadas de domínios. Carregadas sob demanda e mantidas em memória
 * como Set, porque o engine consulta isso a cada aba aberta.
 */
const cache = new Map<CuratedList, Set<string>>()

let resolvedDir: string | null = null

/**
 * Onde estão as listas.
 *
 * Empacotado é um caminho só. Fora disso, `app.getAppPath()` varia conforme
 * como o Electron foi invocado (raiz do projeto, `out/main`, …), então
 * procuramos nos candidatos plausíveis em vez de apostar em um.
 */
function listsDir(): string {
  if (resolvedDir) return resolvedDir

  const candidates = app.isPackaged
    ? [join(process.resourcesPath, 'domains-lists')]
    : [
        join(app.getAppPath(), 'resources', 'domains-lists'),
        join(app.getAppPath(), '..', '..', 'resources', 'domains-lists'),
        join(process.cwd(), 'resources', 'domains-lists')
      ]

  resolvedDir = candidates.find((dir) => existsSync(dir)) ?? candidates[0]
  logger.debug(`listas de domínios em ${resolvedDir}`)
  return resolvedDir
}

async function load(list: CuratedList): Promise<Set<string>> {
  const cached = cache.get(list)
  if (cached) return cached
  const fileName = CURATED_LIST_FILES[list].split('/').pop() as string
  try {
    const raw = await readFile(join(listsDir(), fileName), 'utf8')
    const domains = JSON.parse(raw) as string[]
    const set = new Set(domains.map((d) => d.toLowerCase().trim()).filter(Boolean))
    cache.set(list, set)
    logger.info(`lista ${list}: ${set.size} domínios`)
    return set
  } catch (e) {
    logger.warn(`não consegui carregar a lista ${list}: ${e}`)
    const empty = new Set<string>()
    cache.set(list, empty)
    return empty
  }
}

/** Casa o host da URL e também qualquer domínio-pai (`a.b.exemplo.com`). */
export async function isDomainBlockedInList(list: CuratedList, websiteUrl: string): Promise<boolean> {
  const set = await load(list)
  if (set.size === 0) return false
  let host: string
  try {
    host = new URL(websiteUrl).hostname.toLowerCase()
  } catch {
    return false
  }
  if (set.has(host)) return true
  const parts = host.split('.')
  for (let i = 1; i < parts.length - 1; i++) {
    if (set.has(parts.slice(i).join('.'))) return true
  }
  return false
}

export function clearCuratedListsCache(): void {
  cache.clear()
  resolvedDir = null
}
