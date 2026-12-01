import type { WindowObj } from '@shared/types'
import { hasBinary, run } from '../exec'

/**
 * Compositores wlroots com IPC próprio: Sway e Hyprland.
 * Ambos expõem a árvore de janelas por um comando de linha, o que já basta.
 */

type Flavor = 'sway' | 'hyprland' | null
let flavor: Flavor | undefined

async function detect(): Promise<Flavor> {
  if (flavor !== undefined) return flavor
  if (process.env.SWAYSOCK && (await hasBinary('swaymsg'))) flavor = 'sway'
  else if (process.env.HYPRLAND_INSTANCE_SIGNATURE && (await hasBinary('hyprctl'))) flavor = 'hyprland'
  else flavor = null
  return flavor
}

export async function isAvailable(): Promise<boolean> {
  return (await detect()) !== null
}

interface SwayNode {
  id: number
  name?: string
  app_id?: string
  pid?: number
  focused?: boolean
  window_properties?: { class?: string; instance?: string }
  nodes?: SwayNode[]
  floating_nodes?: SwayNode[]
}

function flattenSway(node: SwayNode, out: WindowObj[]): void {
  const children = [...(node.nodes || []), ...(node.floating_nodes || [])]
  const isLeafWindow = children.length === 0 && (node.app_id || node.window_properties?.class)
  if (isLeafWindow) {
    out.push({
      sessionWindowId: node.id,
      applicationUniqId: (node.app_id || node.window_properties?.instance || node.window_properties?.class || '').toLowerCase(),
      winTitle: node.name || '',
      pid: node.pid,
      isFocused: !!node.focused
    })
  }
  for (const child of children) flattenSway(child, out)
}

interface HyprClient {
  address: string
  class: string
  initialClass: string
  title: string
  pid: number
}

export async function listWindows(): Promise<WindowObj[]> {
  const kind = await detect()
  if (kind === 'sway') {
    const out = await run('swaymsg', ['-t', 'get_tree', '-r'])
    if (!out) return []
    const windows: WindowObj[] = []
    try {
      flattenSway(JSON.parse(out) as SwayNode, windows)
    } catch {
      return []
    }
    return windows
  }
  if (kind === 'hyprland') {
    const out = await run('hyprctl', ['-j', 'clients'])
    if (!out) return []
    try {
      const clients = JSON.parse(out) as HyprClient[]
      const active = (await run('hyprctl', ['-j', 'activewindow']))
      let activeAddress = ''
      try {
        activeAddress = active ? (JSON.parse(active) as HyprClient).address : ''
      } catch {
        activeAddress = ''
      }
      return clients.map((c) => ({
        sessionWindowId: c.address,
        applicationUniqId: (c.initialClass || c.class || '').toLowerCase(),
        winTitle: c.title || '',
        pid: c.pid,
        isFocused: c.address === activeAddress
      }))
    } catch {
      return []
    }
  }
  return []
}

export async function minimizeWindow(winId: string | number): Promise<boolean> {
  const kind = await detect()
  if (kind === 'sway') {
    // Sway não minimiza; mandar para a scratchpad é o equivalente funcional.
    return (await run('swaymsg', [`[con_id=${winId}]`, 'move', 'scratchpad'])) !== null
  }
  if (kind === 'hyprland') {
    return (await run('hyprctl', ['dispatch', 'movetoworkspacesilent', `special:sossego,address:${winId}`])) !== null
  }
  return false
}

export async function closeWindow(winId: string | number): Promise<boolean> {
  const kind = await detect()
  if (kind === 'sway') return (await run('swaymsg', [`[con_id=${winId}]`, 'kill'])) !== null
  if (kind === 'hyprland') return (await run('hyprctl', ['dispatch', 'closewindow', `address:${winId}`])) !== null
  return false
}

export async function activateWindow(winId: string | number): Promise<boolean> {
  const kind = await detect()
  if (kind === 'sway') return (await run('swaymsg', [`[con_id=${winId}]`, 'focus'])) !== null
  if (kind === 'hyprland') return (await run('hyprctl', ['dispatch', 'focuswindow', `address:${winId}`])) !== null
  return false
}
