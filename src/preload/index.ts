import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc'

/**
 * Ponte entre o renderer e o processo principal.
 *
 * O renderer não tem Node. Tudo que ele pode fazer passa por aqui, e esta
 * superfície é intencionalmente pequena: nenhuma função genérica de `invoke`,
 * só os canais que o app usa.
 */

const api = {
  getState: () => ipcRenderer.invoke(IPC.GET_STATE),
  getSnapshot: () => ipcRenderer.invoke(IPC.ENGINE_SNAPSHOT),

  frictions: {
    list: () => ipcRenderer.invoke(IPC.FRICTION_LIST),
    save: (item: unknown) => ipcRenderer.invoke(IPC.FRICTION_SAVE, item),
    remove: (id: string) => ipcRenderer.invoke(IPC.FRICTION_DELETE, id),
    toggle: (id: string, isActive: boolean, unlock?: unknown) =>
      ipcRenderer.invoke(IPC.FRICTION_TOGGLE, { id, isActive, unlock }),
    pause: (id: string, minutes: number) => ipcRenderer.invoke(IPC.FRICTION_PAUSE, { id, minutes })
  },

  locks: {
    challenge: (id: string) => ipcRenderer.invoke(IPC.LOCK_CHALLENGE, id),
    set: (args: unknown) => ipcRenderer.invoke(IPC.LOCK_SET, args),
    tryUnlock: (id: string, attempt: unknown) => ipcRenderer.invoke(IPC.LOCK_TRY_UNLOCK, { id, attempt })
  },

  focus: {
    get: () => ipcRenderer.invoke(IPC.FOCUS_GET),
    update: (patch: unknown) => ipcRenderer.invoke(IPC.FOCUS_UPDATE, patch),
    start: (patch: unknown) => ipcRenderer.invoke(IPC.FOCUS_START, patch),
    stop: (args?: unknown) => ipcRenderer.invoke(IPC.FOCUS_STOP, args ?? {}),
    skipPhase: () => ipcRenderer.invoke(IPC.FOCUS_SKIP_PHASE),
    history: (limit?: number) => ipcRenderer.invoke(IPC.FOCUS_HISTORY, limit),
    stats: () => ipcRenderer.invoke(IPC.FOCUS_STATS)
  },

  apps: {
    listInstalled: () => ipcRenderer.invoke(IPC.APPS_LIST_INSTALLED),
    listRunning: () => ipcRenderer.invoke(IPC.APPS_LIST_RUNNING),
    refresh: () => ipcRenderer.invoke(IPC.APPS_REFRESH)
  },

  settings: {
    get: () => ipcRenderer.invoke(IPC.SETTINGS_GET),
    update: (patch: unknown) => ipcRenderer.invoke(IPC.SETTINGS_UPDATE, patch)
  },

  extension: {
    status: () => ipcRenderer.invoke(IPC.EXT_STATUS)
  },

  system: {
    openExternal: (url: string) => ipcRenderer.invoke(IPC.OPEN_EXTERNAL, url),
    quit: () => ipcRenderer.invoke(IPC.QUIT),
    exportData: () => ipcRenderer.invoke(IPC.EXPORT_DATA),
    importData: () => ipcRenderer.invoke(IPC.IMPORT_DATA),
    importFromDigitalZen: () => ipcRenderer.invoke(IPC.IMPORT_FROM_DIGITALZEN)
  },

  /** Assina um evento vindo do processo principal. Devolve o cancelador. */
  on: (channel: string, listener: (payload: unknown) => void): (() => void) => {
    const allowed: string[] = [IPC.ENGINE_SNAPSHOT, IPC.EXT_STATUS_CHANGED, IPC.STATE_CHANGED]
    if (!allowed.includes(channel)) {
      throw new Error(`canal não permitido: ${channel}`)
    }
    const handler = (_e: unknown, payload: unknown): void => listener(payload)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
}

contextBridge.exposeInMainWorld('sossego', api)

export type SossegoApi = typeof api
