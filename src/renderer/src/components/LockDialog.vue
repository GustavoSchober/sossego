<script setup lang="ts">
import { ref, watch } from 'vue'
import { LockType } from '@shared/enums'
import type { LockChallenge } from '@shared/types'
import ModalDialog from './ModalDialog.vue'

/**
 * Caixa de desbloqueio.
 *
 * Cada tipo de trava cobra o seu preço aqui: copiar um texto, esperar o
 * relógio, digitar uma confirmação. A caixa nunca "deixa passar" sozinha —
 * quem decide é o processo principal.
 */

const props = defineProps<{ challenge: LockChallenge; busy?: boolean; errorText?: string }>()
const emit = defineEmits<{ submit: [answer: { answer: string; expected?: string }]; close: [] }>()

const answer = ref('')
const remaining = ref(0)
let timer: number | undefined

watch(
  () => props.challenge,
  (challenge) => {
    answer.value = ''
    window.clearInterval(timer)
    if (challenge.opensAt) {
      const tick = (): void => {
        remaining.value = Math.max(0, Math.ceil((challenge.opensAt! - Date.now()) / 1000))
      }
      tick()
      timer = window.setInterval(tick, 1000)
    }
  },
  { immediate: true }
)

function formatRemaining(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return h > 0
    ? `${h}h ${String(m).padStart(2, '0')}m`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function submit(): void {
  emit('submit', { answer: answer.value, expected: props.challenge.randomText })
}

const CONFIRM_PHRASE = 'eu assumo'
</script>

<template>
  <ModalDialog title="Item travado" @close="emit('close')">
    <p class="muted">{{ challenge.message }}</p>

    <template v-if="challenge.type === LockType.PASSWORD">
      <div v-if="challenge.randomText" class="field">
        <label>Copie este texto</label>
        <div class="random mono">{{ challenge.randomText }}</div>
      </div>
      <div class="field">
        <label>{{ challenge.randomText ? 'Digite o texto acima' : 'Senha' }}</label>
        <input
          v-model="answer"
          :type="challenge.randomText ? 'text' : 'password'"
          autofocus
          @keyup.enter="submit"
        />
      </div>
    </template>

    <template v-else-if="challenge.type === LockType.COOLDOWN">
      <div class="countdown mono">{{ formatRemaining(remaining) }}</div>
      <p class="faint" style="text-align: center">
        {{ remaining > 0 ? 'A espera está correndo. Volte quando ela terminar.' : 'A espera acabou — pode desligar.' }}
      </p>
    </template>

    <template v-else-if="challenge.type === LockType.ROAST || challenge.type === LockType.MONEY">
      <div class="field">
        <label>Para confirmar, digite <strong>{{ CONFIRM_PHRASE }}</strong></label>
        <input v-model="answer" type="text" autofocus @keyup.enter="submit" />
      </div>
    </template>

    <template v-else-if="challenge.type === LockType.FRIEND">
      <div class="field">
        <label>Código de quem guarda a chave</label>
        <input v-model="answer" type="text" autofocus @keyup.enter="submit" />
      </div>
    </template>

    <p v-if="errorText" class="error">{{ errorText }}</p>

    <template #footer>
      <button class="ghost" @click="emit('close')">Cancelar</button>
      <button
        class="primary"
        :disabled="busy || (challenge.type === LockType.COOLDOWN && remaining > 0)"
        @click="submit"
      >
        Destravar
      </button>
    </template>
  </ModalDialog>
</template>

<style scoped>
.random {
  background: var(--bg-input);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm);
  padding: 12px;
  font-size: 13px;
  letter-spacing: 0.3px;
  user-select: all;
}

.countdown {
  font-size: 34px;
  text-align: center;
  padding: 20px 0 8px;
  color: var(--accent);
}

.error { color: var(--danger); font-size: 13px; margin-top: 12px; }
</style>
