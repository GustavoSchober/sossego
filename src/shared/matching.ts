/**
 * Casamento de URLs, palavras-chave e apps.
 *
 * Portado do DigitalZen (`isUrlMatch`, `isStringContainKeyword`,
 * `_prepareRegexLine`, `_matchesAdvancedAppPattern`) mantendo a mesma
 * semântica, para que listas existentes continuem valendo exatamente igual.
 */

export function escapeRegexChars(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function isDomainName(txt: string): boolean {
  return /^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}$/.test(txt)
}

/**
 * Converte uma linha da lista em regex.
 * - `youtube.com`  → `https?://(.*\.)?youtube\.com.*` (pega subdomínios)
 * - `*reddit*`     → `.*reddit.*`
 * - uma URL inteira é usada como prefixo literal.
 */
export function prepareRegexLine(urlRegexPattern: string): string {
  if (!urlRegexPattern) return '^$'
  const isRegexDomain = isDomainName(urlRegexPattern)
  let regex = escapeRegexChars(urlRegexPattern).replace(/\\\*/g, '.*')
  if (isRegexDomain && !regex.startsWith('http')) {
    regex = `https?://(.*\\.)?${regex}.*`
  }
  return regex
}

/** `urlRegexPattern` aceita várias linhas; qualquer uma que case já basta. */
export function isUrlMatch(urlRegexPattern: string, websiteUrl: string): boolean {
  if (!urlRegexPattern || !websiteUrl) return false
  if (urlRegexPattern.includes('\n')) {
    const multilinePattern = urlRegexPattern
      .split('\n')
      .map((line) => prepareRegexLine(line.trim()))
      .filter((p) => p !== '^$')
      .join('|')
    if (!multilinePattern) return false
    return new RegExp(multilinePattern, 'i').test(websiteUrl)
  }
  return new RegExp(prepareRegexLine(urlRegexPattern.trim()), 'i').test(websiteUrl)
}

/**
 * Palavra-chave só casa em fronteira de palavra (incluindo `.`, `_` e `-`),
 * para "news" não casar dentro de "renewable".
 */
export function isStringContainKeyword(urlRegexPattern: string, testStr: string): boolean {
  if (!urlRegexPattern || !testStr) return false
  const keywords = urlRegexPattern
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(escapeRegexChars)
  if (keywords.length === 0) return false
  const boundary = String.raw`(?:^|$|[\s"'(){}\[\]<>,.!?:;/\\|@#%&=+~` + '`' + String.raw`]|[._-])`
  return new RegExp(`${boundary}(?:${keywords.join('|')})${boundary}`, 'i').test(testStr)
}

/* --------------------------------------------------------------- apps */

function getAdvancedPatternCore(pattern: string): string {
  const startsWithStar = pattern.startsWith('*')
  const endsWithStar = pattern.endsWith('*')
  return pattern.slice(startsWithStar ? 1 : 0, endsWithStar ? -1 : undefined).trim()
}

/** `*foo*` contém, `*foo` termina com, `foo*` começa com, `foo` é igual. */
export function matchesAdvancedAppPattern(pattern: string, value: string): boolean {
  if (!pattern || !value) return false
  const core = getAdvancedPatternCore(pattern)
  if (!core) return false
  const startsWithStar = pattern.startsWith('*')
  const endsWithStar = pattern.endsWith('*')
  const v = value.toLowerCase()
  const c = core.toLowerCase()
  if (startsWithStar && endsWithStar) return v.includes(c)
  if (startsWithStar) return v.endsWith(c)
  if (endsWithStar) return v.startsWith(c)
  return v === c
}

/** Aplica `matchesAdvancedAppPattern` a uma lista com uma regra por linha. */
export function matchesAnyAdvancedAppPattern(patterns: string, value: string): boolean {
  if (!patterns || !value) return false
  return patterns
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean)
    .some((p) => matchesAdvancedAppPattern(p, value))
}

const STEAM_HINTS = ['steam', 'steamapps', 'proton', '/common/']

/** Heurística para jogos lançados pela Steam (pelo caminho do executável). */
export function isSteamRelatedApp(win: { applicationUniqId?: string; executablePath?: string }): boolean {
  const hay = `${win.applicationUniqId || ''} ${win.executablePath || ''}`.toLowerCase()
  return STEAM_HINTS.some((hint) => hay.includes(hint))
}
