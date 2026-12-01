import type {
  AppBlockAction, BreakBlockingMode, CuratedList, Day, FocusMode, FrictionType,
  ImageFilterAction, ImageFilterMode, ImageFilterModel, ItemRuntimeStatus, ItemType,
  LockType, PomodoroPhase, UsageAllowanceType, WebsiteBlockAction, YoutubeRestrictLevel
} from './enums'

/* ------------------------------------------------------------------ apps */

/** Um app instalado, como o engine o enxerga. */
export interface AppItem {
  /**
   * Identificador estável e case-insensitive do app.
   * Linux: o nome do arquivo .desktop sem extensão (ex.: "org.mozilla.firefox").
   * É por ele que o matching acontece.
   */
  applicationUniqId: string
  name: string
  executablePath?: string
  iconDataUrl?: string
  /** "linux" | "windows" | "darwin" — lista é compartilhada entre máquinas. */
  os?: string
}

/** Regras avançadas de app, para o que não dá para escolher numa lista. */
export interface AdvancedAppRules {
  /** Padrões por título de janela, um por linha. Aceita `*` no início/fim. */
  byTitle: string
  /** Padrões por caminho do executável, um por linha. */
  byPath: string
  /** Atalho para pegar qualquer jogo rodando via Steam. */
  isBlockAllSteamGames: boolean
}

export interface AppsObj {
  /** `true` = todos os apps (exceto o que estiver na whitelist do foco). */
  isWildcard: boolean
  appsList: AppItem[]
  advanced: AdvancedAppRules
}

/* -------------------------------------------------------------- websites */

export interface WebsiteListItem {
  type: 'LIST' | 'WHITELIST' | 'YOUTUBE_CHANNELS'
  name: string
  /** Um padrão por linha. Domínio puro vira regex de domínio; `*` vira `.*`. */
  urlRegexPattern: string
}

export interface WebsiteKeywordsItem {
  type: 'KEYWORDS'
  name: 'KEYWORDS'
  /** Uma palavra-chave por linha. */
  urlRegexPattern: string
  applyTo: { domainOnly: boolean; title: boolean; fullUrl: boolean }
}

export interface WebsitesObj {
  /** `true` = toda a internet. */
  isWildcard: boolean
  LIST: WebsiteListItem
  KEYWORDS: WebsiteKeywordsItem
  WHITELIST: WebsiteListItem
  CURATED_LISTS: Record<CuratedList, { enabled: boolean }>
  YOUTUBE_CHANNELS: WebsiteListItem
}

/* ------------------------------------------------------------------ lock */

export interface LockData {
  isLocked: boolean
  type: LockType
  /** Minutos de trava (COOLDOWN / SCHEDULE). */
  lockLength: number
  /** Timestamp em ms a partir do qual a trava cai sozinha. 0 = sem prazo. */
  lockOpenUnixTime: number
  /** Para PASSWORD: hash da senha. Nunca guardamos texto puro. */
  passwordHash?: string
  /** Para ROAST: o texto que você escreveu para o seu "eu" do futuro. */
  roastText?: string
}

/* ----------------------------------------------------------- allowance */

export interface AllowanceData {
  allowanceBlockType: UsageAllowanceType
  /** Minutos liberados por dia (ou por ciclo, no modo ROTATE). */
  allowanceInMin: number
  /** Minutos de bloqueio depois da cota. Default 1440 (resto do dia). */
  allowanceBlockInMin: number
}

/** Contabilidade de uso, por item, zerada a cada dia. */
export interface FrictionUsageData {
  usageDurationInSec: number
  usageLastCallTimeInMs: number
  /** Enquanto `Date.now() < pausedUntil`, o item não bloqueia. */
  pausedUntil: number | null
  /** Quando o bloqueio pós-cota começou (modo ROTATE). */
  blockDecisionTime: number | null
  pauseCounter: number
}

/* ------------------------------------------------------------- item */

