import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { IPC } from '@shared/ipc'
import { ItemRuntimeStatus } from '@shared/enums'
import type {
  AppItem, ClientSettings, EngineSnapshot, FocusSession, FrictionItem, ItemRuntime, ToggleResult
} from '@shared/types'

interface PlatformInfo {
  name: string
  capabilities: {
    windowEnumeration: boolean
    windowTitles: boolean
    canMinimize: boolean
    canClose: boolean
    strategy: string
    advice?: string
  }
}

/**
 * Estado da interface.
 *
 * O processo principal é a fonte da verdade — aqui guardamos um espelho que é
 * atualizado pelo snapshot do motor (a cada 2s) e por recargas pontuais depois
 * de cada alteração.
 */
export const useAppStore = defineStore('app', () => {
  const frictions = ref<FrictionItem[]>([])
  const settings = ref<ClientSettings | null>(null)
  const focusSession = ref<FocusSession | null>(null)
  const snapshot = ref<EngineSnapshot | null>(null)
  const platform = ref<PlatformInfo | null>(null)
  const installedApps = ref<AppItem[]>([])
  const appVersion = ref('')
  const loading = ref(true)
  const error = ref<string | null>(null)

  const extensionConnected = computed(() => snapshot.value?.extensionConnected ?? false)
  const focusPoints = computed(() => snapshot.value?.focusPoints ?? { remainingFocusPoints: 0, totalPointsEverEarned: 0 })
  const isFocusRunning = computed(() => !!snapshot.value?.focusSession)
  const activeCount = computed(
    () => runtimeList.value.filter((r) => r.status !== ItemRuntimeStatus.OFF).length
  )
  const runtimeList = computed<ItemRuntime[]>(() => snapshot.value?.items ?? [])

  const runtimeById = computed(() => {
    const map = new Map<string, ItemRuntime>()
    for (const r of runtimeList.value) map.set(r.id, r)
    return map
  })

  function getRuntime(id: string): ItemRuntime | undefined {
    return runtimeById.value.get(id)
  }

  async function load(): Promise<void> {
    loading.value = true
    error.value = null
    try {
      const state = await window.sossego.getState()
      frictions.value = state.frictions
      settings.value = state.settings
      focusSession.value = state.focusSession
      snapshot.value = state.snapshot
      platform.value = state.platform
      appVersion.value = state.appVersion
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    } finally {
      loading.value = false
    }
  }

  async function loadInstalledApps(force = false): Promise<AppItem[]> {
    if (installedApps.value.length > 0 && !force) return installedApps.value
    installedApps.value = force
      ? await window.sossego.apps.refresh()
      : await window.sossego.apps.listInstalled()
    return installedApps.value
  }

  /** Liga a escuta dos eventos do processo principal. Chamar uma vez. */
  function subscribe(): () => void {
    const offSnapshot = window.sossego.on(IPC.ENGINE_SNAPSHOT, (payload) => {
      snapshot.value = payload as EngineSnapshot
      const session = (payload as EngineSnapshot).focusSession
      if (session) focusSession.value = session
    })
    const offState = window.sossego.on(IPC.STATE_CHANGED, () => void load())
    return () => {
      offSnapshot()
      offState()
    }
  }

  /* --------------------------------------------------------- mutações */

  async function saveFriction(item: Partial<FrictionItem>): Promise<FrictionItem> {
    const saved = await window.sossego.frictions.save(item)
    await load()
    return saved
  }

  async function deleteFriction(id: string): Promise<void> {
    await window.sossego.frictions.remove(id)
    await load()
  }

  async function toggleFriction(id: string, isActive: boolean, unlock?: unknown): Promise<ToggleResult> {
    const result = (await window.sossego.frictions.toggle(id, isActive, unlock)) as ToggleResult
    await load()
    return result
  }

  async function updateSettings(patch: Partial<ClientSettings>): Promise<void> {
    settings.value = await window.sossego.settings.update(patch)
  }

  return {
    frictions, settings, focusSession, snapshot, platform, installedApps, appVersion, loading, error,
    extensionConnected, focusPoints, isFocusRunning, activeCount, runtimeList, runtimeById,
    getRuntime, load, loadInstalledApps, subscribe, saveFriction, deleteFriction, toggleFriction, updateSettings
  }
})
