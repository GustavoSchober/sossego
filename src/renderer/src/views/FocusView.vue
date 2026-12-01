<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { BreakBlockingMode, FocusMode, PomodoroPhase } from '@shared/enums'
import type { AppItem, FocusGoal, FocusSession } from '@shared/types'
import { useAppStore } from '../stores/app'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import AppPicker from '../components/AppPicker.vue'

/**
 * Sessão de foco.
 *
 * Durante a sessão, a lógica do bloqueio se inverte: tudo fica bloqueado,
 * menos o que você listou aqui como permitido.
 */

const store = useAppStore()
const now = ref(Date.now())
const showAppPicker = ref(false)
const starting = ref(false)
const errorText = ref<string | null>(null)
let timer: number | undefined

onMounted(() => { timer = window.setInterval(() => (now.value = Date.now()), 500) })
onUnmounted(() => window.clearInterval(timer))

const session = computed<FocusSession | null>(() => store.focusSession)
const running = computed(() => store.isFocusRunning)

const remainingSec = computed(() => {
  const s = session.value
  if (!s || !running.value) return 0
  if (s.mode === FocusMode.STOPWATCH) return Math.floor((now.value - s.startTime) / 1000)
  return Math.max(0, Math.floor((s.endTime - now.value) / 1000))
})

