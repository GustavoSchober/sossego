import { BreakBlockingMode, FocusMode, ItemType, PomodoroPhase } from '@shared/enums'
import { getNewFrictionItem, getResetFocusSession, newId } from '@shared/defaults'
import type { FocusSession, FocusSessionRecord, FrictionItem, PomodoroConfig, PomodoroState } from '@shared/types'
import { data, write } from '../storage/db'
import { logger } from '../logger'

/**
 * Sessão de foco.
 *
 * Existe sempre uma sessão (`APP_FOCUS`), ligada ou desligada. Enquanto ela
 * roda, o engine a trata como um item virtual do tipo FOCUS — com a lógica
 * invertida: o que está na lista é o que continua permitido.
 */

export function getFocusSession(): FocusSession {
  return data().focusSession
}

export function isFocusRunning(session = getFocusSession()): boolean {
  if (!session.startTime) return false
  if (session.mode === FocusMode.STOPWATCH) return true
  return Date.now() < session.endTime
}

/** Segundos restantes da sessão (ou decorridos, no cronômetro). */
export function focusRemainingSec(session = getFocusSession()): number {
  if (!isFocusRunning(session)) return 0
  if (session.mode === FocusMode.STOPWATCH) {
    return Math.floor((Date.now() - session.startTime) / 1000)
  }
  return Math.max(0, Math.floor((session.endTime - Date.now()) / 1000))
}

/* ----------------------------------------------------------- pomodoro */

/** Portado do `computeNextPhase` original. */
export function computeNextPhase(
  current: Pick<PomodoroState, 'phase' | 'pomodoroCount'>,
  config: PomodoroConfig
): Pick<PomodoroState, 'phase' | 'pomodoroCount'> {
  if (current.phase === PomodoroPhase.FOCUS) {
    const pomodoroCount = current.pomodoroCount + 1
    const phase =
      pomodoroCount % config.longBreakInterval === 0 ? PomodoroPhase.LONG_BREAK : PomodoroPhase.SHORT_BREAK
    return { phase, pomodoroCount }
  }
  return { phase: PomodoroPhase.FOCUS, pomodoroCount: current.pomodoroCount }
}

export function buildPhaseState(
  next: Pick<PomodoroState, 'phase' | 'pomodoroCount'>,
  now: number,
  config: PomodoroConfig
): PomodoroState {
  const minutesMap: Record<PomodoroPhase, number> = {
    [PomodoroPhase.FOCUS]: config.focusMinutes,
    [PomodoroPhase.SHORT_BREAK]: config.shortBreakMinutes,
    [PomodoroPhase.LONG_BREAK]: config.longBreakMinutes
  }
  return {
    phase: next.phase,
    pomodoroCount: next.pomodoroCount,
    phaseStartTime: now,
    phaseEndTime: now + minutesMap[next.phase] * 60 * 1000
  }
}

/** Durante a pausa, os bloqueios caem se o modo for FREE. */
export function isBlockingSuspendedByBreak(session = getFocusSession()): boolean {
  const state = session.pomodoroState
  if (session.mode !== FocusMode.POMODORO || !state) return false
  if (state.phase === PomodoroPhase.FOCUS) return false
  return session.pomodoro.breakBlockingMode === BreakBlockingMode.FREE
}

/** Avança a fase se ela venceu. Devolve a nova fase, ou null se nada mudou. */
export function tickPomodoro(session = getFocusSession()): PomodoroPhase | null {
  if (session.mode !== FocusMode.POMODORO || !session.pomodoroState) return null
  const now = Date.now()
  if (now < session.pomodoroState.phaseEndTime) return null
  const next = computeNextPhase(session.pomodoroState, session.pomodoro)
  session.pomodoroState = buildPhaseState(next, now, session.pomodoro)
  session.endTime = session.pomodoroState.phaseEndTime
  session.runtimeUpdateTime = now
  logger.info(`pomodoro: nova fase ${next.phase} (#${next.pomodoroCount})`)
  return next.phase
}

export async function skipPhase(): Promise<PomodoroPhase | null> {
  const session = getFocusSession()
  if (session.mode !== FocusMode.POMODORO || !session.pomodoroState) return null
  const next = computeNextPhase(session.pomodoroState, session.pomodoro)
  session.pomodoroState = buildPhaseState(next, Date.now(), session.pomodoro)
  session.endTime = session.pomodoroState.phaseEndTime
  await write()
  return next.phase
}

