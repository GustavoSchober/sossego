<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { AppItem } from '@shared/types'
import { useAppStore } from '../stores/app'
import ModalDialog from './ModalDialog.vue'

const props = defineProps<{ selected: AppItem[] }>()
const emit = defineEmits<{ save: [apps: AppItem[]]; close: [] }>()

const store = useAppStore()
const query = ref('')
const refreshing = ref(false)
const chosen = ref(new Map<string, AppItem>(props.selected.map((a) => [a.applicationUniqId, a])))

onMounted(() => void store.loadInstalledApps())

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  const apps = store.installedApps
  if (!q) return apps
  return apps.filter(
    (a) => a.name.toLowerCase().includes(q) || a.applicationUniqId.toLowerCase().includes(q)
  )
})

function toggle(app: AppItem): void {
  const next = new Map(chosen.value)
  if (next.has(app.applicationUniqId)) next.delete(app.applicationUniqId)
  else next.set(app.applicationUniqId, app)
  chosen.value = next
}

async function refresh(): Promise<void> {
  refreshing.value = true
  try {
    await store.loadInstalledApps(true)
  } finally {
    refreshing.value = false
  }
}
</script>

<template>
  <ModalDialog title="Escolher aplicativos" wide @close="emit('close')">
    <div class="row" style="margin-bottom: 14px">
      <input v-model="query" class="grow" type="text" placeholder="Buscar aplicativo…" autofocus />
      <button class="ghost" :disabled="refreshing" @click="refresh">
        {{ refreshing ? 'Lendo…' : 'Reler' }}
      </button>
    </div>

    <p class="faint" style="margin-bottom: 10px">
      {{ chosen.size }} selecionado(s) de {{ store.installedApps.length }} aplicativo(s) instalado(s)
    </p>

    <div class="list">
      <button
        v-for="app in filtered"
        :key="app.applicationUniqId"
        class="item"
        :class="{ on: chosen.has(app.applicationUniqId) }"
        @click="toggle(app)"
      >
        <span class="check">{{ chosen.has(app.applicationUniqId) ? '✓' : '' }}</span>
        <span class="grow truncate">
          <span class="name">{{ app.name }}</span>
          <span class="faint mono"> {{ app.applicationUniqId }}</span>
        </span>
      </button>
      <p v-if="filtered.length === 0" class="empty">Nenhum aplicativo encontrado.</p>
    </div>

    <template #footer>
      <button class="ghost" @click="emit('close')">Cancelar</button>
      <button class="primary" @click="emit('save', [...chosen.values()])">
        Usar {{ chosen.size }} aplicativo(s)
      </button>
    </template>
  </ModalDialog>
</template>

<style scoped>
.list {
  max-height: 46vh;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}

.item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  text-align: left;
  border: none;
  border-bottom: 1px solid var(--border);
  border-radius: 0;
  background: transparent;
  padding: 9px 12px;
}
.item:last-child { border-bottom: none; }
.item:hover { background: var(--bg-input); }
.item.on { background: var(--accent-soft); }

.check { width: 16px; color: var(--accent); font-weight: 600; flex-shrink: 0; }
.name { font-size: 13.5px; }
</style>
