import { randomUUID } from 'node:crypto'
import {
  AppBlockAction, BreakBlockingMode, CuratedList, Day, DEFAULT_FRICTION_TYPE, FocusMode,
  ImageFilterAction, ImageFilterMode, ImageFilterModel, ItemType, LockType, UsageAllowanceType,
  WebsiteBlockAction, YoutubeRestrictLevel
} from './enums'
import type {
  AllowanceData, AppsObj, ClientSettings, DbShape, ExtensionsFeaturesConf, FocusSession,
  FrictionItem, FrictionUsageData, LockData, PomodoroConfig, UserPreferences, WebsiteKeywordsItem,
  WebsiteListItem, WebsitesObj
} from './types'

export const SCHEMA_VERSION = 1
/** Id fixo da sessão de foco corrente — existe sempre uma, como no original. */
export const APP_FOCUS_ID = 'APP_FOCUS'
/** Se o engine ficar mais que isso sem rodar, não conta o intervalo como uso. */
export const RESET_USAGE_IF_NOT_CALLED_IN_SEC = 60

export const newId = (): string => randomUUID()

export function getDaysObject(value = true): Record<number, boolean> {
  const obj: Record<number, boolean> = {}
  for (const day of Object.values(Day).filter((v) => typeof v === 'number') as number[]) {
    obj[day] = value
  }
  return obj
}

export function getNewWebsiteListItem(
  urlRegexPattern = '',
  type: WebsiteListItem['type'] = 'LIST'
): WebsiteListItem {
  return { type, name: type, urlRegexPattern }
}

export function getEmptyKeywordsItem(): WebsiteKeywordsItem {
  return {
    type: 'KEYWORDS',
    name: 'KEYWORDS',
    urlRegexPattern: '',
    applyTo: { domainOnly: true, title: true, fullUrl: true }
  }
}

export function getEmptyWebsitesObj(): WebsitesObj {
  const curated = {} as WebsitesObj['CURATED_LISTS']
  for (const list of Object.values(CuratedList)) curated[list] = { enabled: false }
  return {
    isWildcard: false,
    LIST: getNewWebsiteListItem(),
    KEYWORDS: getEmptyKeywordsItem(),
    WHITELIST: getNewWebsiteListItem('', 'WHITELIST'),
    CURATED_LISTS: curated,
    YOUTUBE_CHANNELS: getNewWebsiteListItem('', 'YOUTUBE_CHANNELS')
  }
}

export function getEmptyAppsObj(): AppsObj {
  return {
    isWildcard: false,
    appsList: [],
    advanced: { byTitle: '', byPath: '', isBlockAllSteamGames: false }
  }
}

export function getResetAllowanceData(): AllowanceData {
  return {
    allowanceBlockType: UsageAllowanceType.BLOCK_AFTER_ALLOWANCE,
    allowanceInMin: 0,
    allowanceBlockInMin: 60 * 24
  }
}

export function getResetUsageData(): FrictionUsageData {
  return {
    usageDurationInSec: 0,
    usageLastCallTimeInMs: 0,
    pausedUntil: null,
    blockDecisionTime: null,
    pauseCounter: 0
  }
}

export function getUnlockedLockData(): LockData {
  return { isLocked: false, type: LockType.PASSWORD, lockLength: 0, lockOpenUnixTime: 0 }
}

export function getNewFrictionItem(overrides: Partial<FrictionItem> = {}): FrictionItem {
  const now = Date.now()
  return {
    id: newId(),
    subject: '',
    description: '',
    itemType: ItemType.BLOCKER,
    isActive: false,
    isActiveLockData: getUnlockedLockData(),
    virtual: false,
    createdAt: now,
    updatedAt: now,
    appsObj: getEmptyAppsObj(),
    websitesObj: getEmptyWebsitesObj(),
    frictionType: DEFAULT_FRICTION_TYPE,
    allowanceData: getResetAllowanceData(),
    schedule: getDaysObject(),
    timeWindows: [],
    blockScreenData: { reminders: [], isShowFunnySuggestion: true },
    ...overrides
  }
}

