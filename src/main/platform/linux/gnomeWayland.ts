import type { WindowObj } from '@shared/types'
import { run, hasBinary } from '../exec'
import { logger } from '../../logger'

/**
 * GNOME no Wayland.
 *
 * O Wayland não deixa um app qualquer listar ou mexer nas janelas dos outros —
 * por design. A saída é a mesma que o DigitalZen usa: a extensão do GNOME
 * Shell "Window Calls", que publica isso em DBus.
 *
 *   https://extensions.gnome.org/extension/4724/window-calls/
 *
 * Sem ela, `isAvailable()` devolve false e o app cai na estratégia por
 * processo, que ainda bloqueia (fechando), só não enxerga título de janela.
 */

const DEST = 'org.gnome.Shell'
const PATH = '/org/gnome/Shell/Extensions/Windows'
const IFACE = 'org.gnome.Shell.Extensions.Windows'

export const WINDOW_CALLS_UUID = 'window-calls@domandoman.xyz'
export const WINDOW_CALLS_URL = 'https://extensions.gnome.org/extension/4724/window-calls/'

interface RawWindow {
  id: number
  pid: number
  title: string
  wm_class: string
  wm_class_instance: string
  focus: boolean
  in_current_workspace: boolean
  workspace: number
}

let sessionBus: import('dbus-next').MessageBus | null = null
let iface: import('dbus-next').ClientInterface | null = null
let dbusFailed = false

/** Conecta via dbus-next; se não der, o caller cai para o gdbus. */
async function getInterface(): Promise<import('dbus-next').ClientInterface | null> {
  if (iface) return iface
  if (dbusFailed) return null
  try {
    const dbus = await import('dbus-next')
    sessionBus = sessionBus || dbus.sessionBus()
    const obj = await sessionBus.getProxyObject(DEST, PATH)
    iface = obj.getInterface(IFACE)
    return iface
  } catch (e) {
    logger.debug(`dbus-next indisponível para Window Calls: ${e}`)
    dbusFailed = true
    return null
  }
}

/** Mesma chamada, porém pelo binário gdbus. Mais lento, mas sempre funciona. */
async function callViaGdbus(method: string, args: string[] = []): Promise<string | null> {
  if (!(await hasBinary('gdbus'))) return null
  const out = await run('gdbus', [
    'call', '--session', '--dest', DEST, '--object-path', PATH,
    '--method', `${IFACE}.${method}`, ...args
  ])
  if (out === null) return null
  // gdbus devolve `('<json>',)` — tiramos o invólucro da tupla.
  const match = out.trim().match(/^\('(.*)',?\)$/s)
  if (!match) return out.trim()
  return match[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\')
}

export async function isAvailable(): Promise<boolean> {
  try {
    const i = await getInterface()
    if (i) {
      await i.List()
      return true
    }
  } catch {
    // cai para o gdbus
  }
  return (await callViaGdbus('List')) !== null
}

export async function listWindows(): Promise<WindowObj[]> {
  let json: string | null = null
  try {
    const i = await getInterface()
    if (i) json = await i.List()
  } catch (e) {
    logger.debug(`List via dbus-next falhou, tentando gdbus: ${e}`)
    iface = null
  }
  if (!json) json = await callViaGdbus('List')
  if (!json) return []

  let raw: RawWindow[]
  try {
    raw = JSON.parse(json)
  } catch (e) {
    logger.warn(`resposta inesperada do Window Calls: ${e}`)
    return []
  }

  return raw.map((w) => ({
    sessionWindowId: w.id,
    // wm_class é o que temos aqui; quem resolve para o id do .desktop é o appResolver.
    applicationUniqId: (w.wm_class_instance || w.wm_class || '').toLowerCase(),
    winTitle: w.title || '',
    pid: w.pid,
    isFocused: !!w.focus
  }))
}

async function invoke(method: string, winId: string | number): Promise<boolean> {
  try {
    const i = await getInterface()
    if (i) {
      await (i as unknown as Record<string, (id: number) => Promise<void>>)[method](Number(winId))
      return true
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    // A janela já ter sumido não é erro — é o caso feliz.
    if (/not found|no such/i.test(msg)) return true
    logger.debug(`${method} via dbus-next falhou: ${msg}`)
    iface = null
  }
  return (await callViaGdbus(method, [String(winId)])) !== null
}

export const minimizeWindow = (winId: string | number): Promise<boolean> => invoke('Minimize', winId)
export const closeWindow = (winId: string | number): Promise<boolean> => invoke('Close', winId)
export const activateWindow = (winId: string | number): Promise<boolean> => invoke('Activate', winId)

export function disconnect(): void {
  try {
    sessionBus?.disconnect()
  } catch {
    // encerrando mesmo assim
  }
  sessionBus = null
  iface = null
}