export interface BlockScreenData {
  /** Frases que aparecem na tela de bloqueio. */
  reminders: string[]
  isShowFunnySuggestion: boolean
}

/** Um Friction: a unidade central do app. */
export interface FrictionItem {
  id: string
  subject: string
  description: string
  itemType: ItemType
  isActive: boolean
  isActiveLockData: LockData
  /** Itens gerados pelo engine (ex.: a sessão de foco corrente) não são persistidos. */
  virtual: boolean
  createdAt: number
  updatedAt: number
  appsObj: AppsObj
  websitesObj: WebsitesObj
  frictionType: FrictionType
  allowanceData: AllowanceData
  /** Dias da semana em que o item vale. Chave = Day. */
  schedule: Record<number, boolean>
  /** Janelas de horário dentro dos dias marcados. Vazio = o dia inteiro. */
  timeWindows: TimeWindow[]
  blockScreenData: BlockScreenData
}

/** Janela "das HH:MM às HH:MM". Se `endMinute < startMinute`, cruza a meia-noite. */
export interface TimeWindow {
  startMinute: number
  endMinute: number
}

/* ------------------------------------------------------------- focus */

export interface PomodoroConfig {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  /** A cada N pomodoros, a pausa é longa. */
  longBreakInterval: number
  breakBlockingMode: BreakBlockingMode
}

export interface PomodoroState {
  phase: PomodoroPhase
  pomodoroCount: number
  phaseStartTime: number
  phaseEndTime: number
}

export interface FocusGoal {
  id: string
  text: string
  done: boolean
}

export interface FocusSession {
  focusSessionId: string
  subject: string
  appsObj: AppsObj
  websitesObj: WebsitesObj
  startTime: number
  endTime: number
  minutes: number
  mode: FocusMode
  pomodoro: PomodoroConfig
  pomodoroState: PomodoroState | null
  isLaunchOnStart: boolean
  allowAddingDuringSession: boolean
  /** Sem botão de parar: você se compromete até o fim. */
  noStopButton: boolean
  itemType: ItemType.FOCUS
  goals: FocusGoal[]
  runtimeUpdateTime: number
}

export interface FocusPoints {
  remainingFocusPoints: number
  totalPointsEverEarned: number
}

/** Uma sessão de foco concluída, para o histórico e as estatísticas. */
export interface FocusSessionRecord {
  id: string
  subject: string
  mode: FocusMode
  startedAt: number
  endedAt: number
  plannedMinutes: number
  actualMinutes: number
  completed: boolean
  pomodorosDone: number
  goalsTotal: number
  goalsDone: number
  pointsEarned: number
}

/* --------------------------------------------------------- settings */

export interface AppUsageConfig {
  isLaunchOnStartup: boolean
  /** Navegador sem a extensão instalada é tratado como app bloqueado. */
  isBlockBrowsersWithoutExtension: boolean
  /** Remove a opção de sair do app enquanto houver bloqueio ativo. */
  isNoQuitOption: boolean
  isUninstallProtection: boolean
  /** Detecta relógio adiantado para burlar agendamento. */
  isClockTamperProtection: boolean
  clockTamperProtectionTimezoneOffsetMin: number | null
  clockTamperProtectionTimezone: string | null
  isBlockFileUrls: boolean
  isBlockUnsupportedBrowsers: boolean
  isStrongEnforcementOn: boolean
  websiteBlockAction: WebsiteBlockAction
}

export interface AppBehaviorConfig {
  appBlockAction: AppBlockAction
  /** Aplica a ação de app também ao navegador (normalmente o site é coberto). */
  applyBlockActionToBrowser: boolean
}

export interface NotificationsConfig {
  isShowNotificationBeforeBlock: boolean
  isShowCountdownWindow: boolean
  minutesBeforeBlockToNotify: number
  isShowMinimizeToTrayMsg: boolean
}

