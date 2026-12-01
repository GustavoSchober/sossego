<script setup lang="ts">
import { computed } from 'vue'
import { useAppStore } from '../stores/app'

const store = useAppStore()

const extension = computed(() =>
  store.extensionConnected
    ? { cls: 'ok', text: 'Extensão conectada' }
    : { cls: 'warn', text: 'Extensão desconectada' }
)

/** Sem enumeração de janelas, o aviso de capacidade importa mais que o resto. */
const platformWarning = computed(() => {
  const caps = store.platform?.capabilities
  if (!caps || caps.windowEnumeration) return null
  return caps.advice ?? 'Acesso limitado às janelas do sistema.'
})

const blockedNow = computed(() => store.snapshot?.blockedNowCount ?? 0)
</script>

<template>
  <div class="row" style="gap: 8px">
    <span v-if="blockedNow > 0" class="badge danger" title="Janelas bloqueadas no último ciclo">
      {{ blockedNow }} bloqueando
    </span>
    <span v-if="platformWarning" class="badge warn" :title="platformWarning">Janelas limitadas</span>
    <span class="badge" :class="extension.cls">{{ extension.text }}</span>
  </div>
</template>
