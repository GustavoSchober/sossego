import { ipcMain, shell, dialog, app } from 'electron'
import { IPC } from '@shared/ipc'
import { LockType } from '@shared/enums'
import { getNewFrictionItem } from '@shared/defaults'
import type { ClientSettings, FocusSession, FrictionItem } from '@shared/types'
import { data, exportToFile, importFromFile, write } from '../storage/db'
import { logger, setLogLevel } from '../logger'
import { getPlatform, refreshInstalledApps } from '../platform'
import {
  buildSnapshot, engineEvents, getLastSnapshot, isExtensionConnected
} from '../engine/engine'
import { clearMatchCache } from '../engine/matcher'
import { buildChallenge, isLockHolding, hashSecret, requestCooldown, verifyUnlock } from '../engine/locks'
import type { UnlockAttempt } from '../engine/locks'
import { getFocusSession, skipPhase, startFocus, stopFocus } from '../engine/focus'
import { notifyConfigChanged } from '../bridge/server'
import { quitApp, refreshTrayMenu } from '../windows/windowManager'
import { syncAutostart } from '../autostart'
import { importFromDigitalZen } from '../importers/digitalZen'

/**
 * Handlers IPC.
 *
 * Toda alteração que muda o que é bloqueado termina em `rulesChanged()`, que
 * limpa o cache do matcher e avisa a extensão. Esquecer isso é a origem mais
 * provável de "mudei a regra e nada aconteceu".
 */

function rulesChanged(): void {
  clearMatchCache()
  notifyConfigChanged()
  engineEvents.emit('rulesChanged')
}

/** Barra a alteração se a trava de emergência estiver segurando. */
function assertSettingsUnlocked(): void {
  if (isLockHolding(data().settings.emergencyLock)) {
    throw new Error('As configurações estão travadas.')
  }
}

