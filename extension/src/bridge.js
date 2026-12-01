/**
 * Conexão com o aplicativo Sossego.
 *
 * O app roda um servidor WebSocket só em 127.0.0.1. A extensão tenta conectar
 * continuamente: se o app está fechado, não há regra para aplicar, então a
 * extensão fica inerte em vez de bloquear por conta própria.
 */

const BRIDGE_URL = 'ws://127.0.0.1:61627'
const RECONNECT_MIN_MS = 1000
const RECONNECT_MAX_MS = 15000
const REQUEST_TIMEOUT_MS = 4000
export const PROTOCOL_VERSION = 1

let socket = null
let nextId = 1
let reconnectDelay = RECONNECT_MIN_MS
let reconnectTimer = null

const pending = new Map()
const listeners = { config: [], status: [], recheck: [] }

export function onConfig(fn) { listeners.config.push(fn) }
export function onStatus(fn) { listeners.status.push(fn) }
export function onRecheck(fn) { listeners.recheck.push(fn) }

function emit(kind, payload) {
  for (const fn of listeners[kind]) {
    try {
      fn(payload)
    } catch (e) {
      console.warn('[Sossego] erro em listener', kind, e)
    }
  }
}

export function isConnected() {
  return socket?.readyState === WebSocket.OPEN
}

function browserName() {
  const ua = navigator.userAgent
  if (ua.includes('Firefox')) return 'firefox'
  if (ua.includes('Edg/')) return 'edge'
  if (ua.includes('OPR/')) return 'opera'
  if (ua.includes('Brave')) return 'brave'
  return 'chrome'
}

/** Envia uma mensagem e espera a resposta com o mesmo id. */
function request(payload) {
  return new Promise((resolve, reject) => {
    if (!isConnected()) {
      reject(new Error('sem conexão com o app'))
      return
    }
    const id = nextId++
    const timeout = setTimeout(() => {
      pending.delete(id)
      reject(new Error('o app não respondeu a tempo'))
    }, REQUEST_TIMEOUT_MS)

    pending.set(id, { resolve, reject, timeout })
    socket.send(JSON.stringify({ ...payload, id }))
  })
}

/** Mensagem sem resposta esperada (telemetria de uso). */
function notify(payload) {
  if (!isConnected()) return
  socket.send(JSON.stringify({ ...payload, id: nextId++ }))
}

export function connect() {
  clearTimeout(reconnectTimer)
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return
  }

  try {
    socket = new WebSocket(BRIDGE_URL)
  } catch {
    scheduleReconnect()
    return
  }

  socket.addEventListener('open', () => {
    reconnectDelay = RECONNECT_MIN_MS
    emit('status', true)
    request({
      type: 'hello',
      browser: browserName(),
      extensionVersion: chrome.runtime.getManifest().version,
      protocolVersion: PROTOCOL_VERSION
    }).catch(() => undefined)
  })

  socket.addEventListener('message', (event) => {
    let msg
    try {
      msg = JSON.parse(event.data)
    } catch {
      return
    }

    // Eventos empurrados pelo app vêm com id 0.
    if (msg.id === 0) {
      if (msg.type === 'configChanged') emit('config', msg.config)
      if (msg.type === 'recheck') emit('recheck', null)
      return
    }

    if (msg.type === 'config') emit('config', msg.config)

    const entry = pending.get(msg.id)
    if (!entry) return
    pending.delete(msg.id)
    clearTimeout(entry.timeout)
    entry.resolve(msg)
  })

  const onDown = () => {
    emit('status', false)
    for (const [, entry] of pending) {
      clearTimeout(entry.timeout)
      entry.reject(new Error('conexão perdida'))
    }
    pending.clear()
    scheduleReconnect()
  }

  socket.addEventListener('close', onDown)
  socket.addEventListener('error', () => socket?.close())
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(connect, reconnectDelay)
  // Recuo exponencial com teto: o app pode ficar fechado por horas.
  reconnectDelay = Math.min(RECONNECT_MAX_MS, reconnectDelay * 2)
}

export async function checkUrl(url, title, tabId) {
  const response = await request({ type: 'check', url, title, tabId })
  return { decision: response.decision, action: response.action }
}

export function reportUsage(url, title, tabId) {
  notify({ type: 'usage', url, title, tabId })
}

export async function fetchConfig() {
  const response = await request({ type: 'getConfig' })
  return response.config
}
