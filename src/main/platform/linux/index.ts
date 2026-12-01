import type { AppItem, WindowObj } from '@shared/types'
import type { PlatformAdapter, PlatformCapabilities } from '../types'
import { logger } from '../../logger'
import { buildExecIndex, getStartupWmClassIndex, listInstalledApps } from './desktopApps'
import * as gnome from './gnomeWayland'
import * as x11 from './x11'
import * as wlroots from './wlroots'
import { listProcessWindows, terminateProcess } from './processes'

type Strategy = 'gnome-wayland' | 'wlroots' | 'x11' | 'process'

let strategy: Strategy = 'process'
let appsCache: AppItem[] = []
let execIndex = new Map<string, string>()
/** StartupWMClass minúsculo → id do .desktop. */
let wmClassIndex = new Map<string, string>()
/** id do .desktop em minúsculo → id do .desktop com a grafia original. */
let appIdIndex = new Map<string, string>()
/** último segmento do id (`calculator`) → id do .desktop. */
let tailIndex = new Map<string, string>()

/**
 * Escolhe a estratégia de janelas na ordem do que é mais capaz para o que é
 * mais universal. A decisão é tomada uma vez, na inicialização.
 */
async function detectStrategy(): Promise<Strategy> {
  if (await gnome.isAvailable()) return 'gnome-wayland'
  if (await wlroots.isAvailable()) return 'wlroots'
  if (await x11.isAvailable()) return 'x11'
  return 'process'
}

const CAPABILITIES: Record<Strategy, PlatformCapabilities> = {
  'gnome-wayland': {
    windowEnumeration: true, windowTitles: true, canMinimize: true, canClose: true,
    strategy: 'GNOME Wayland (extensão Window Calls via DBus)'
  },
  wlroots: {
    windowEnumeration: true, windowTitles: true, canMinimize: true, canClose: true,
    strategy: 'Compositor wlroots (Sway/Hyprland)'
  },
  x11: {
    windowEnumeration: true, windowTitles: true, canMinimize: true, canClose: true,
    strategy: 'X11 (wmctrl/xdotool)'
  },
  process: {
    windowEnumeration: false, windowTitles: false, canMinimize: false, canClose: true,
    strategy: 'Lista de processos (/proc)',
    advice:
      'Sem acesso às janelas, só dá para encerrar o app — não minimizar — e regras por título de janela não funcionam. ' +
      `Instale a extensão do GNOME "Window Calls" (${gnome.WINDOW_CALLS_URL}) ou, no X11, o pacote wmctrl.`
  }
}

/**
 * Resolve o que o compositor reportou para o id do .desktop correspondente.
 *
 * O casamento no engine é case-insensitive, então devolver a chave crua já
 * funcionaria — mas resolver para o id real dá acesso ao nome e ao caminho do
 * executável, que o resto do app usa.
 */
function resolveAppId(reported: string): string {
  if (!reported) return ''
  const key = reported.toLowerCase()

  const byStartupWmClass = wmClassIndex.get(key)
  if (byStartupWmClass) return byStartupWmClass

  const exact = appIdIndex.get(key)
  if (exact) return exact

  const byExec = execIndex.get(key)
  if (byExec) return byExec

  // `brave-browser` casa com `com.brave.Browser` pelo último segmento.
  const byTail = tailIndex.get(key)
  if (byTail) return byTail

  return key
}

async function refreshApps(): Promise<AppItem[]> {
  appsCache = await listInstalledApps()
  execIndex = await buildExecIndex(appsCache)
  wmClassIndex = new Map(getStartupWmClassIndex())
  appIdIndex = new Map(appsCache.map((a) => [a.applicationUniqId.toLowerCase(), a.applicationUniqId]))
  tailIndex = new Map()
  for (const app of appsCache) {
    const tail = app.applicationUniqId.split('.').pop()?.toLowerCase()
    if (tail && !tailIndex.has(tail)) tailIndex.set(tail, app.applicationUniqId)
  }
  return appsCache
}

async function rawWindows(): Promise<WindowObj[]> {
  switch (strategy) {
    case 'gnome-wayland':
      return gnome.listWindows()
    case 'wlroots':
      return wlroots.listWindows()
    case 'x11':
      return x11.listWindows()
    default:
      return listProcessWindows(execIndex)
  }
}

export const linuxAdapter: PlatformAdapter = {
  name: 'linux',

  get capabilities() {
    return CAPABILITIES[strategy]
  },

  async listInstalledApps() {
    if (appsCache.length === 0) await refreshApps()
    return appsCache
  },

  async listOpenWindows() {
    if (appsCache.length === 0) await refreshApps()
    const windows = await rawWindows()
    return windows.map((w) => ({ ...w, applicationUniqId: resolveAppId(w.applicationUniqId) }))
  },

  async minimizeWindow(win) {
    switch (strategy) {
      case 'gnome-wayland':
        return gnome.minimizeWindow(win.sessionWindowId)
      case 'wlroots':
        return wlroots.minimizeWindow(win.sessionWindowId)
      case 'x11':
        return x11.minimizeWindow(win.sessionWindowId)
      default:
        // Sem janelas não há como minimizar; o caller deve escolher fechar.
        return false
    }
  },

  async closeWindow(win) {
    switch (strategy) {
      case 'gnome-wayland':
        return gnome.closeWindow(win.sessionWindowId)
      case 'wlroots':
        return wlroots.closeWindow(win.sessionWindowId)
      case 'x11':
        return x11.closeWindow(win.sessionWindowId)
      default:
        return win.pid ? terminateProcess(win.pid) : false
    }
  },

  async focusWindow(win) {
    switch (strategy) {
      case 'gnome-wayland':
        return gnome.activateWindow(win.sessionWindowId)
      case 'wlroots':
        return wlroots.activateWindow(win.sessionWindowId)
      case 'x11':
        return x11.activateWindow(win.sessionWindowId)
      default:
        return false
    }
  }
}

export async function initLinuxPlatform(): Promise<void> {
  strategy = await detectStrategy()
  await refreshApps()
  const caps = CAPABILITIES[strategy]
  logger.info(`estratégia de janelas: ${caps.strategy}`)
  if (caps.advice) logger.warn(caps.advice)
}

export const refreshInstalledApps = refreshApps
export const getCurrentStrategy = (): Strategy => strategy
