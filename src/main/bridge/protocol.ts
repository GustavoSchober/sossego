import type { WebsiteBlockAction } from '@shared/enums'
import type { BlockDecision, ExtensionsFeaturesConf, UrlObj } from '@shared/types'

/**
 * Protocolo entre o app e a extensão de navegador.
 *
 * Mensagens são JSON sobre WebSocket local. Toda mensagem do navegador traz um
 * `id`, e a resposta devolve o mesmo `id` — é um RPC simples sobre um canal
 * que também empurra eventos.
 */

export const PROTOCOL_VERSION = 1

export type ExtensionToApp =
  | { id: number; type: 'hello'; browser: string; extensionVersion: string; protocolVersion: number }
  | { id: number; type: 'check'; url: string; title?: string; tabId?: number }
  | { id: number; type: 'usage'; url: string; title?: string; tabId?: number }
  | { id: number; type: 'getConfig' }
  | { id: number; type: 'ping' }

export type AppToExtension =
  | { id: number; type: 'welcome'; protocolVersion: number; appVersion: string }
  | { id: number; type: 'verdict'; decision: BlockDecision; action: WebsiteBlockAction }
  | { id: number; type: 'config'; config: ExtensionConfig }
  | { id: number; type: 'pong' }
  | { id: 0; type: 'configChanged'; config: ExtensionConfig }
  | { id: 0; type: 'recheck' }

/** O que a extensão precisa saber para agir sozinha entre consultas. */
export interface ExtensionConfig {
  protocolVersion: number
  websiteBlockAction: WebsiteBlockAction
  features: ExtensionsFeaturesConf
  /** Handles de canais do YouTube bloqueados, vindos dos itens ativos. */
  blockedChannels: string[]
  /** Quando `true`, há pelo menos um item ativo — a extensão pode relaxar se não. */
  hasActiveItems: boolean
}

export type { UrlObj }
