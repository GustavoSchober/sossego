<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { FocusMode } from '@shared/enums'
import type { FocusSessionRecord } from '@shared/types'
import { useAppStore } from '../stores/app'

/**
 * Estatísticas de foco: o que você fez, não o que você pretendia fazer.
 * Tudo vem do histórico local — nada é enviado para lugar nenhum.
 */

const store = useAppStore()
const history = ref<FocusSessionRecord[]>([])
const stats = ref<{
  today: number
  last7Days: number
  last30Days: number
  totalSessions: number
  totalMinutes: number
  points: { remainingFocusPoints: number; totalPointsEverEarned: number }
} | null>(null)

onMounted(async () => {
  history.value = await window.sossego.focus.history(60)
  stats.value = await window.sossego.focus.stats()
})

function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m === 0 ? `${h}h` : `${h}h ${m}min`
}

const MODE_LABEL: Record<FocusMode, string> = {
  [FocusMode.SIMPLE]: 'Simples',
  [FocusMode.POMODORO]: 'Pomodoro',
  [FocusMode.STOPWATCH]: 'Cronômetro'
}

/** Últimos 14 dias, em minutos — um gráfico de barras sem biblioteca. */
const dailySeries = computed(() => {
  const days = 14
  const dayMs = 24 * 60 * 60 * 1000
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)

  const buckets = Array.from({ length: days }, (_, i) => {
    const start = todayStart.getTime() - (days - 1 - i) * dayMs
    return { start, minutes: 0, label: new Date(start).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) }
  })

  for (const record of history.value) {
    const index = buckets.findIndex((b) => record.endedAt >= b.start && record.endedAt < b.start + dayMs)
    if (index >= 0) buckets[index].minutes += record.actualMinutes
  }
  return buckets
})

const maxMinutes = computed(() => Math.max(60, ...dailySeries.value.map((d) => d.minutes)))

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
  })
}
</script>

<template>
  <div class="stack">
    <div class="cards">
      <div class="card stat">
        <span class="faint">Hoje</span>
        <strong>{{ formatMinutes(stats?.today ?? 0) }}</strong>
      </div>
      <div class="card stat">
        <span class="faint">Últimos 7 dias</span>
        <strong>{{ formatMinutes(stats?.last7Days ?? 0) }}</strong>
      </div>
      <div class="card stat">
        <span class="faint">Últimos 30 dias</span>
        <strong>{{ formatMinutes(stats?.last30Days ?? 0) }}</strong>
      </div>
      <div class="card stat">
        <span class="faint">Pontos de foco</span>
        <strong>{{ store.focusPoints.remainingFocusPoints }}</strong>
      </div>
    </div>

    <div class="card">
      <h2>Últimas duas semanas</h2>
      <div class="chart">
        <div v-for="day in dailySeries" :key="day.start" class="bar-wrap" :title="`${day.label}: ${formatMinutes(day.minutes)}`">
          <div class="bar" :style="{ height: `${(day.minutes / maxMinutes) * 100}%` }" />
          <span class="bar-label">{{ day.label.slice(0, 2) }}</span>
        </div>
      </div>
    </div>

    <div class="card">
      <h2>Histórico de sessões</h2>
      <p v-if="history.length === 0" class="empty">
        Nenhuma sessão de foco registrada ainda.
      </p>
      <table v-else>
        <thead>
          <tr>
            <th>Quando</th>
            <th>Assunto</th>
            <th>Modo</th>
            <th class="num">Tempo</th>
            <th class="num">Metas</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="record in history" :key="record.id">
            <td class="faint">{{ formatDate(record.endedAt) }}</td>
            <td class="truncate">{{ record.subject || '—' }}</td>
            <td class="faint">{{ MODE_LABEL[record.mode] }}</td>
            <td class="num">{{ formatMinutes(record.actualMinutes) }}</td>
            <td class="num faint">{{ record.goalsDone }}/{{ record.goalsTotal }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }

.stat { display: flex; flex-direction: column; gap: 3px; padding: 15px 17px; }
.stat strong { font-size: 24px; font-weight: 500; }

.chart {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 150px;
  margin-top: 16px;
}

.bar-wrap {
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  gap: 6px;
}

.bar {
  width: 100%;
  min-height: 2px;
  background: var(--accent);
  border-radius: 3px 3px 0 0;
  opacity: 0.85;
  transition: height 0.3s;
}

.bar-label { font-size: 10px; color: var(--text-faint); }

table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
th { text-align: left; font-weight: 500; color: var(--text-muted); font-size: 12px; padding-bottom: 8px; }
td { padding: 7px 0; border-top: 1px solid var(--border); }
.num { text-align: right; }
</style>
