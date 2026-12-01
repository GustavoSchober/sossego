import { EventEmitter } from 'node:events'
import { AppBlockAction, FrictionType, ItemRuntimeStatus, ItemType } from '@shared/enums'
import type {
  BlockDecision, EngineSnapshot, FrictionItem, ItemRuntime, UrlObj, WindowObj
} from '@shared/types'
import { data, write } from '../storage/db'
import { logger } from '../logger'
import { getPlatform } from '../platform'
import { matchApps, matchWebsites } from './matcher'
import { isScheduledNow, nextScheduleChangeAt } from './schedule'
import { evaluateAllowance, getUsage, isPaused, touchUsage } from './usage'
import { asVirtualItem, isFocusRunning, tickPomodoro } from './focus'

/**
 * O motor.
 *
 * A cada tick: monta a lista de itens que valem agora, pergunta ao sistema
 * quais janelas estão abertas, cruza as duas coisas e aplica a ação. Sites são
 * tratados por consulta, não por tick — quem pergunta é a extensão, a cada aba.
 *
 * Duas decisões moldam o resto:
 *
 * 1. Uso só conta quando o app está em primeiro plano. Uma janela aberta atrás
 *    de outra não gasta a sua cota diária.
 * 2. Fora da janela agendada, o item não bloqueia e também não acumula uso.
 */

const TICK_INTERVAL_MS = 2000

export const engineEvents = new EventEmitter()

let timer: NodeJS.Timeout | null = null
let running = false
let lastSnapshot: EngineSnapshot | null = null
let extensionConnected = false
/** Itens que bloquearam na última volta, para não repetir log e notificação. */
const blockedLastTick = new Set<string>()

export function setExtensionConnected(connected: boolean): void {
  if (extensionConnected === connected) return
  extensionConnected = connected
  logger.info(`extensão ${connected ? 'conectada' : 'desconectada'}`)
  engineEvents.emit('extension', connected)
}

export const isExtensionConnected = (): boolean => extensionConnected

/* ------------------------------------------------- itens ativos agora */

/** Um item está "armado": ligado, dentro do horário e não pausado. */
function isArmed(item: FrictionItem): boolean {
  if (!item.isActive) return false
  if (!isScheduledNow(item)) return false
  if (isPaused(getUsage(item.id))) return false
  return true
}

/**
 * Itens que o matcher deve considerar neste instante — incluindo a sessão de
 * foco como item virtual, se ela estiver rodando.
 */
export function getActiveItems(): FrictionItem[] {
  const items = data().frictions.filter(isArmed)
  const focusItem = asVirtualItem()
  if (focusItem) items.push(focusItem)
  return items
}

/**
 * Dos itens que casaram, quais de fato bloqueiam agora.
 * Um item de cota só bloqueia depois que o tempo liberado acabou.
 */
function filterEnforcing(matched: FrictionItem[], countUsage: boolean): {
  blocking: FrictionItem[]
  allowanceRemainingSec: number | null
} {
  const blocking: FrictionItem[] = []
  let allowanceRemainingSec: number | null = null

  for (const item of matched) {
    if (item.itemType === ItemType.FOCUS || item.frictionType !== FrictionType.ALLOWANCE) {
      blocking.push(item)
      continue
    }
    const usage = getUsage(item.id)
    const verdict = evaluateAllowance(item.allowanceData, usage)
    if (verdict.shouldBlock) {
      blocking.push(item)
    } else if (allowanceRemainingSec === null || verdict.remainingSec < allowanceRemainingSec) {
      allowanceRemainingSec = verdict.remainingSec
    }
    if (countUsage && !verdict.shouldBlock) {
      // Está consumindo a cota: o relógio corre.
      data().usage[item.id] = { ...usage }
    }
  }
  return { blocking, allowanceRemainingSec }
}

