/** Nomes dos canais IPC. Um lugar só, para main e renderer não divergirem. */
export const IPC = {
  // leitura
  GET_STATE: 'state:get',
  STATE_CHANGED: 'state:changed',
  ENGINE_SNAPSHOT: 'engine:snapshot',

  // frictions
  FRICTION_LIST: 'friction:list',
  FRICTION_SAVE: 'friction:save',
  FRICTION_DELETE: 'friction:delete',
  FRICTION_TOGGLE: 'friction:toggle',
  FRICTION_PAUSE: 'friction:pause',

  // locks
  LOCK_SET: 'lock:set',
  LOCK_TRY_UNLOCK: 'lock:tryUnlock',
  LOCK_CHALLENGE: 'lock:challenge',

  // foco
  FOCUS_GET: 'focus:get',
  FOCUS_UPDATE: 'focus:update',
  FOCUS_START: 'focus:start',
  FOCUS_STOP: 'focus:stop',
  FOCUS_SKIP_PHASE: 'focus:skipPhase',
  FOCUS_HISTORY: 'focus:history',
  FOCUS_STATS: 'focus:stats',

  // apps
  APPS_LIST_INSTALLED: 'apps:listInstalled',
  APPS_LIST_RUNNING: 'apps:listRunning',
  APPS_REFRESH: 'apps:refresh',

  // configurações
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',

  // extensão
  EXT_STATUS: 'ext:status',
  EXT_STATUS_CHANGED: 'ext:statusChanged',

  // tela de bloqueio
  BLOCK_SCREEN_DATA: 'blockScreen:data',
  BLOCK_SCREEN_CLOSE: 'blockScreen:close',

  // sistema
  OPEN_EXTERNAL: 'sys:openExternal',
  QUIT: 'sys:quit',
  EXPORT_DATA: 'sys:exportData',
  IMPORT_DATA: 'sys:importData',
  IMPORT_FROM_DIGITALZEN: 'sys:importFromDigitalZen'
} as const

/** Porta da ponte local com a extensão (a mesma do DigitalZen, 61626+1). */
export const BRIDGE_PORT = 61627
export const BRIDGE_HOST = '127.0.0.1'
