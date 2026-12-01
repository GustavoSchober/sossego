import { WebSocketServer, WebSocket } from 'ws'
import { app } from 'electron'
import { BRIDGE_HOST, BRIDGE_PORT } from '@shared/ipc'
import { data } from '../storage/db'
import { logger } from '../logger'
import {
  decideForUrl, engineEvents, getActiveItems, reportUrlUsage, setExtensionConnected
} from '../engine/engine'
import { getBlockedChannelHandles } from '../engine/matcher'
import type { AppToExtension, ExtensionConfig, ExtensionToApp } from './protocol'
import { PROTOCOL_VERSION } from './protocol'

/**
 * Ponte local com a extensão.
 *
 * Escuta só em 127.0.0.1 e só aceita origens de extensão — a porta fica aberta
 * na máquina e qualquer página web poderia tentar falar com ela.
 */

let wss: WebSocketServer | null = null
const clients = new Set<WebSocket>()

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true // extensões MV3 muitas vezes não mandam Origin
  return (
    origin.startsWith('chrome-extension://') ||
    origin.startsWith('moz-extension://') ||
    origin.startsWith('safari-web-extension://')
  )
}

export function buildExtensionConfig(): ExtensionConfig {
  const settings = data().settings
  const activeItems = getActiveItems()
  const blockedChannels = new Set<string>(settings.extensionsFeaturesConf.channelBlock.blockedChannels)
  for (const item of activeItems) {
    for (const handle of getBlockedChannelHandles(item)) blockedChannels.add(handle)
  }
  return {
    protocolVersion: PROTOCOL_VERSION,
    websiteBlockAction: settings.appUsageConfig.websiteBlockAction,
    features: settings.extensionsFeaturesConf,
    blockedChannels: [...blockedChannels],
    hasActiveItems: activeItems.length > 0
  }
}

function send(ws: WebSocket, msg: AppToExtension): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
}

export function broadcast(msg: AppToExtension): void {
  for (const ws of clients) send(ws, msg)
}

/** Avisa todas as abas para reavaliarem — depois de mudar regras. */
export function notifyConfigChanged(): void {
  broadcast({ id: 0, type: 'configChanged', config: buildExtensionConfig() })
}

async function handleMessage(ws: WebSocket, raw: string): Promise<void> {
  let msg: ExtensionToApp
  try {
    msg = JSON.parse(raw)
  } catch {
    logger.debug('mensagem inválida da extensão')
    return
  }

  switch (msg.type) {
    case 'hello':
      logger.info(`extensão conectada: ${msg.browser} v${msg.extensionVersion}`)
      if (msg.protocolVersion !== PROTOCOL_VERSION) {
        logger.warn(
          `versão de protocolo diferente (extensão ${msg.protocolVersion}, app ${PROTOCOL_VERSION}) — atualize a extensão`
        )
      }
      send(ws, { id: msg.id, type: 'welcome', protocolVersion: PROTOCOL_VERSION, appVersion: app.getVersion() })
      send(ws, { id: msg.id, type: 'config', config: buildExtensionConfig() })
      break

    case 'check': {
      const decision = await decideForUrl({ url: msg.url, title: msg.title, tabId: msg.tabId })
      send(ws, {
        id: msg.id,
        type: 'verdict',
        decision,
        action: data().settings.appUsageConfig.websiteBlockAction
      })
      break
    }

    case 'usage':
      await reportUrlUsage({ url: msg.url, title: msg.title, tabId: msg.tabId })
      break

    case 'getConfig':
      send(ws, { id: msg.id, type: 'config', config: buildExtensionConfig() })
      break

    case 'ping':
      send(ws, { id: msg.id, type: 'pong' })
      break
  }
}

export function startBridge(): void {
  if (wss) return
  wss = new WebSocketServer({ host: BRIDGE_HOST, port: BRIDGE_PORT })

  wss.on('connection', (ws, req) => {
    if (!isAllowedOrigin(req.headers.origin)) {
      logger.warn(`conexão recusada, origem não permitida: ${req.headers.origin}`)
      ws.close(1008, 'origem não permitida')
      return
    }
    clients.add(ws)
    setExtensionConnected(true)

    ws.on('message', (raw) => void handleMessage(ws, raw.toString()))
    ws.on('close', () => {
      clients.delete(ws)
      if (clients.size === 0) setExtensionConnected(false)
    })
    ws.on('error', (e) => logger.debug(`erro no socket da extensão: ${e.message}`))
  })

  wss.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') {
      logger.error(`a porta ${BRIDGE_PORT} já está em uso — outra instância do Sossego está aberta?`)
    } else {
      logger.error(`erro na ponte: ${e.message}`)
    }
  })

  logger.info(`ponte da extensão ouvindo em ws://${BRIDGE_HOST}:${BRIDGE_PORT}`)

  // Mudou a configuração ou os itens ativos → as abas reavaliam.
  engineEvents.on('rulesChanged', () => notifyConfigChanged())
}

export function stopBridge(): void {
  for (const ws of clients) ws.close(1001, 'app encerrando')
  clients.clear()
  wss?.close()
  wss = null
  setExtensionConnected(false)
}

export const getConnectedCount = (): number => clients.size