function toDecision(
  matched: FrictionItem[],
  blocking: FrictionItem[],
  allowanceRemainingSec: number | null
): BlockDecision {
  if (blocking.length === 0) {
    return {
      blocked: false,
      matchedItemIds: matched.map((i) => i.id),
      reason: 'NONE',
      ...(allowanceRemainingSec !== null
        ? { allowanceRemainingMin: Math.ceil(allowanceRemainingSec / 60) }
        : {})
    }
  }
  const primary = blocking[0]
  const isFocus = primary.itemType === ItemType.FOCUS
  const isAllowanceOver =
    !isFocus && primary.frictionType === FrictionType.ALLOWANCE
  return {
    blocked: true,
    matchedItemIds: blocking.map((i) => i.id),
    reason: isFocus ? 'FOCUS' : isAllowanceOver ? 'ALLOWANCE_OVER' : 'FRICTION',
    subject: primary.subject || (isFocus ? 'Sessão de foco' : 'Bloqueio'),
    reminders: primary.blockScreenData?.reminders ?? []
  }
}

/* ------------------------------------------------------------ websites */

/** Chamado pela extensão a cada aba. É o caminho quente do app. */
export async function decideForUrl(urlObj: UrlObj): Promise<BlockDecision> {
  const items = getActiveItems()
  if (items.length === 0) {
    return { blocked: false, matchedItemIds: [], reason: 'NONE' }
  }
  const matched = await matchWebsites(items, urlObj)
  if (matched.length === 0) {
    return { blocked: false, matchedItemIds: [], reason: 'NONE' }
  }
  const { blocking, allowanceRemainingSec } = filterEnforcing(matched, false)
  return toDecision(matched, blocking, allowanceRemainingSec)
}

/**
 * A aba ativa está consumindo cota — a extensão avisa de tempos em tempos.
 * Separado de `decideForUrl` porque consultar não deve gastar tempo.
 */
export async function reportUrlUsage(urlObj: UrlObj): Promise<void> {
  const items = getActiveItems().filter(
    (i) => i.itemType === ItemType.BLOCKER && i.frictionType === FrictionType.ALLOWANCE
  )
  if (items.length === 0) return
  const matched = await matchWebsites(items, urlObj)
  for (const item of matched) {
    const usage = getUsage(item.id)
    const updated = { ...usage }
    const elapsedSec = updated.usageLastCallTimeInMs
      ? Math.round((Date.now() - updated.usageLastCallTimeInMs) / 1000)
      : 0
    if (elapsedSec > 0 && elapsedSec <= 60) {
      updated.usageDurationInSec = (updated.usageDurationInSec || 0) + elapsedSec
    }
    updated.usageLastCallTimeInMs = Date.now()
    data().usage[item.id] = updated
  }
  if (matched.length > 0) await write()
}

/* ---------------------------------------------------------------- apps */

async function enforceWindow(win: WindowObj, blocking: FrictionItem[]): Promise<void> {
  const settings = data().settings
  const platform = getPlatform()
  const action = settings.appBehaviorConfig.appBlockAction

  const first = blocking[0]
  if (!blockedLastTick.has(String(win.sessionWindowId))) {
    logger.info(`bloqueando "${win.applicationUniqId}" (${win.winTitle || 'sem título'}) por "${first.subject}"`)
  }
  blockedLastTick.add(String(win.sessionWindowId))

  let done = false
  if (action === AppBlockAction.MINIMIZE && platform.capabilities.canMinimize) {
    done = await platform.minimizeWindow(win)
  }
  if (!done) {
    // Sem minimizar disponível (ou falhou), fechar é o que resta.
    done = await platform.closeWindow(win)
  }
  if (!done) {
    logger.warn(`não consegui aplicar o bloqueio em "${win.applicationUniqId}"`)
  }
  engineEvents.emit('appBlocked', { window: win, item: first })
}

