import { platform } from 'node:os'
import type { PlatformAdapter } from './types'
import { initLinuxPlatform, linuxAdapter, refreshInstalledApps } from './linux'
import { logger } from '../logger'

let adapter: PlatformAdapter | null = null

/**
 * Hoje só Linux está implementado. A interface existe para que Windows e macOS
 * entrem depois sem mexer no engine.
 */
export async function initPlatform(): Promise<PlatformAdapter> {
  const os = platform()
  if (os !== 'linux') {
    throw new Error(`plataforma ainda não suportada: ${os}`)
  }
  await initLinuxPlatform()
  adapter = linuxAdapter
  logger.info(`plataforma: ${adapter.name}`)
  return adapter
}

export function getPlatform(): PlatformAdapter {
  if (!adapter) throw new Error('initPlatform() precisa rodar antes de getPlatform()')
  return adapter
}

export { refreshInstalledApps }
export type { PlatformAdapter, PlatformCapabilities } from './types'