function formatClock(totalSec: number): string {
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

const PHASE_LABEL: Record<PomodoroPhase, string> = {
  [PomodoroPhase.FOCUS]: 'Foco',
  [PomodoroPhase.SHORT_BREAK]: 'Pausa curta',
  [PomodoroPhase.LONG_BREAK]: 'Pausa longa'
}

const phaseLabel = computed(() => {
  const state = session.value?.pomodoroState
  return state ? PHASE_LABEL[state.phase] : null
})

/** Fração decorrida da fase/sessão, para o anel de progresso. */
const progress = computed(() => {
  const s = session.value
  if (!s || !running.value || s.mode === FocusMode.STOPWATCH) return 0
  const total = s.pomodoroState
    ? s.pomodoroState.phaseEndTime - s.pomodoroState.phaseStartTime
    : s.endTime - s.startTime
  if (total <= 0) return 0
  return Math.min(1, Math.max(0, 1 - remainingSec.value * 1000 / total))
})

const goalsDone = computed(() => session.value?.goals.filter((g) => g.done).length ?? 0)

/* -------------------------------------------------------------- ações */

async function patch(changes: Partial<FocusSession>): Promise<void> {
  await window.sossego.focus.update(changes)
  store.focusSession = await window.sossego.focus.get()
}

async function start(): Promise<void> {
  starting.value = true
  errorText.value = null
  try {
    await window.sossego.focus.start({})
    await store.load()
  } catch (e) {
    errorText.value = e instanceof Error ? e.message : String(e)
  } finally {
    starting.value = false
  }
}

async function stop(force = false): Promise<void> {
  errorText.value = null
  try {
    await window.sossego.focus.stop({ force })
    await store.load()
    store.focusSession = await window.sossego.focus.get()
  } catch (e) {
    errorText.value = e instanceof Error ? e.message : String(e)
  }
}

async function skipPhase(): Promise<void> {
  await window.sossego.focus.skipPhase()
  await store.load()
}

const newGoal = ref('')

async function addGoal(): Promise<void> {
  const text = newGoal.value.trim()
  if (!text || !session.value) return
  const goals: FocusGoal[] = [
    ...session.value.goals,
    { id: crypto.randomUUID(), text, done: false }
  ]
  newGoal.value = ''
  await patch({ goals })
}

async function toggleGoal(goal: FocusGoal): Promise<void> {
  if (!session.value) return
  const goals = session.value.goals.map((g) => (g.id === goal.id ? { ...g, done: !g.done } : g))
  await patch({ goals })
}

async function removeGoal(goal: FocusGoal): Promise<void> {
  if (!session.value) return
  await patch({ goals: session.value.goals.filter((g) => g.id !== goal.id) })
}

async function applyApps(apps: AppItem[]): Promise<void> {
  if (!session.value) return
  await patch({ appsObj: { ...session.value.appsObj, appsList: apps } })
  showAppPicker.value = false
}

const allowedSites = computed({
  get: () => session.value?.websitesObj.LIST.urlRegexPattern ?? '',
  set: (value: string) => {
    if (!session.value) return
    void patch({
      websitesObj: {
        ...session.value.websitesObj,
        LIST: { ...session.value.websitesObj.LIST, urlRegexPattern: value }
      }
    })
  }
})
</script>

<template>
  <div v-if="!session" class="empty">Carregando…</div>

  <div v-else class="stack">
    <!-- relógio -->
    <div class="card timer-card">
      <div class="ring" :style="{ '--p': progress }">
        <div class="inner">
          <div v-if="phaseLabel" class="phase">{{ phaseLabel }}</div>
          <div class="clock mono">
            {{ running ? formatClock(remainingSec) : formatClock(session.minutes * 60) }}
          </div>
          <div class="faint">
            {{ running
              ? (session.subject || 'Sessão em andamento')
              : 'Pronto para começar' }}
          </div>
        </div>
      </div>

      <div class="row" style="gap: 10px; margin-top: 22px">
        <template v-if="!running">
          <button class="primary" :disabled="starting" @click="start">Começar a focar</button>
        </template>
        <template v-else>
          <button
            v-if="session.mode === FocusMode.POMODORO"
            class="ghost"
            @click="skipPhase"
          >
            Pular fase
          </button>
          <button v-if="!session.noStopButton" class="danger" @click="stop(false)">Encerrar</button>
          <span v-else class="badge warn">Sem botão de parar — você se comprometeu até o fim.</span>
        </template>
      </div>

      <p v-if="errorText" class="error">{{ errorText }}</p>
    </div>

    <!-- configuração -->
    <div class="card" :class="{ locked: running }">
      <h2>Como a sessão funciona</h2>
      <p v-if="running" class="faint" style="margin-bottom: 12px">
        Em andamento — pare a sessão para mudar a configuração.
      </p>

      <div class="field">
        <label>Assunto</label>
        <input
          :value="session.subject"
          type="text"
          placeholder="No que você vai trabalhar?"
          :disabled="running"
          @change="patch({ subject: ($event.target as HTMLInputElement).value })"
        />
      </div>

      <div class="field">
        <label>Modo</label>
        <div class="modes">
          <button
            v-for="mode in [
              { value: FocusMode.SIMPLE, label: 'Simples', hint: 'Um bloco de tempo' },
              { value: FocusMode.POMODORO, label: 'Pomodoro', hint: 'Foco e pausas alternados' },
              { value: FocusMode.STOPWATCH, label: 'Cronômetro', hint: 'Sem prazo, conta para cima' }
            ]"
            :key="mode.value"
            class="mode"
            :class="{ on: session.mode === mode.value }"
            :disabled="running"
            @click="patch({ mode: mode.value })"
          >
            <strong>{{ mode.label }}</strong>
            <span class="faint">{{ mode.hint }}</span>
          </button>
        </div>
      </div>

      <div v-if="session.mode === FocusMode.SIMPLE" class="field">
        <label>Duração (minutos)</label>
        <input
          :value="session.minutes"
          type="number"
          min="1"
          max="600"
          :disabled="running"
          @change="patch({ minutes: Number(($event.target as HTMLInputElement).value) })"
        />
      </div>

      <template v-if="session.mode === FocusMode.POMODORO">
        <div class="grid">
          <div class="field">
            <label>Foco (min)</label>
            <input
              :value="session.pomodoro.focusMinutes" type="number" min="1" :disabled="running"
              @change="patch({ pomodoro: { ...session.pomodoro, focusMinutes: Number(($event.target as HTMLInputElement).value) } })"
            />
          </div>
          <div class="field">
            <label>Pausa curta (min)</label>
            <input
              :value="session.pomodoro.shortBreakMinutes" type="number" min="1" :disabled="running"
              @change="patch({ pomodoro: { ...session.pomodoro, shortBreakMinutes: Number(($event.target as HTMLInputElement).value) } })"
            />
          </div>
          <div class="field">
            <label>Pausa longa (min)</label>
            <input
              :value="session.pomodoro.longBreakMinutes" type="number" min="1" :disabled="running"
              @change="patch({ pomodoro: { ...session.pomodoro, longBreakMinutes: Number(($event.target as HTMLInputElement).value) } })"
            />
          </div>
          <div class="field">
            <label>Pausa longa a cada</label>
            <input
              :value="session.pomodoro.longBreakInterval" type="number" min="2" :disabled="running"
              @change="patch({ pomodoro: { ...session.pomodoro, longBreakInterval: Number(($event.target as HTMLInputElement).value) } })"
            />
          </div>
        </div>
        <div class="field">
          <ToggleSwitch
            :model-value="session.pomodoro.breakBlockingMode === BreakBlockingMode.FREE"
            :disabled="running"
            label="Liberar os bloqueios durante as pausas"
            @update:model-value="patch({ pomodoro: { ...session.pomodoro, breakBlockingMode: $event ? BreakBlockingMode.FREE : BreakBlockingMode.BLOCKED } })"
          />
        </div>
      </template>

      <div class="field">
        <ToggleSwitch
          :model-value="session.noStopButton"
          :disabled="running"
          label="Sem botão de parar"
          @update:model-value="patch({ noStopButton: $event })"
        />
        <p class="faint">Uma vez iniciada, a sessão vai até o fim.</p>
      </div>
    </div>

    <!-- permitidos -->
    <div class="card">
      <h2>O que continua liberado</h2>
      <p class="faint" style="margin-bottom: 14px">
        Durante a sessão tudo é bloqueado, menos o que estiver aqui.
      </p>

      <div class="field">
        <div class="row between">
          <label style="margin: 0">{{ session.appsObj.appsList.length }} aplicativo(s) liberado(s)</label>
          <button class="ghost" :disabled="running && !session.allowAddingDuringSession" @click="showAppPicker = true">
            Escolher…
          </button>
        </div>
        <div v-if="session.appsObj.appsList.length > 0" class="chips">
          <span v-for="app in session.appsObj.appsList" :key="app.applicationUniqId" class="badge">
            {{ app.name }}
          </span>
        </div>
      </div>

      <div class="field">
        <label>Sites liberados (um por linha)</label>
        <textarea
          v-model="allowedSites"
          :disabled="running && !session.allowAddingDuringSession"
          placeholder="github.com&#10;docs.google.com"
        />
      </div>

      <ToggleSwitch
        :model-value="session.allowAddingDuringSession"
        :disabled="running"
        label="Permitir adicionar exceções durante a sessão"
        @update:model-value="patch({ allowAddingDuringSession: $event })"
      />
    </div>

    <!-- metas -->
    <div class="card">
      <div class="row between">
        <h2>Metas da sessão</h2>
        <span class="faint">{{ goalsDone }} de {{ session.goals.length }}</span>
      </div>

      <div class="goals">
        <div v-for="goal in session.goals" :key="goal.id" class="goal row">
          <button class="check" :class="{ on: goal.done }" @click="toggleGoal(goal)">
            {{ goal.done ? '✓' : '' }}
          </button>
          <span class="grow" :class="{ done: goal.done }">{{ goal.text }}</span>
          <button class="ghost" @click="removeGoal(goal)">✕</button>
        </div>
      </div>

      <div class="row" style="margin-top: 10px">
        <input
          v-model="newGoal"
          class="grow"
          type="text"
          placeholder="O que você quer terminar nesta sessão?"
          @keyup.enter="addGoal"
        />
        <button @click="addGoal">Adicionar</button>
      </div>
    </div>

    <AppPicker
      v-if="showAppPicker"
      :selected="session.appsObj.appsList"
      @save="applyApps"
      @close="showAppPicker = false"
    />
  </div>