async function tickApps(): Promise<number> {
  const items = getActiveItems()
  const platform = getPlatform()

  if (items.length === 0) {
    blockedLastTick.clear()
    return 0
  }

  let windows: WindowObj[]
  try {
    windows = await platform.listOpenWindows()
  } catch (e) {
    logger.warn(`falha ao listar janelas: ${e}`)
    return 0
  }

  const stillBlocked = new Set<string>()
  let blockedCount = 0
  const usageCountedFor = new Set<string>()

  for (const win of windows) {
    const matched = matchApps(items, win)
    if (matched.length === 0) continue

    // Só a janela em foco consome cota. Sem enumeração de janelas não há
    // noção de foco, então contamos o que estiver rodando.
    const countsUsage = platform.capabilities.windowEnumeration ? !!win.isFocused : true

    if (countsUsage) {
      for (const item of matched) {
        if (item.virtual || usageCountedFor.has(item.id)) continue
        if (item.frictionType !== FrictionType.ALLOWANCE) continue
        usageCountedFor.add(item.id)
        const usage = getUsage(item.id)
        const elapsedSec = usage.usageLastCallTimeInMs
          ? Math.round((Date.now() - usage.usageLastCallTimeInMs) / 1000)
          : 0
        if (elapsedSec > 0 && elapsedSec <= 60) {
          usage.usageDurationInSec = (usage.usageDurationInSec || 0) + elapsedSec
        }
        usage.usageLastCallTimeInMs = Date.now()
      }
    }

    const { blocking } = filterEnforcing(matched, false)
    if (blocking.length === 0) continue

    stillBlocked.add(String(win.sessionWindowId))
    blockedCount++
    await enforceWindow(win, blocking)
  }

  // Itens de cota que não estão em uso: só "tocam" o relógio, sem acumular.
  for (const item of items) {
    if (item.virtual) continue
    if (item.frictionType !== FrictionType.ALLOWANCE) continue
    if (!usageCountedFor.has(item.id)) touchUsage(item.id)
  }

  for (const id of [...blockedLastTick]) {
    if (!stillBlocked.has(id)) blockedLastTick.delete(id)
  }
  return blockedCount
}

/* --------------------------------------------------------------- tick */

function buildRuntime(item: FrictionItem): ItemRuntime {
  const usage = getUsage(item.id)
  let status: ItemRuntimeStatus
  let allowanceRemainingSec = 0

  if (!item.isActive) {
    status = ItemRuntimeStatus.OFF
  } else if (isPaused(usage)) {
    status = ItemRuntimeStatus.PAUSED
  } else if (!isScheduledNow(item)) {
    status = ItemRuntimeStatus.WAITING_FOR_SCHEDULE
  } else if (item.frictionType === FrictionType.ALLOWANCE) {
    const verdict = evaluateAllowance(item.allowanceData, usage)
    allowanceRemainingSec = verdict.remainingSec
    status = verdict.shouldBlock ? ItemRuntimeStatus.ACTIVE : ItemRuntimeStatus.ACTIVE_WITH_ALLOWANCE
  } else {
    status = ItemRuntimeStatus.ACTIVE
  }

  return {
    id: item.id,
    status,
    usage,
    allowanceRemainingSec,
    nextScheduleChangeAt: nextScheduleChangeAt(item)
  }
}

export function buildSnapshot(blockedNowCount = lastSnapshot?.blockedNowCount ?? 0): EngineSnapshot {
  const d = data()
  return {
    updatedAt: Date.now(),
    items: d.frictions.map(buildRuntime),
    focusSession: isFocusRunning() ? d.focusSession : null,
    focusPoints: d.focusPoints,
    blockedNowCount,
    extensionConnected
  }
}

async function tick(): Promise<void> {
  if (running) return
  running = true
  try {
    const phaseChanged = tickPomodoro()
    if (phaseChanged) {
      engineEvents.emit('pomodoroPhase', phaseChanged)
      await write()
    }

    // Sessão com prazo que venceu: encerra sozinha.
    const session = data().focusSession
    if (session.startTime && session.endTime && Date.now() >= session.endTime && session.mode === 'simple') {
      const { stopFocus } = await import('./focus')
      const record = await stopFocus({ completed: true })
      engineEvents.emit('focusCompleted', record)
    }

    const blockedCount = await tickApps()
    await write()

    lastSnapshot = buildSnapshot(blockedCount)
    engineEvents.emit('snapshot', lastSnapshot)
  } catch (e) {
    logger.error(`erro no tick do motor: ${e instanceof Error ? e.stack : e}`)
  } finally {
    running = false
  }
}

export function startEngine(): void {
  if (timer) return
  timer = setInterval(() => void tick(), TICK_INTERVAL_MS)
  void tick()
  logger.info(`motor iniciado (tick de ${TICK_INTERVAL_MS}ms)`)
}

export function stopEngine(): void {
  if (!timer) return
  clearInterval(timer)
  timer = null
  logger.info('motor parado')
}

export const getLastSnapshot = (): EngineSnapshot => lastSnapshot ?? buildSnapshot(0)