export function registerIpcHandlers(): void {
  /* ------------------------------------------------------------ estado */

  ipcMain.handle(IPC.GET_STATE, () => ({
    frictions: data().frictions,
    settings: data().settings,
    focusSession: getFocusSession(),
    focusPoints: data().focusPoints,
    snapshot: getLastSnapshot(),
    platform: {
      name: getPlatform().name,
      capabilities: getPlatform().capabilities
    },
    appVersion: app.getVersion()
  }))

  ipcMain.handle(IPC.ENGINE_SNAPSHOT, () => buildSnapshot())

  /* --------------------------------------------------------- frictions */

  ipcMain.handle(IPC.FRICTION_LIST, () => data().frictions)

  ipcMain.handle(IPC.FRICTION_SAVE, async (_e, incoming: Partial<FrictionItem>) => {
    const d = data()
    const existing = incoming.id ? d.frictions.find((f) => f.id === incoming.id) : undefined

    if (existing) {
      // Item travado só aceita edição se a trava não estiver segurando.
      if (isLockHolding(existing.isActiveLockData, existing)) {
        throw new Error('Este item está travado.')
      }
      Object.assign(existing, incoming, { id: existing.id, updatedAt: Date.now() })
      await write()
      rulesChanged()
      return existing
    }

    const created = getNewFrictionItem({ ...incoming, id: undefined as unknown as string })
    created.id = incoming.id ?? created.id
    d.frictions.push(created)
    await write()
    rulesChanged()
    logger.info(`item criado: "${created.subject || created.id}"`)
    return created
  })

  ipcMain.handle(IPC.FRICTION_DELETE, async (_e, id: string) => {
    const d = data()
    const item = d.frictions.find((f) => f.id === id)
    if (!item) return false
    if (isLockHolding(item.isActiveLockData, item)) {
      throw new Error('Este item está travado e não pode ser apagado.')
    }
    d.frictions = d.frictions.filter((f) => f.id !== id)
    delete d.usage[id]
    await write()
    rulesChanged()
    logger.info(`item apagado: "${item.subject || id}"`)
    return true
  })

  ipcMain.handle(IPC.FRICTION_TOGGLE, async (_e, args: { id: string; isActive: boolean; unlock?: UnlockAttempt }) => {
    const item = data().frictions.find((f) => f.id === args.id)
    if (!item) throw new Error('item não encontrado')

    // Ligar nunca pede trava — a trava existe para dificultar o desligamento.
    if (!args.isActive && isLockHolding(item.isActiveLockData, item)) {
      const ok = args.unlock ? verifyUnlock(item.isActiveLockData, args.unlock, item) : false
      if (!ok) {
        return { ok: false, challenge: buildChallenge(item.isActiveLockData, item) }
      }
    }

    item.isActive = args.isActive
    item.updatedAt = Date.now()
    await write()
    rulesChanged()
    return { ok: true, item }
  })

  ipcMain.handle(IPC.FRICTION_PAUSE, async (_e, args: { id: string; minutes: number }) => {
    const { pauseItem } = await import('../engine/usage')
    const usage = await pauseItem(args.id, args.minutes)
    rulesChanged()
    return usage
  })

  /* -------------------------------------------------------------- lock */

  ipcMain.handle(IPC.LOCK_CHALLENGE, (_e, id: string) => {
    if (id === 'SETTINGS') return buildChallenge(data().settings.emergencyLock)
    const item = data().frictions.find((f) => f.id === id)
    if (!item) throw new Error('item não encontrado')
    return buildChallenge(item.isActiveLockData, item)
  })

  ipcMain.handle(IPC.LOCK_SET, async (_e, args: {
    id: string
    type: LockType
    lockLength?: number
    password?: string
    roastText?: string
  }) => {
    const target =
      args.id === 'SETTINGS'
        ? data().settings.emergencyLock
        : data().frictions.find((f) => f.id === args.id)?.isActiveLockData
    if (!target) throw new Error('alvo da trava não encontrado')

    target.type = args.type
    target.isLocked = true
    target.lockLength = args.lockLength ?? 0
    target.lockOpenUnixTime = 0
    if (args.password) target.passwordHash = hashSecret(args.password)
    if (args.type !== LockType.PASSWORD && args.type !== LockType.FRIEND) delete target.passwordHash
    if (args.roastText !== undefined) target.roastText = args.roastText

    await write()
    rulesChanged()
    logger.info(`trava "${args.type}" aplicada em ${args.id}`)
    return target
  })

  ipcMain.handle(IPC.LOCK_TRY_UNLOCK, async (_e, args: { id: string; attempt: UnlockAttempt }) => {
    if (args.id === 'COOLDOWN_REQUEST') throw new Error('use lock:challenge')
    const isSettings = args.id === 'SETTINGS'
    const item = isSettings ? undefined : data().frictions.find((f) => f.id === args.id)
    const lock = isSettings ? data().settings.emergencyLock : item?.isActiveLockData
    if (!lock) throw new Error('alvo da trava não encontrado')

    if (lock.type === LockType.COOLDOWN && lock.lockOpenUnixTime === 0 && item) {
      const opensAt = await requestCooldown(item.id)
      return { ok: false, challenge: { ...buildChallenge(lock, item), opensAt } }
    }

    if (!verifyUnlock(lock, args.attempt, item)) {
      return { ok: false, challenge: buildChallenge(lock, item) }
    }

    lock.isLocked = false
    lock.lockOpenUnixTime = 0
    await write()
    rulesChanged()
    return { ok: true }
  })

  /* ------------------------------------------------------------- foco */

  ipcMain.handle(IPC.FOCUS_GET, () => getFocusSession())

  ipcMain.handle(IPC.FOCUS_UPDATE, async (_e, patch: Partial<FocusSession>) => {
    Object.assign(data().focusSession, patch)
    await write()
    rulesChanged()
    return data().focusSession
  })

  ipcMain.handle(IPC.FOCUS_START, async (_e, patch: Partial<FocusSession>) => {
    const session = await startFocus(patch)
    rulesChanged()
    return session
  })

  ipcMain.handle(IPC.FOCUS_STOP, async (_e, args: { force?: boolean } = {}) => {
    const record = await stopFocus(args)
    rulesChanged()
    return record
  })

  ipcMain.handle(IPC.FOCUS_SKIP_PHASE, async () => {
    const phase = await skipPhase()
    rulesChanged()
    return phase
  })

  ipcMain.handle(IPC.FOCUS_HISTORY, (_e, limit = 100) => data().focusHistory.slice(0, limit))

  ipcMain.handle(IPC.FOCUS_STATS, () => {
    const history = data().focusHistory
    const now = Date.now()
    const dayMs = 24 * 60 * 60 * 1000
    const since = (days: number): number =>
      history.filter((r) => r.endedAt >= now - days * dayMs).reduce((sum, r) => sum + r.actualMinutes, 0)
    return {
      today: since(1),
      last7Days: since(7),
      last30Days: since(30),
      totalSessions: history.length,
      totalMinutes: history.reduce((sum, r) => sum + r.actualMinutes, 0),
      points: data().focusPoints
    }
  })

  /* ------------------------------------------------------------- apps */

  ipcMain.handle(IPC.APPS_LIST_INSTALLED, () => getPlatform().listInstalledApps())
  ipcMain.handle(IPC.APPS_LIST_RUNNING, () => getPlatform().listOpenWindows())
  ipcMain.handle(IPC.APPS_REFRESH, async () => {
    const apps = await refreshInstalledApps()
    data().installedAppsCache = apps
    await write()
    return apps
  })

  /* ---------------------------------------------------- configurações */

  ipcMain.handle(IPC.SETTINGS_GET, () => data().settings)

  ipcMain.handle(IPC.SETTINGS_UPDATE, async (_e, patch: Partial<ClientSettings>) => {
    assertSettingsUnlocked()
    const settings = data().settings
    // Merge raso por seção: a UI manda só a seção que mudou.
    for (const [key, value] of Object.entries(patch) as [keyof ClientSettings, unknown][]) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        Object.assign(settings[key] as object, value)
      } else {
        ;(settings as unknown as Record<string, unknown>)[key] = value
      }
    }
    await write()
    if (patch.logLevel) setLogLevel(patch.logLevel)
    if (patch.appUsageConfig) {
      refreshTrayMenu()
      if ('isLaunchOnStartup' in patch.appUsageConfig) {
        await syncAutostart(settings.appUsageConfig.isLaunchOnStartup)
      }
    }
    rulesChanged()
    return settings
  })

  /* --------------------------------------------------------- extensão */

  ipcMain.handle(IPC.EXT_STATUS, () => ({ connected: isExtensionConnected() }))

  /* --------------------------------------------------------- sistema */

  ipcMain.handle(IPC.OPEN_EXTERNAL, (_e, url: string) => shell.openExternal(url))
  ipcMain.handle(IPC.QUIT, () => quitApp())

  ipcMain.handle(IPC.EXPORT_DATA, async () => {
    const result = await dialog.showSaveDialog({
      title: 'Exportar dados do Sossego',
      defaultPath: `sossego-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (result.canceled || !result.filePath) return null
    exportToFile(result.filePath)
    return result.filePath
  })

  ipcMain.handle(IPC.IMPORT_DATA, async () => {
    assertSettingsUnlocked()
    const result = await dialog.showOpenDialog({
      title: 'Importar dados do Sossego',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    await importFromFile(result.filePaths[0])
    rulesChanged()
    return result.filePaths[0]
  })

  ipcMain.handle(IPC.IMPORT_FROM_DIGITALZEN, async () => {
    assertSettingsUnlocked()
    const summary = await importFromDigitalZen()
    rulesChanged()
    return summary
  })

  logger.info('handlers IPC registrados')
}