export function getDefaultPomodoroConfig(): PomodoroConfig {
  return {
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    longBreakInterval: 4,
    breakBlockingMode: BreakBlockingMode.BLOCKED
  }
}

export function getResetFocusSession(): FocusSession {
  return {
    focusSessionId: APP_FOCUS_ID,
    subject: '',
    appsObj: getEmptyAppsObj(),
    websitesObj: getEmptyWebsitesObj(),
    startTime: 0,
    endTime: 0,
    minutes: 25,
    mode: FocusMode.SIMPLE,
    pomodoro: getDefaultPomodoroConfig(),
    pomodoroState: null,
    isLaunchOnStart: false,
    allowAddingDuringSession: false,
    noStopButton: false,
    itemType: ItemType.FOCUS,
    goals: [],
    runtimeUpdateTime: 0
  }
}

export function getDefaultExtensionsFeaturesConf(): ExtensionsFeaturesConf {
  return {
    safeSearch: { enabled: false },
    youtubeRestrict: { enabled: false, level: YoutubeRestrictLevel.MODERATE },
    feedHiding: {
      enabled: false,
      platforms: { youtube: true, x: true, reddit: true, linkedin: true, facebook: true, instagram: true, tiktok: true }
    },
    shortsReels: {
      enabled: false,
      platforms: { youtube: true, instagram: true, facebook: true, tiktok: true }
    },
    distractionHiding: {
      enabled: false,
      surfaces: { recommended: true, comments: true, endScreen: true, liveChat: true, sidebar: true }
    },
    socialNsfwLabels: { enabled: false },
    redditNsfwSub: { enabled: false },
    imageFilter: {
      enabled: false,
      mode: ImageFilterMode.AFTER,
      action: ImageFilterAction.BLUR,
      model: ImageFilterModel.MOBILENET,
      sensitivity: 0.7,
      failOpen: false,
      failOpenMs: 8000
    },
    channelBlock: { enabled: false, blockedChannels: [] }
  }
}

export function getDefaultPreferences(): UserPreferences {
  return {
    focusRatio: { forEveryFocusMinutes: 5, earnFocusPoint: 1 },
    firstDayOfTheWeek: Day.SUNDAY,
    dateFormat: 'dd/MM/yyyy',
    theme: 'system',
    locale: 'pt-BR'
  }
}

export function getDefaultSettings(): ClientSettings {
  return {
    isCompletedOnboarding: false,
    clientId: newId(),
    preferences: getDefaultPreferences(),
    notifications: {
      isShowNotificationBeforeBlock: true,
      isShowCountdownWindow: false,
      minutesBeforeBlockToNotify: 5,
      isShowMinimizeToTrayMsg: true
    },
    appUsageConfig: {
      isLaunchOnStartup: false,
      isBlockBrowsersWithoutExtension: false,
      isNoQuitOption: false,
      isUninstallProtection: false,
      isClockTamperProtection: false,
      clockTamperProtectionTimezoneOffsetMin: null,
      clockTamperProtectionTimezone: null,
      isBlockFileUrls: false,
      isBlockUnsupportedBrowsers: false,
      isStrongEnforcementOn: false,
      websiteBlockAction: WebsiteBlockAction.COVER
    },
    appBehaviorConfig: {
      appBlockAction: AppBlockAction.MINIMIZE,
      applyBlockActionToBrowser: false
    },
    extensionsFeaturesConf: getDefaultExtensionsFeaturesConf(),
    emergencyLock: getUnlockedLockData(),
    logLevel: 'info'
  }
}

export function getDefaultDb(): DbShape {
  return {
    frictions: [],
    settings: getDefaultSettings(),
    focusSession: getResetFocusSession(),
    focusPoints: { remainingFocusPoints: 0, totalPointsEverEarned: 0 },
    focusHistory: [],
    usage: {},
    installedAppsCache: [],
    schemaVersion: SCHEMA_VERSION
  }
}
