/**
 * Content script do Sossego.
 *
 * Faz duas coisas: cobre/desfoca a página quando o app manda bloquear, e poda
 * as distrações configuradas. Nenhuma decisão de bloqueio é tomada aqui — o
 * content script obedece ao veredito que vem do app, via service worker.
 *
 * É um script clássico (não módulo), porque é assim que o MV3 injeta.
 */
;(() => {
  'use strict'

  const OVERLAY_ID = 'sossego-block-overlay'
  const STYLE_ID = 'sossego-distraction-style'
  const BLUR_CLASS = 'sossego-blurred'

  let config = null

  /* ------------------------------------------------- poda de distrações */

  const SELECTORS = {
    feed: {
      youtube: ['ytd-browse[page-subtype="home"] #contents', 'ytd-rich-grid-renderer'],
      x: ['[aria-label="Timeline: Your Home Timeline"]'],
      reddit: ['shreddit-feed', '.main-container feed-scroll-tracker'],
      linkedin: ['.scaffold-finite-scroll__content'],
      facebook: ['[role="feed"]'],
      instagram: ['main[role="main"] > div > div:nth-child(2)'],
      tiktok: ['[data-e2e="recommend-list-item-container"]']
    },
    shorts: {
      youtube: [
        'ytd-reel-shelf-renderer',
        'ytd-rich-shelf-renderer[is-shorts]',
        'ytd-guide-entry-renderer:has(a[title="Shorts"])'
      ],
      instagram: ['a[href^="/reels"]'],
      facebook: ['[aria-label="Reels"]'],
      tiktok: ['[data-e2e="nav-foryou"]']
    },
    distraction: {
      recommended: ['#related', 'ytd-watch-next-secondary-results-renderer'],
      comments: ['#comments', 'ytd-comments'],
      endScreen: ['.ytp-endscreen-content', '.ytp-ce-element'],
      liveChat: ['#chat', 'ytd-live-chat-frame'],
      sidebar: ['#secondary']
    }
  }

  const HOSTS = {
    youtube: ['youtube.com'],
    x: ['x.com', 'twitter.com'],
    reddit: ['reddit.com'],
    linkedin: ['linkedin.com'],
    facebook: ['facebook.com'],
    instagram: ['instagram.com'],
    tiktok: ['tiktok.com']
  }

  function hostMatches(platform) {
    const host = location.hostname.replace(/^www\./, '')
    return (HOSTS[platform] || []).some((h) => host === h || host.endsWith('.' + h))
  }

  function buildDistractionCss(features) {
    if (!features) return ''
    const rules = []

    if (features.feedHiding && features.feedHiding.enabled) {
      for (const [platform, on] of Object.entries(features.feedHiding.platforms || {})) {
        if (on && hostMatches(platform)) rules.push(...(SELECTORS.feed[platform] || []))
      }
    }
    if (features.shortsReels && features.shortsReels.enabled) {
      for (const [platform, on] of Object.entries(features.shortsReels.platforms || {})) {
        if (on && hostMatches(platform)) rules.push(...(SELECTORS.shorts[platform] || []))
      }
    }
    if (features.distractionHiding && features.distractionHiding.enabled && hostMatches('youtube')) {
      for (const [surface, on] of Object.entries(features.distractionHiding.surfaces || {})) {
        if (on) rules.push(...(SELECTORS.distraction[surface] || []))
      }
    }

    if (rules.length === 0) return ''
    return rules.join(',\n') + ' { display: none !important; }'
  }

  function applyDistractionCss(css) {
    let style = document.getElementById(STYLE_ID)
    if (!css) {
      if (style) style.remove()
      return
    }
    if (!style) {
      style = document.createElement('style')
      style.id = STYLE_ID
      ;(document.head || document.documentElement).appendChild(style)
    }
    style.textContent = css
  }

  /* --------------------------------------------------------- busca segura */

  const SAFE_SEARCH_RULES = [
    { host: /(^|\.)google\./, param: 'safe', value: 'active' },
    { host: /(^|\.)bing\.com$/, param: 'adlt', value: 'strict' },
    { host: /(^|\.)duckduckgo\.com$/, param: 'kp', value: '1' }
  ]

  function enforceSafeSearch() {
    const url = new URL(location.href)
    const rule = SAFE_SEARCH_RULES.find((r) => r.host.test(url.hostname))
    if (!rule) return
    if (url.searchParams.get(rule.param) === rule.value) return
    if (!url.pathname.startsWith('/search')) return
    url.searchParams.set(rule.param, rule.value)
    location.replace(url.toString())
  }

  function enforceYoutubeRestrict() {
    if (!/(^|\.)youtube\.com$/.test(location.hostname)) return
    document.cookie = 'PREF=f2=8000000; domain=.youtube.com; path=/; max-age=31536000'
  }

  /* ------------------------------------------------------- canal bloqueado */

  function currentChannelHandle() {
    const fromPath = location.pathname.match(/^\/(@[\w.-]+)/)
    if (fromPath) return fromPath[1]
    const link = document.querySelector('ytd-channel-name a[href^="/@"]')
    return link ? link.getAttribute('href').slice(1) : null
  }

  function isBlockedChannelPage() {
    const channels = (config && config.blockedChannels) || []
    if (channels.length === 0) return false
    if (!/(^|\.)youtube\.com$/.test(location.hostname)) return false
    const handle = currentChannelHandle()
    return !!handle && channels.some((c) => c.toLowerCase() === handle.toLowerCase())
  }

  /* ---------------------------------------------------------- bloqueio */

  const FUNNY_SUGGESTIONS = [
    'Beba água. Sério.',
    'Levante e olhe pela janela por trinta segundos.',
    'Aquela mensagem que você precisa responder continua ali.',
    'O que você ia fazer antes de abrir isto?',
    'Dez respirações. Depois decida de novo.'
  ]

  function removeOverlay() {
    const existing = document.getElementById(OVERLAY_ID)
    if (existing) existing.remove()
    document.documentElement.classList.remove(BLUR_CLASS)
  }

  function showOverlay(decision, action) {
    if (action === 'BLUR') {
      document.documentElement.classList.add(BLUR_CLASS)
      return
    }
    document.documentElement.classList.remove(BLUR_CLASS)
    if (document.getElementById(OVERLAY_ID)) return

    const overlay = document.createElement('div')
    overlay.id = OVERLAY_ID

    const reminders = decision.reminders || []
    const suggestion = FUNNY_SUGGESTIONS[Math.floor(Math.random() * FUNNY_SUGGESTIONS.length)]
    const reasonText =
      decision.reason === 'FOCUS'
        ? 'Você está em uma sessão de foco.'
        : decision.reason === 'ALLOWANCE_OVER'
          ? 'Sua cota de hoje para isto acabou.'
          : 'Você pediu para bloquear isto.'

    overlay.innerHTML = `
      <div class="sossego-card">
        <div class="sossego-mark"></div>
        <h1>${escapeHtml(decision.subject || 'Bloqueado')}</h1>
        <p class="sossego-reason">${escapeHtml(reasonText)}</p>
        ${reminders.length ? `<ul class="sossego-reminders">${reminders.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>` : ''}
        <p class="sossego-suggestion">${escapeHtml(suggestion)}</p>
        <p class="sossego-foot">Sossego</p>
      </div>
    `

    // Antes do <body> existir, a raiz do documento serve de âncora.
    ;(document.body || document.documentElement).appendChild(overlay)
  }

  function escapeHtml(str) {
    const div = document.createElement('div')
    div.textContent = String(str)
    return div.innerHTML
  }

  /* -------------------------------------------------------- aplicação */

  function applyConfig(incoming) {
    config = incoming
    if (!config) return
    applyDistractionCss(buildDistractionCss(config.features))
    if (config.features && config.features.safeSearch && config.features.safeSearch.enabled) {
      enforceSafeSearch()
    }
    if (config.features && config.features.youtubeRestrict && config.features.youtubeRestrict.enabled) {
      enforceYoutubeRestrict()
    }
    if (isBlockedChannelPage()) {
      showOverlay({ subject: 'Canal bloqueado', reason: 'FRICTION', reminders: [] }, 'COVER')
    }
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (!message) return
    if (message.type === 'block') showOverlay(message.decision, message.action)
    else if (message.type === 'unblock') removeOverlay()
    else if (message.type === 'config') applyConfig(message.config)
  })

  chrome.runtime.sendMessage({ type: 'getConfig' }, (response) => {
    if (chrome.runtime.lastError) return
    if (response && response.config) applyConfig(response.config)
  })

  // Sites de página única trocam de URL sem recarregar: o app precisa reavaliar.
  let lastUrl = location.href
  const observer = new MutationObserver(() => {
    if (location.href === lastUrl) return
    lastUrl = location.href
    removeOverlay()
    chrome.runtime.sendMessage({ type: 'recheck' })
    if (config) applyConfig(config)
  })

  const startObserver = () => {
    if (document.documentElement) {
      observer.observe(document.documentElement, { childList: true, subtree: true })
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true })
  } else {
    startObserver()
  }
})()
