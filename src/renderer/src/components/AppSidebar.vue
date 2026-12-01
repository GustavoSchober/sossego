<script setup lang="ts">
import { computed } from 'vue'
import { useAppStore } from '../stores/app'

const store = useAppStore()

const links = [
  { to: '/focus', label: 'Foco', icon: '◎' },
  { to: '/blocks', label: 'Bloqueios', icon: '▣' },
  { to: '/protection', label: 'Proteções', icon: '✦' },
  { to: '/stats', label: 'Estatísticas', icon: '▤' },
  { to: '/settings', label: 'Ajustes', icon: '⚙' }
]

const activeCount = computed(() => store.activeCount)
</script>

<template>
  <aside class="sidebar">
    <div class="brand">
      <span class="dot" />
      <span>Sossego</span>
    </div>

    <nav>
      <RouterLink v-for="link in links" :key="link.to" :to="link.to" class="link">
        <span class="icon">{{ link.icon }}</span>
        <span class="grow">{{ link.label }}</span>
        <span v-if="link.to === '/blocks' && activeCount > 0" class="badge accent">{{ activeCount }}</span>
      </RouterLink>
    </nav>

    <div class="foot faint">v{{ store.appVersion }}</div>
  </aside>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;
  background: var(--bg-elevated);
  border-right: 1px solid var(--border);
  padding: 18px 12px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 9px;
  font-weight: 600;
  font-size: 15px;
  padding: 0 10px 20px;
}

.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 10px var(--accent);
}

nav { display: flex; flex-direction: column; gap: 2px; flex: 1; }

.link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 11px;
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  font-size: 13.5px;
  text-decoration: none;
  transition: background 0.14s, color 0.14s;
}
.link:hover { background: var(--bg-input); color: var(--text); text-decoration: none; }
.link.router-link-active { background: var(--accent-soft); color: var(--accent); font-weight: 500; }

.icon { width: 16px; text-align: center; opacity: 0.85; }

.foot { padding: 0 11px; }
</style>
