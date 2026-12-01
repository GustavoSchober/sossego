import { CuratedList, ItemType } from '@shared/enums'
import {
  isStringContainKeyword, isUrlMatch, isSteamRelatedApp, matchesAnyAdvancedAppPattern
} from '@shared/matching'
import type { FrictionItem, UrlObj, WindowObj } from '@shared/types'
import { isDomainBlockedInList } from './curatedLists'

/**
 * Decide quais itens casam com uma janela ou com uma aba.
 *
 * A inversão é o ponto central e vem do original: num item BLOCKER a lista é
 * de coisas *proibidas*; num item FOCUS ela é de coisas *permitidas*, então o
 * resultado do casamento é negado.
 */

const MAX_CACHE_SIZE = 2000
const matchCache = new Map<string, boolean>()
const cacheOrder: string[] = []

function cacheGet(key: string): boolean | undefined {
  return matchCache.get(key)
}

function cacheSet(key: string, value: boolean): void {
  matchCache.set(key, value)
  cacheOrder.push(key)
  if (cacheOrder.length > MAX_CACHE_SIZE) {
    const oldest = cacheOrder.shift()
    if (oldest !== undefined) matchCache.delete(oldest)
  }
}

export function clearMatchCache(): void {
  matchCache.clear()
  cacheOrder.length = 0
}

/** Hash barato (FNV-1a 32 bits) para montar a chave de cache. */
function hash(str: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/** O próprio app nunca se bloqueia. */
function isOwnSafePage(url: string): boolean {
  return url.startsWith('sossego://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('moz-extension://') ||
    url.startsWith('about:')
}

export function matchApps(items: FrictionItem[], windowObj: WindowObj): FrictionItem[] {
  return items.filter((item) => {
    const isFocusItem = item.itemType === ItemType.FOCUS
    const apps = item.appsObj
    if (apps.isWildcard) {
      // Foco com wildcard significa "só o que estiver na lista de permitidos",
      // e o wildcard sozinho não permite nada — então não casa.
      return !isFocusItem
    }
    const uniqId = (windowObj.applicationUniqId || '').toLowerCase()
    let match = apps.appsList.some(
      (appItem) => !!appItem.applicationUniqId && appItem.applicationUniqId.toLowerCase() === uniqId
    )
    if (!match) {
      match =
        matchesAnyAdvancedAppPattern(apps.advanced.byTitle, windowObj.winTitle) ||
        matchesAnyAdvancedAppPattern(apps.advanced.byPath, windowObj.executablePath || '') ||
        (apps.advanced.isBlockAllSteamGames === true && isSteamRelatedApp(windowObj))
    }
    return isFocusItem ? !match : match
  })
}

export async function matchWebsites(items: FrictionItem[], urlObj: UrlObj): Promise<FrictionItem[]> {
  if (isOwnSafePage(urlObj.url)) return []

  const websiteUrl = urlObj.url.toLowerCase()
  const websiteTitle = (urlObj.title || '').toLowerCase()
  const targetKey = hash(`${websiteUrl}\n${websiteTitle}`)
  const matched: FrictionItem[] = []

  for (const item of items) {
    const cacheKey = `${item.id}::${item.updatedAt}::${targetKey}`
    const cached = cacheGet(cacheKey)
    if (cached !== undefined) {
      if (cached) matched.push(item)
      continue
    }

    const websitesObj = item.websitesObj
    let match: boolean

    if (item.itemType === ItemType.FOCUS) {
      // Foco: tudo bloqueado, menos o que está na LIST (a allowlist da sessão).
      match = websitesObj.isWildcard ? false : !isUrlMatch(websitesObj.LIST.urlRegexPattern, websiteUrl)
    } else {
      match = false
      const isWhiteListed = isUrlMatch(websitesObj.WHITELIST.urlRegexPattern, websiteUrl)
      if (!isWhiteListed) {
        if (websitesObj.isWildcard) {
          match = true
        } else {
          if (isUrlMatch(websitesObj.LIST.urlRegexPattern, websiteUrl)) match = true

          if (!match) {
            for (const listKey of Object.keys(websitesObj.CURATED_LISTS) as CuratedList[]) {
              if (!websitesObj.CURATED_LISTS[listKey].enabled) continue
              if (await isDomainBlockedInList(listKey, websiteUrl)) {
                match = true
                break
              }
            }
          }

          if (!match) {
            const keywords = websitesObj.KEYWORDS
            const applyTo = keywords.applyTo
            if (applyTo.fullUrl !== false && isStringContainKeyword(keywords.urlRegexPattern, websiteUrl)) {
              match = true
            }
            if (!match && applyTo.title !== false && websiteTitle &&
                isStringContainKeyword(keywords.urlRegexPattern, websiteTitle)) {
              match = true
            }
          }
        }
      }
    }

    cacheSet(cacheKey, match)
    if (match) matched.push(item)
  }

  return matched
}

/** Handles de canal do YouTube declarados num item (`@canal`, um por linha). */
export function getBlockedChannelHandles(item: FrictionItem): string[] {
  return (item.websitesObj.YOUTUBE_CHANNELS?.urlRegexPattern || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}
