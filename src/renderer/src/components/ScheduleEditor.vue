<script setup lang="ts">
import { computed } from 'vue'
import { Day } from '@shared/enums'
import type { TimeWindow } from '@shared/types'

/**
 * Editor de agendamento: dias da semana + faixas de horário.
 * Sem faixa nenhuma, o item vale o dia inteiro nos dias marcados.
 */

const props = defineProps<{
  schedule: Record<number, boolean>
  timeWindows: TimeWindow[]
}>()
const emit = defineEmits<{
  'update:schedule': [value: Record<number, boolean>]
  'update:timeWindows': [value: TimeWindow[]]
}>()

const DAY_LABELS: { day: Day; short: string }[] = [
  { day: Day.SUNDAY, short: 'D' },
  { day: Day.MONDAY, short: 'S' },
  { day: Day.TUESDAY, short: 'T' },
  { day: Day.WEDNESDAY, short: 'Q' },
  { day: Day.THURSDAY, short: 'Q' },
  { day: Day.FRIDAY, short: 'S' },
  { day: Day.SATURDAY, short: 'S' }
]

function toggleDay(day: Day): void {
  emit('update:schedule', { ...props.schedule, [day]: !props.schedule[day] })
}

function toTime(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}

function fromTime(value: string): number {
  const [h, m] = value.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

function addWindow(): void {
  emit('update:timeWindows', [...props.timeWindows, { startMinute: 9 * 60, endMinute: 18 * 60 }])
}

function removeWindow(index: number): void {
  emit('update:timeWindows', props.timeWindows.filter((_, i) => i !== index))
}

function updateWindow(index: number, field: 'startMinute' | 'endMinute', value: string): void {
  const next = props.timeWindows.map((w, i) => (i === index ? { ...w, [field]: fromTime(value) } : w))
  emit('update:timeWindows', next)
}

const allDays = computed(() => DAY_LABELS.every((d) => props.schedule[d.day]))
</script>

<template>
  <div>
    <label>Dias da semana</label>
    <div class="days">
      <button
        v-for="(item, index) in DAY_LABELS"
        :key="index"
        class="day"
        :class="{ on: schedule[item.day] }"
        :title="['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'][item.day]"
        @click="toggleDay(item.day)"
      >
        {{ item.short }}
      </button>
    </div>
    <p class="faint">{{ allDays ? 'Todos os dias.' : 'Só nos dias marcados.' }}</p>

    <div class="field">
      <label>Faixas de horário</label>
      <p v-if="timeWindows.length === 0" class="faint">
        Nenhuma faixa: vale o dia inteiro nos dias marcados.
      </p>
      <div v-for="(win, index) in timeWindows" :key="index" class="window row">
        <input
          type="time"
          :value="toTime(win.startMinute)"
          @change="updateWindow(index, 'startMinute', ($event.target as HTMLInputElement).value)"
        />
        <span class="faint">até</span>
        <input
          type="time"
          :value="toTime(win.endMinute)"
          @change="updateWindow(index, 'endMinute', ($event.target as HTMLInputElement).value)"
        />
        <span v-if="win.endMinute < win.startMinute" class="badge warn" title="Atravessa a meia-noite">
          +1 dia
        </span>
        <button class="ghost" @click="removeWindow(index)">✕</button>
      </div>
      <button class="ghost" style="margin-top: 8px" @click="addWindow">+ Adicionar faixa</button>
    </div>
  </div>
</template>

<style scoped>
.days { display: flex; gap: 6px; margin-bottom: 6px; }

.day {
  width: 34px;
  height: 34px;
  padding: 0;
  border-radius: 50%;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
}
.day.on { background: var(--accent-strong); border-color: var(--accent-strong); color: #fff; }

.window { margin-bottom: 8px; }
.window input[type='time'] { width: 120px; }
</style>
