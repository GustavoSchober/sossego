import type { FrictionItem, TimeWindow } from '@shared/types'

/**
 * Agendamento: em quais dias da semana e em quais faixas de horário um item
 * vale. `timeWindows` vazio significa o dia inteiro.
 */

export function minutesOfDay(date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes()
}

/** Uma janela que termina antes de começar cruza a meia-noite. */
export function isInWindow(win: TimeWindow, minute: number): boolean {
  if (win.startMinute === win.endMinute) return true
  if (win.startMinute < win.endMinute) {
    return minute >= win.startMinute && minute < win.endMinute
  }
  return minute >= win.startMinute || minute < win.endMinute
}

export function isScheduledNow(item: FrictionItem, now = new Date()): boolean {
  if (item.schedule && item.schedule[now.getDay()] === false) return false
  const windows = item.timeWindows || []
  if (windows.length === 0) return true
  const minute = minutesOfDay(now)
  return windows.some((win) => isInWindow(win, minute))
}

/** Próximo instante em que `isScheduledNow` muda de resposta. Para a UI. */
export function nextScheduleChangeAt(item: FrictionItem, now = new Date()): number | null {
  const windows = item.timeWindows || []
  if (windows.length === 0) return null
  const minute = minutesOfDay(now)
  const boundaries = windows.flatMap((w) => [w.startMinute, w.endMinute]).sort((a, b) => a - b)
  const next = boundaries.find((b) => b > minute)
  const base = new Date(now)
  base.setSeconds(0, 0)
  if (next === undefined) {
    // Nada mais hoje: a próxima mudança é a primeira fronteira de amanhã.
    base.setHours(0, 0, 0, 0)
    return base.getTime() + 24 * 60 * 60 * 1000 + boundaries[0] * 60 * 1000
  }
  base.setHours(0, 0, 0, 0)
  return base.getTime() + next * 60 * 1000
}

/** Itens que começam a valer nos próximos N minutos — usado para avisar antes. */
export function getItemsStartingWithin(items: FrictionItem[], minutes: number, now = new Date()): FrictionItem[] {
  const horizon = now.getTime() + minutes * 60 * 1000
  return items.filter((item) => {
    if (!item.isActive) return false
    if (isScheduledNow(item, now)) return false
    const next = nextScheduleChangeAt(item, now)
    return next !== null && next <= horizon
  })
}
