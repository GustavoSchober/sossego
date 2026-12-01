<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { FrictionType, ItemRuntimeStatus, ItemType } from '@shared/enums'
import type { FrictionItem, LockChallenge } from '@shared/types'
import { useAppStore } from '../stores/app'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import LockDialog from '../components/LockDialog.vue'

const store = useAppStore()
const router = useRouter()

const pendingLock = ref<{ id: string; challenge: LockChallenge } | null>(null)
const lockError = ref<string | null>(null)
const busy = ref(false)

const items = computed(() => store.frictions.filter((f) => f.itemType === ItemType.BLOCKER))

const STATUS_LABEL: Record<ItemRuntimeStatus, { text: string; cls: string }> = {
  [ItemRuntimeStatus.OFF]: { text: 'Desligado', cls: '' },
  [ItemRuntimeStatus.ACTIVE]: { text: 'Bloqueando', cls: 'ok' },
  [ItemRuntimeStatus.ACTIVE_WITH_ALLOWANCE]: { text: 'Na cota', cls: 'accent' },
  [ItemRuntimeStatus.WAITING_FOR_SCHEDULE]: { text: 'Fora do horário', cls: 'warn' },
  [ItemRuntimeStatus.PAUSED]: { text: 'Pausado', cls: 'warn' }
}

function statusOf(item: FrictionItem): { text: string; cls: string } {
  const runtime = store.getRuntime(item.id)
  return STATUS_LABEL[runtime?.status ?? ItemRuntimeStatus.OFF]
}

/** Resumo em uma linha do que o item cobre. */
function describe(item: FrictionItem): string {
  const parts: string[] = []
  const apps = item.appsObj
  if (apps.isWildcard) parts.push('todos os apps')
  else if (apps.appsList.length > 0) parts.push(`${apps.appsList.length} app(s)`)

  const sites = item.websitesObj
  if (sites.isWildcard) parts.push('toda a internet')
  else {
    const listed = sites.LIST.urlRegexPattern.split('\n').filter((l) => l.trim()).length
    if (listed > 0) parts.push(`${listed} site(s)`)
    const curated = Object.values(sites.CURATED_LISTS).filter((c) => c.enabled).length
    if (curated > 0) parts.push(`${curated} lista(s) pronta(s)`)
    const keywords = sites.KEYWORDS.urlRegexPattern.split('\n').filter((l) => l.trim()).length
    if (keywords > 0) parts.push(`${keywords} palavra(s)-chave`)
  }
  return parts.length > 0 ? parts.join(' · ') : 'nada selecionado ainda'
}

function allowanceText(item: FrictionItem): string | null {
  if (item.frictionType !== FrictionType.ALLOWANCE) return null
  const runtime = store.getRuntime(item.id)
  const remaining = Math.ceil((runtime?.allowanceRemainingSec ?? 0) / 60)
  return `${remaining} de ${item.allowanceData.allowanceInMin} min restantes hoje`
}

async function toggle(item: FrictionItem, value: boolean): Promise<void> {
  busy.value = true
  lockError.value = null
  try {
    const result = await store.toggleFriction(item.id, value)
    if (!result.ok && result.challenge) {
      pendingLock.value = { id: item.id, challenge: result.challenge }
    }
  } catch (e) {
    lockError.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}

async function submitUnlock(attempt: { answer: string; expected?: string }): Promise<void> {
  if (!pendingLock.value) return
  busy.value = true
  lockError.value = null
  try {
    const result = await store.toggleFriction(pendingLock.value.id, false, attempt)
    if (result.ok) pendingLock.value = null
    else {
      lockError.value = 'Não foi dessa vez.'
      pendingLock.value = { id: pendingLock.value.id, challenge: result.challenge! }
    }
  } catch (e) {
    lockError.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}

async function create(): Promise<void> {
  const created = await store.saveFriction({ subject: 'Novo bloqueio' })
  void router.push(`/blocks/${created.id}`)
}
</script>

<template>
  <div class="stack">
    <div class="row between">
      <p class="muted">
        Cada bloqueio é uma regra: o que ele cobre, quando vale e o que custa para desligar.
      </p>
      <button class="primary" @click="create">+ Novo bloqueio</button>
    </div>

    <div v-if="items.length === 0" class="empty card">
      <p>Nenhum bloqueio ainda.</p>
      <p class="faint" style="margin-top: 6px">
        Comece por um só — o aplicativo ou o site que mais te tira do sério.
      </p>
      <button class="primary" style="margin-top: 16px" @click="create">Criar o primeiro</button>
    </div>

    <div v-for="item in items" :key="item.id" class="card item">
      <div class="grow" @click="router.push(`/blocks/${item.id}`)">
        <div class="row" style="gap: 8px">
          <h2 class="truncate">{{ item.subject || 'Sem nome' }}</h2>
          <span class="badge" :class="statusOf(item).cls">{{ statusOf(item).text }}</span>
          <span v-if="item.isActiveLockData.isLocked" class="badge warn" title="Travado">🔒</span>
        </div>
        <p class="faint">{{ describe(item) }}</p>
        <p v-if="allowanceText(item)" class="faint">{{ allowanceText(item) }}</p>
      </div>
      <ToggleSwitch
        :model-value="item.isActive"
        :disabled="busy"
        @update:model-value="toggle(item, $event)"
      />
    </div>

    <LockDialog
      v-if="pendingLock"
      :challenge="pendingLock.challenge"
      :busy="busy"
      :error-text="lockError ?? undefined"
      @submit="submitUnlock"
      @close="pendingLock = null"
    />
  </div>
</template>

<style scoped>
.item { display: flex; align-items: center; gap: 18px; }
.item .grow { cursor: pointer; min-width: 0; }
</style>
