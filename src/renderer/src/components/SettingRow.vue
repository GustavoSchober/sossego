<script setup lang="ts">
defineProps<{ title: string; description?: string; disabled?: boolean }>()
</script>

<template>
  <div class="setting" :class="{ disabled }">
    <div class="grow">
      <div class="title">{{ title }}</div>
      <p v-if="description" class="faint">{{ description }}</p>
    </div>
    <div class="control"><slot /></div>
  </div>
</template>

<style scoped>
.setting {
  display: flex;
  align-items: flex-start;
  gap: 20px;
  padding: 13px 0;
  border-bottom: 1px solid var(--border);
}
.setting:last-child { border-bottom: none; }
.setting.disabled { opacity: 0.5; pointer-events: none; }
.title { font-size: 13.5px; font-weight: 500; }
.control { flex-shrink: 0; padding-top: 2px; }
</style>
