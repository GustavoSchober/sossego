import { checkUrl, connect, fetchConfig, isConnected, onConfig, onRecheck, onStatus, reportUsage } from './bridge.js'

/**
 * Service worker da extensão.
 *
 * Responsabilidades: manter a conexão com o app, consultar cada navegação e
 * mandar o veredito para o content script. Nenhuma regra mora aqui — a decisão
 * é sempre do app, para que mudar uma regra valha na hora seguinte.
 */

const USAGE_REPORT_INTERVAL_MS = 15000
/** Veredito recente por aba, para não consultar o app a cada evento repetido. */
const verdictCache = new Map()
const CACHE_TTL_MS = 3000

let config = null

connect()

onStatus((connected) => {
  updateBadge(connected)
  if (connected) void refreshConfig()
})

onConfig((incoming) => {
  config = incoming
  void broadcastToAllTabs({ type: 'config', config })
  verdictCache.clear()
  void recheckAllTabs()
})

onRecheck(() => {
  verdictCache.clear()
  void recheckAllTabs()
})

async function refreshConfig() {
  try {
    config = await fetchConfig()
    await broadcastToAllTabs({ type: 'config', config })
  } catch {
    // Sem config, o content script fica passivo — é o comportamento seguro.
  }
}

function updateBadge(connected) {
  chrome.action.setBadgeText({ text: connected ? '' : '!' })
  chrome.action.setBadgeBackgroundColor({ color: connected ? '#5fcf8e' : '#e8b55c' })
  chrome.action.setTitle({ title: connected ? 'Sossego — conectado' : 'Sossego — app não encontrado' })
}

/* ------------------------------------------------------------ navegação */

function isCheckable(url) {
  return !!url && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('file://'))
}

async function evaluateTab(tabId, url, title) {
  if (!isCheckable(url) || !isConnected()) return

  const cached = verdictCache.get(tabId)
  if (cached && cached.url === url && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.verdict
  }

  let verdict
  try {
    verdict = await checkUrl(url, title, tabId)
  } catch {
    return
  }

  verdictCache.set(tabId, { url, at: Date.now(), verdict })

  if (verdict.decision.blocked) {
    await applyBlock(tabId, verdict)
  } else {
    await sendToTab(tabId, { type: 'unblock' })
  }
  return verdict
}

async function applyBlock(tabId, verdict) {
  const action = verdict.action
  if (action === 'REDIRECT') {
    const target = chrome.runtime.getURL('src/blocked.html') +
      `?subject=${encodeURIComponent(verdict.decision.subject ?? '')}` +
      `&reason=${encodeURIComponent(verdict.decision.reason)}`
    await chrome.tabs.update(tabId, { url: target }).catch(() => undefined)
    return
  }
  await sendToTab(tabId, { type: 'block', decision: verdict.decision, action })
}

async function sendToTab(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message)
  } catch {
    // A aba pode não ter content script (páginas internas) — tudo bem.
  }
}

async function broadcastToAllTabs(message) {
  const tabs = await chrome.tabs.query({})
  await Promise.all(tabs.map((tab) => (tab.id ? sendToTab(tab.id, message) : undefined)))
}

async function recheckAllTabs() {
  const tabs = await chrome.tabs.query({})
  for (const tab of tabs) {
    if (tab.id && tab.url) await evaluateTab(tab.id, tab.url, tab.title)
  }
}

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId !== 0) return
  void evaluateTab(details.tabId, details.url)
})

chrome.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId !== 0) return
  void evaluateTab(details.tabId, details.url)
})

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!changeInfo.url && !changeInfo.title) return
  void evaluateTab(tabId, tab.url ?? '', tab.title)
})

chrome.tabs.onRemoved.addListener((tabId) => verdictCache.delete(tabId))

/* ------------------------------------------------------- uso (cota) */

// A aba ativa consome a cota diária; o app faz a contabilidade.
setInterval(async () => {
  if (!isConnected()) return
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (!tab?.id || !isCheckable(tab.url)) return
  reportUsage(tab.url, tab.title, tab.id)
}, USAGE_REPORT_INTERVAL_MS)

/* ----------------------------------------------- mensagens do content */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'getConfig') {
    sendResponse({ config, connected: isConnected() })
    return true
  }
  if (message?.type === 'recheck' && sender.tab?.id) {
    void evaluateTab(sender.tab.id, sender.tab.url ?? '', sender.tab.title)
    return false
  }
  if (message?.type === 'status') {
    sendResponse({ connected: isConnected(), config })
    return true
  }
  return false
})

// O service worker do MV3 dorme; o alarme o acorda para reconectar.
chrome.alarms?.create('sossego-keepalive', { periodInMinutes: 0.5 })
chrome.alarms?.onAlarm.addListener(() => {
  if (!isConnected()) connect()
})
