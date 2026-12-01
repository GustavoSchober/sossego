import { createHash, randomInt } from 'node:crypto'
import { LockType } from '@shared/enums'
import type { FrictionItem, LockData } from '@shared/types'
import { data, write } from '../storage/db'
import { isScheduledNow } from './schedule'

/**
 * Travas.
 *
 * A ideia é a do original: desligar um bloqueio deve custar mais caro que
 * manter. Cada tipo cobra esse custo de um jeito diferente. Nada disso é
 * criptografia — é atrito deliberado contra o seu impulso de dois segundos.
 */

export interface LockChallenge {
  type: LockType
  /** Texto a ser copiado (PASSWORD com texto aleatório), se houver. */
  randomText?: string
  /** Quando a trava cai sozinha (COOLDOWN / SCHEDULE). */
  opensAt?: number
  message: string
}

const RANDOM_TEXT_WORDS = [
  'sereno', 'atencao', 'constancia', 'proposito', 'silencio', 'clareza', 'respiro',
  'intencao', 'paciencia', 'foco', 'presente', 'escolha', 'limite', 'devagar'
]

export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex')
}

export function generateRandomText(wordCount = 6): string {
  return Array.from({ length: wordCount }, () => RANDOM_TEXT_WORDS[randomInt(RANDOM_TEXT_WORDS.length)]).join(' ')
}

/** A trava ainda segura? COOLDOWN e SCHEDULE caem sozinhas na hora certa. */
export function isLockHolding(lock: LockData, item?: FrictionItem): boolean {
  if (!lock.isLocked) return false
  switch (lock.type) {
    case LockType.COOLDOWN:
      return lock.lockOpenUnixTime === 0 || Date.now() < lock.lockOpenUnixTime
    case LockType.SCHEDULE:
      // Só dá para mexer fora da janela agendada.
      return item ? isScheduledNow(item) : true
    default:
      return true
  }
}

/** O que a UI precisa mostrar para o usuário tentar destravar. */
export function buildChallenge(lock: LockData, item?: FrictionItem): LockChallenge {
  switch (lock.type) {
    case LockType.PASSWORD:
      return lock.passwordHash
        ? { type: lock.type, message: 'Digite a senha que você definiu.' }
        : { type: lock.type, randomText: generateRandomText(), message: 'Copie o texto exatamente como está.' }
    case LockType.COOLDOWN:
      return {
        type: lock.type,
        opensAt: lock.lockOpenUnixTime,
        message: `Espera obrigatória de ${lock.lockLength} min antes de desligar.`
      }
    case LockType.SCHEDULE:
      return { type: lock.type, message: 'Só dá para mexer fora do horário agendado.' }
    case LockType.ROAST:
      return {
        type: lock.type,
        message: lock.roastText || 'Você escreveu isto para o seu eu do futuro. Leia de novo antes de desligar.'
      }
    case LockType.FRIEND:
      return { type: lock.type, message: 'A chave está com outra pessoa. Peça o código a ela.' }
    case LockType.MONEY:
      return { type: lock.type, message: 'Desligar agora quebra o seu compromisso. Confirme por escrito.' }
    default:
      return { type: lock.type, message: 'Item travado.' }
  }
}

export interface UnlockAttempt {
  /** Senha, texto copiado, código do amigo ou a confirmação por escrito. */
  answer?: string
  /** Texto aleatório mostrado na tela, para conferência. */
  expected?: string
}

export function verifyUnlock(lock: LockData, attempt: UnlockAttempt, item?: FrictionItem): boolean {
  if (!isLockHolding(lock, item)) return true

  switch (lock.type) {
    case LockType.PASSWORD: {
      const answer = (attempt.answer || '').trim()
      if (lock.passwordHash) return hashSecret(answer) === lock.passwordHash
      const expected = (attempt.expected || '').trim()
      return !!expected && answer === expected
    }
    case LockType.COOLDOWN:
      return lock.lockOpenUnixTime !== 0 && Date.now() >= lock.lockOpenUnixTime
    case LockType.SCHEDULE:
      return !(item ? isScheduledNow(item) : true)
    case LockType.ROAST:
    case LockType.MONEY:
      // Confirmação explícita: tem que digitar a frase, não só clicar.
      return (attempt.answer || '').trim().toLowerCase() === 'eu assumo'
    case LockType.FRIEND:
      return !!lock.passwordHash && hashSecret((attempt.answer || '').trim()) === lock.passwordHash
    default:
      return false
  }
}

/** Inicia a espera do COOLDOWN (o relógio só começa quando você pede). */
export async function requestCooldown(itemId: string): Promise<number> {
  const item = data().frictions.find((f) => f.id === itemId)
  if (!item) throw new Error('item não encontrado')
  const lock = item.isActiveLockData
  if (lock.type !== LockType.COOLDOWN) throw new Error('este item não usa espera')
  if (lock.lockOpenUnixTime === 0) {
    lock.lockOpenUnixTime = Date.now() + Math.max(1, lock.lockLength) * 60 * 1000
    await write()
  }
  return lock.lockOpenUnixTime
}

/** Trava global: segura todas as configurações de uma vez. */
export function getEmergencyLock(): LockData {
  return data().settings.emergencyLock
}

export function isSettingsLocked(): boolean {
  return isLockHolding(getEmergencyLock())
}
