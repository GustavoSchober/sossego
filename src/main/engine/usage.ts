import { isToday } from 'date-fns'
import { cloneDeep } from 'lodash-es'
import { UsageAllowanceType } from '@shared/enums'
import { getResetUsageData, RESET_USAGE_IF_NOT_CALLED_IN_SEC } from '@shared/defaults'
import type { AllowanceData, FrictionUsageData } from '@shared/types'
import { data, write } from '../storage/db'

/**
 * Contabilidade de uso por item.
 *
 * Portado do `calcUsage` do original: o uso é acumulado pelo tempo decorrido
 * entre chamadas, zera virando o dia, e um intervalo grande demais (app
 * fechado, máquina suspensa) é descartado em vez de contado.
 */

export function getUsage(frictionId: string): FrictionUsageData {
  const store = data().usage
  if (!store[frictionId]) store[frictionId] = getResetUsageData()
  return store[frictionId]
}

export function calcUsage(input?: FrictionUsageData): FrictionUsageData {
  const nowInMs = Date.now()
  const usage = input ? cloneDeep(input) : getResetUsageData()

  if (!usage.usageLastCallTimeInMs) {
    usage.usageLastCallTimeInMs = nowInMs
    usage.usageDurationInSec = 0
    return usage
  }
  if (!isToday(new Date(usage.usageLastCallTimeInMs))) {
    usage.usageDurationInSec = 0
    usage.blockDecisionTime = null
  }
  // Menos de meio segundo não move o ponteiro — evita inflar com ticks rápidos.
  if (nowInMs - usage.usageLastCallTimeInMs < 500) return usage

  const secondsSinceLastCall = Math.round((nowInMs - usage.usageLastCallTimeInMs) / 1000)
  if (secondsSinceLastCall <= RESET_USAGE_IF_NOT_CALLED_IN_SEC) {
    usage.usageDurationInSec = (usage.usageDurationInSec || 0) + secondsSinceLastCall
  }
  usage.usageLastCallTimeInMs = nowInMs
  return usage
}

/** Soma o tempo decorrido ao uso do item. Chamado a cada tick de uso real. */
export async function incrementUsage(frictionId: string): Promise<FrictionUsageData> {
  const store = data().usage
  const updated = calcUsage(store[frictionId])
  store[frictionId] = updated
  await write()
  return updated
}

/** "Toca" o relógio sem acumular — para quando o item não está sendo usado. */
export function touchUsage(frictionId: string): void {
  const usage = getUsage(frictionId)
  if (usage.usageLastCallTimeInMs && !isToday(new Date(usage.usageLastCallTimeInMs))) {
    usage.usageDurationInSec = 0
    usage.blockDecisionTime = null
  }
  usage.usageLastCallTimeInMs = Date.now()
}

export async function resetUsage(frictionId: string): Promise<FrictionUsageData> {
  const fresh = getResetUsageData()
  fresh.usageLastCallTimeInMs = Date.now()
  data().usage[frictionId] = fresh
  await write()
  return fresh
}

/** Pausa o item por N minutos (botão "só mais 5 minutos"). */
export async function pauseItem(frictionId: string, minutes: number): Promise<FrictionUsageData> {
  const usage = getUsage(frictionId)
  usage.pausedUntil = Date.now() + minutes * 60 * 1000
  usage.pauseCounter = (usage.pauseCounter || 0) + 1
  await write()
  return usage
}

export function isPaused(usage: FrictionUsageData): boolean {
  return !!usage.pausedUntil && Date.now() < usage.pausedUntil
}

export interface AllowanceVerdict {
  /** A cota acabou e o item deve bloquear agora. */
  shouldBlock: boolean
  remainingSec: number
}

/**
 * Aplica a cota diária.
 *
 * BLOCK_AFTER_ALLOWANCE: usou os N minutos → bloqueado até o fim do dia.
 * ROTATE_ALLOWANCE_WITH_BLOCK: usou os N minutos → bloqueia por M minutos,
 * depois a cota reinicia e o ciclo recomeça.
 */
export function evaluateAllowance(
  allowance: AllowanceData,
  usage: FrictionUsageData
): AllowanceVerdict {
  const allowanceSec = Math.max(0, allowance.allowanceInMin) * 60
  if (allowanceSec === 0) return { shouldBlock: true, remainingSec: 0 }

  const used = usage.usageDurationInSec || 0
  const remainingSec = Math.max(0, allowanceSec - used)

  if (remainingSec > 0) {
    // Ainda dentro da cota: um bloqueio rotativo anterior já terminou.
    if (allowance.allowanceBlockType === UsageAllowanceType.ROTATE_ALLOWANCE_WITH_BLOCK) {
      usage.blockDecisionTime = null
    }
    return { shouldBlock: false, remainingSec }
  }

  if (allowance.allowanceBlockType === UsageAllowanceType.BLOCK_AFTER_ALLOWANCE) {
    return { shouldBlock: true, remainingSec: 0 }
  }

  // Rotativo: marca o início do bloqueio e libera de novo quando ele vence.
  if (!usage.blockDecisionTime) usage.blockDecisionTime = Date.now()
  const blockEndsAt = usage.blockDecisionTime + Math.max(1, allowance.allowanceBlockInMin) * 60 * 1000
  if (Date.now() >= blockEndsAt) {
    usage.usageDurationInSec = 0
    usage.blockDecisionTime = null
    return { shouldBlock: false, remainingSec: allowanceSec }
  }
  return { shouldBlock: true, remainingSec: 0 }
}
