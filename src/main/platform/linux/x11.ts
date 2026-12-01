import type { WindowObj } from '@shared/types'
import { hasBinary, run } from '../exec'

/**
 * Sessões X11 (e XWayland). Aqui a enumeração é trivial comparada ao Wayland:
 * `wmctrl` dá a lista e `xdotool` executa as ações.
 */

export async function isAvailable(): Promise<boolean> {
  if (process.env.XDG_SESSION_TYPE === 'wayland' && !process.env.DISPLAY) return false
  return (await hasBinary('wmctrl')) || (await hasBinary('xdotool'))
}

export async function listWindows(): Promise<WindowObj[]> {
  if (!(await hasBinary('wmctrl'))) return []
  // -l lista, -p inclui o pid, -x inclui a WM_CLASS.
  const out = await run('wmctrl', ['-lpx'])
  if (!out) return []

  const windows: WindowObj[] = []
  for (const line of out.split('\n')) {
    if (!line.trim()) continue
    // id  desktop  pid  wm_class  host  título...
    const parts = line.trim().split(/\s+/)
    if (parts.length < 5) continue
    const [id, , pid, wmClass] = parts
    const title = parts.slice(5).join(' ')
    // WM_CLASS vem como "instance.Class"; a instância é a que casa com o .desktop.
    const instance = (wmClass.split('.')[0] || wmClass).toLowerCase()
    windows.push({
      sessionWindowId: id,
      applicationUniqId: instance,
      winTitle: title,
      pid: Number(pid) || undefined
    })
  }

  const activeId = (await run('xdotool', ['getactivewindow']))?.trim()
  if (activeId) {
    const activeHex = `0x${Number(activeId).toString(16).padStart(8, '0')}`
    for (const w of windows) {
      if (String(w.sessionWindowId).toLowerCase() === activeHex) w.isFocused = true
    }
  }
  return windows
}

export async function minimizeWindow(winId: string | number): Promise<boolean> {
  if (await hasBinary('xdotool')) {
    const id = String(winId)
    return (await run('xdotool', ['windowminimize', id])) !== null
  }
  // wmctrl não minimiza; esconder a janela é o mais próximo disso.
  return (await run('wmctrl', ['-i', '-r', String(winId), '-b', 'add,hidden'])) !== null
}

export async function closeWindow(winId: string | number): Promise<boolean> {
  if (await hasBinary('wmctrl')) {
    return (await run('wmctrl', ['-i', '-c', String(winId)])) !== null
  }
  return (await run('xdotool', ['windowclose', String(winId)])) !== null
}

export async function activateWindow(winId: string | number): Promise<boolean> {
  if (await hasBinary('wmctrl')) {
    return (await run('wmctrl', ['-i', '-a', String(winId)])) !== null
  }
  return (await run('xdotool', ['windowactivate', String(winId)])) !== null
}
