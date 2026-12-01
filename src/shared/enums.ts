/**
 * Enumerações do domínio.
 * Portadas do DigitalZen 1.0.781 (processo principal, bundle não minificado)
 * mantendo os mesmos valores literais — isso permite importar dados do app
 * original sem conversão.
 */

export enum ItemType {
  BLOCKER = 'BLOCKER',
  FOCUS = 'FOCUS'
}

/** Tipo de atrito aplicado por um item BLOCKER. */
export enum FrictionType {
  /** Bloqueio puro e simples. */
  BLOCK = 'BLOCK',
  /** Libera N minutos por dia, depois bloqueia. */
  ALLOWANCE = 'ALLOWANCE'
}
export const DEFAULT_FRICTION_TYPE = FrictionType.BLOCK

/** O que acontece quando a cota diária (allowance) acaba. */
export enum UsageAllowanceType {
  /** Acabou a cota → bloqueia até o fim do dia. */
  BLOCK_AFTER_ALLOWANCE = 'BLOCK_AFTER_ALLOWANCE',
  /** Alterna: N min liberado, M min bloqueado, repetindo. */
  ROTATE_ALLOWANCE_WITH_BLOCK = 'ROTATE_ALLOWANCE_WITH_BLOCK'
}

/** Métodos de trava que impedem você de desligar um item no impulso. */
export enum LockType {
  /** Senha/texto aleatório que você precisa digitar. */
  PASSWORD = 'PASSWORD',
  /** Espera obrigatória antes de poder desligar. */
  COOLDOWN = 'COOLDOWN',
  /** Um amigo guarda a chave (no original: via servidor). */
  FRIEND = 'FRIEND',
  /** Custo simbólico/aposta. */
  MONEY = 'MONEY',
  /** Só destrava fora da janela agendada. */
  SCHEDULE = 'SCHEDULE',
  /** Você tem que ler/gravar um "puxão de orelha" antes de destravar. */
  ROAST = 'ROAST'
}

/** Listas curadas de domínios embarcadas no app. */
export enum CuratedList {
  ADULT_LIST = 'ADULT_LIST',
  GAMBLING_LIST = 'GAMBLING_LIST',
  SOCIAL_MEDIA_LIST = 'SOCIAL_MEDIA_LIST'
}

export const CURATED_LIST_FILES: Record<CuratedList, string> = {
  [CuratedList.ADULT_LIST]: 'domains-lists/adult.json',
  [CuratedList.GAMBLING_LIST]: 'domains-lists/gambling.json',
  [CuratedList.SOCIAL_MEDIA_LIST]: 'domains-lists/social-media.json'
}

/** Sub-listas dentro de `websitesObj`. */
export enum WebsiteItemType {
  LIST = 'LIST',
  KEYWORDS = 'KEYWORDS',
  WHITELIST = 'WHITELIST',
  CURATED_LISTS = 'CURATED_LISTS',
  YOUTUBE_CHANNELS = 'YOUTUBE_CHANNELS'
}

/** O que a extensão faz com uma aba bloqueada. */
export enum WebsiteBlockAction {
  COVER = 'COVER',
  REDIRECT = 'REDIRECT',
  BLUR = 'BLUR'
}

/** O que o processo principal faz com uma janela bloqueada. */
export enum AppBlockAction {
  MINIMIZE = 'MINIMIZE',
  CLOSE = 'CLOSE'
}

export enum FocusMode {
  SIMPLE = 'simple',
  POMODORO = 'pomodoro',
  STOPWATCH = 'stopwatch'
}

export enum PomodoroPhase {
  FOCUS = 'focus',
  SHORT_BREAK = 'shortBreak',
  LONG_BREAK = 'longBreak'
}

/** Durante a pausa do pomodoro, os bloqueios continuam valendo? */
export enum BreakBlockingMode {
  FREE = 'free',
  BLOCKED = 'blocked'
}

export enum Day {
  SUNDAY = 0,
  MONDAY = 1,
  TUESDAY = 2,
  WEDNESDAY = 3,
  THURSDAY = 4,
  FRIDAY = 5,
  SATURDAY = 6
}

export enum YoutubeRestrictLevel {
  MODERATE = 'moderate',
  STRICT = 'strict'
}

export enum ImageFilterMode {
  /** Analisa e esconde depois que a imagem carrega. */
  AFTER = 'after',
  /** Segura a imagem até a análise terminar. */
  GATE = 'gate'
}

export enum ImageFilterAction {
  BLUR = 'blur',
  REPLACE = 'replace',
  REMOVE = 'remove'
}

export enum ImageFilterModel {
  MOBILENET = 'mobilenet',
  VIT_BASE = 'vit_base'
}

/** Estado corrente de um item, calculado a cada tick do engine. */
export enum ItemRuntimeStatus {
  /** Desligado pelo usuário. */
  OFF = 'OFF',
  /** Ligado e bloqueando agora. */
  ACTIVE = 'ACTIVE',
  /** Ligado, mas ainda dentro da cota diária. */
  ACTIVE_WITH_ALLOWANCE = 'ACTIVE_WITH_ALLOWANCE',
  /** Ligado, porém fora da janela agendada. */
  WAITING_FOR_SCHEDULE = 'WAITING_FOR_SCHEDULE',
  /** Pausado temporariamente. */
  PAUSED = 'PAUSED'
}
