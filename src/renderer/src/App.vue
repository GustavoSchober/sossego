<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAppStore } from './stores/app'
import AppSidebar from './components/AppSidebar.vue'
import StatusBar from './components/StatusBar.vue'

const store = useAppStore()
const route = useRoute()
let unsubscribe: (() => void) | null = null

onMounted(async () => {
  await store.load()
  unsubscribe = store.subscribe()
  applyTheme()
})

onUnmounted(() => unsubscribe?.())

/** Tema segue a preferência; "system" deixa o CSS decidir pelo color-scheme. */
function applyTheme(): void {
  const theme = store.settings?.preferences.theme ?? 'system'
  const root = document.documentElement
  if (theme === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', theme)
}

watch(() => store.settings?.preferences.theme, applyTheme)

const title = ref('')
watch(() => route.meta.title, (value) => { title.value = (value as string) ?? '' }, { immediate: true })
</script>

<template>
  <div class="shell">
    <AppSidebar />
    <main class="main">
      <header class="topbar">
        <h1>{{ title }}</h1>
        <StatusBar />
      </header>

      <div v-if="store.loading" class="empty">Carregando…</div>
      <div v-else-if="store.error" class="empty">
        <p>Não consegui carregar o estado do app.</p>
        <p class="faint mono">{{ store.error }}</p>
        <button class="primary" style="margin-top: 16px" @click="store.load()">Tentar de novo</button>
      </div>
      <RouterView v-else class="content" />
    </main>
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-columns: 216px 1fr;
  height: 100%;
}

.main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 26px;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.content {
  flex: 1;
  overflow-y: auto;
  padding: 24px 26px 48px;
}
</style>