export interface ExtensionsFeaturesConf {
  safeSearch: { enabled: boolean }
  youtubeRestrict: { enabled: boolean; level: YoutubeRestrictLevel }
  feedHiding: {
    enabled: boolean
    platforms: { youtube: boolean; x: boolean; reddit: boolean; linkedin: boolean; facebook: boolean; instagram: boolean; tiktok: boolean }
  }
  shortsReels: {
    enabled: boolean
    platforms: { youtube: boolean; instagram: boolean; facebook: boolean; tiktok: boolean }
  }
  distractionHiding: {
    enabled: boolean
    surfaces: { recommended: boolean; comments: boolean; endScreen: boolean; liveChat: boolean; sidebar: boolean }
  }
  socialNsfwLabels: { enabled: boolean }
  redditNsfwSub: { enabled: boolean }
  imageFilter: {
    enabled: boolean
    mode: ImageFilterMode
    action: ImageFilterAction
    model: ImageFilterModel
    /** 0..1 — quanto menor, mais sensível. */
    sensitivity: number
    /** Se o modelo falhar, deixa passar em vez de bloquear. */
    failOpen: boolean
    failOpenMs: number
    modelUrl?: string
  }
  channelBlock: { enabled: boolean; blockedChannels: string[] }
}

export interface UserPreferences {
  /** "a cada X minutos de foco, ganhe Y pontos". */
  focusRatio: { forEveryFocusMinutes: number; earnFocusPoint: number }
  firstDayOfTheWeek: Day
  dateFormat: string
  theme: 'system' | 'light' | 'dark'
  locale: 'pt-BR' | 'en'
}

export interface ClientSettings {
  isCompletedOnboarding: boolean
  clientId: string
  preferences: UserPreferences
  notifications: NotificationsConfig
  appUsageConfig: AppUsageConfig
  appBehaviorConfig: AppBehaviorConfig
  extensionsFeaturesConf: ExtensionsFeaturesConf
  /** Trava global de emergência: segura TODAS as configurações. */
  emergencyLock: LockData
  logLevel: 'error' | 'warn' | 'info' | 'debug' | 'trace'
}

/* ------------------------------------------------------- runtime/ipc */

/** Uma janela aberta detectada pelo sistema. */
export interface WindowObj {
  sessionWindowId: string | number
  applicationUniqId: string
  winTitle: string
  executablePath?: string
  pid?: number
  isFocused?: boolean
}

/** Uma aba de navegador reportada pela extensão. */
export interface UrlObj {
  url: string
  title?: string
  tabId?: number
  browser?: string
}

/** O veredito do engine sobre uma janela ou aba. */
export interface BlockDecision {
  blocked: boolean
  /** Itens que casaram com o alvo. */
  matchedItemIds: string[]
  reason: 'FRICTION' | 'FOCUS' | 'ALLOWANCE_OVER' | 'NONE'
  subject?: string
  reminders?: string[]
  /** Minutos restantes de cota, quando houver. */
  allowanceRemainingMin?: number
}

export interface ItemRuntime {
  id: string
  status: ItemRuntimeStatus
  usage: FrictionUsageData
  allowanceRemainingSec: number
  nextScheduleChangeAt: number | null
}

export interface EngineSnapshot {
  updatedAt: number
  items: ItemRuntime[]
  focusSession: FocusSession | null
  focusPoints: FocusPoints
  blockedNowCount: number
  extensionConnected: boolean
}

export interface DbShape {
  frictions: FrictionItem[]
  settings: ClientSettings
  focusSession: FocusSession
  focusPoints: FocusPoints
  focusHistory: FocusSessionRecord[]
  usage: Record<string, FrictionUsageData>
  installedAppsCache: AppItem[]
  schemaVersion: number
}

/** O que a UI mostra quando uma trava precisa ser vencida. */
export interface LockChallenge {
  type: import('./enums').LockType
  randomText?: string
  opensAt?: number
  message: string
}

/** Resposta de ligar/desligar um item: ou funcionou, ou veio um desafio. */
export interface ToggleResult {
  ok: boolean
  item?: FrictionItem
  challenge?: LockChallenge
}