</template>

<style scoped>
.timer-card { display: flex; flex-direction: column; align-items: center; padding: 32px 18px 26px; }

.ring {
  --p: 0;
  width: 212px;
  height: 212px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: conic-gradient(
    var(--accent) calc(var(--p) * 360deg),
    var(--bg-input) calc(var(--p) * 360deg)
  );
  transition: background 0.4s linear;
}

.inner {
  width: 186px;
  height: 186px;
  border-radius: 50%;
  background: var(--bg-elevated);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  text-align: center;
  padding: 0 18px;
}

.phase { font-size: 12px; color: var(--accent); text-transform: uppercase; letter-spacing: 0.6px; }
.clock { font-size: 38px; font-weight: 300; letter-spacing: -1px; }

.modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }

.mode {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  text-align: left;
  padding: 11px 13px;
}
.mode.on { border-color: var(--accent); background: var(--accent-soft); }
.mode strong { font-size: 13px; font-weight: 500; }

.grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0 14px; }

.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }

.goals { margin-top: 12px; }
.goal { padding: 5px 0; }
.goal .done { color: var(--text-faint); text-decoration: line-through; }

.check {
  width: 20px;
  height: 20px;
  padding: 0;
  border-radius: var(--radius-sm);
  font-size: 11px;
  flex-shrink: 0;
}
.check.on { background: var(--accent-strong); border-color: var(--accent-strong); color: #fff; }

.locked { opacity: 0.7; }
.error { color: var(--danger); font-size: 13px; margin-top: 12px; }
</style>