/* ------------------------------------------------------ start / stop */

export async function startFocus(patch: Partial<FocusSession> = {}): Promise<FocusSession> {
  const d = data()
  const session = { ...d.focusSession, ...patch }
  const now = Date.now()

  session.startTime = now
  session.runtimeUpdateTime = now

  if (session.mode === FocusMode.POMODORO) {
    session.pomodoroState = buildPhaseState(
      { phase: PomodoroPhase.FOCUS, pomodoroCount: 0 },
      now,
      session.pomodoro
    )
    session.endTime = session.pomodoroState.phaseEndTime
  } else if (session.mode === FocusMode.STOPWATCH) {
    session.pomodoroState = null
    session.endTime = 0
  } else {
    session.pomodoroState = null
    session.endTime = now + Math.max(1, session.minutes) * 60 * 1000
  }

  d.focusSession = session
  await write()
  logger.info(`foco iniciado: ${session.mode}, assunto "${session.subject || '(sem assunto)'}"`)
  return session
}

/**
 * Encerra a sessão, registra no histórico e credita pontos de foco.
 * `force` ignora o compromisso de "sem botão de parar".
 */
export async function stopFocus(opts: { force?: boolean; completed?: boolean } = {}): Promise<FocusSessionRecord | null> {
  const d = data()
  const session = d.focusSession
  if (!session.startTime) return null
  if (session.noStopButton && !opts.force && !opts.completed) {
    throw new Error('Esta sessão foi iniciada sem botão de parar.')
  }

  const now = Date.now()
  const actualMinutes = Math.max(0, Math.round((now - session.startTime) / 60000))
  const ratio = d.settings.preferences.focusRatio
  const pointsEarned =
    ratio.forEveryFocusMinutes > 0
      ? Math.floor(actualMinutes / ratio.forEveryFocusMinutes) * ratio.earnFocusPoint
      : 0

  const record: FocusSessionRecord = {
    id: newId(),
    subject: session.subject,
    mode: session.mode,
    startedAt: session.startTime,
    endedAt: now,
    plannedMinutes: session.mode === FocusMode.STOPWATCH ? actualMinutes : session.minutes,
    actualMinutes,
    completed: !!opts.completed,
    pomodorosDone: session.pomodoroState?.pomodoroCount ?? 0,
    goalsTotal: session.goals.length,
    goalsDone: session.goals.filter((g) => g.done).length,
    pointsEarned
  }

  d.focusHistory.unshift(record)
  if (d.focusHistory.length > 1000) d.focusHistory.length = 1000
  d.focusPoints.remainingFocusPoints += pointsEarned
  d.focusPoints.totalPointsEverEarned += pointsEarned

  // Preserva a configuração para a próxima sessão, zera só o que é de runtime.
  const fresh = getResetFocusSession()
  d.focusSession = {
    ...fresh,
    subject: session.subject,
    appsObj: session.appsObj,
    websitesObj: session.websitesObj,
    minutes: session.minutes,
    mode: session.mode,
    pomodoro: session.pomodoro,
    allowAddingDuringSession: session.allowAddingDuringSession,
    noStopButton: session.noStopButton,
    goals: session.goals.map((g) => ({ ...g, done: false }))
  }

  await write()
  logger.info(`foco encerrado: ${actualMinutes} min, +${pointsEarned} pontos`)
  return record
}

/** A sessão corrente vista como item do engine. Não é persistido. */
export function asVirtualItem(session = getFocusSession()): FrictionItem | null {
  if (!isFocusRunning(session)) return null
  if (isBlockingSuspendedByBreak(session)) return null
  return getNewFrictionItem({
    id: session.focusSessionId,
    subject: session.subject || 'Sessão de foco',
    itemType: ItemType.FOCUS,
    isActive: true,
    virtual: true,
    appsObj: session.appsObj,
    websitesObj: session.websitesObj,
    updatedAt: session.runtimeUpdateTime || session.startTime,
    blockScreenData: { reminders: [], isShowFunnySuggestion: true }
  })
}
