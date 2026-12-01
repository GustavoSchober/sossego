<script setup lang="ts">
defineProps<{ modelValue: boolean; disabled?: boolean; label?: string }>()
defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>

<template>
  <label class="toggle" :class="{ disabled }">
    <input
      type="checkbox"
      :checked="modelValue"
      :disabled="disabled"
      @change="$emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
    <span class="track"><span class="knob" /></span>
    <span v-if="label" class="text">{{ label }}</span>
  </label>
</template>

<style scoped>
.toggle { display: inline-flex; align-items: center; gap: 10px; cursor: pointer; margin: 0; }
.toggle.disabled { cursor: not-allowed; opacity: 0.5; }
input { position: absolute; opacity: 0; width: 0; height: 0; }

.track {
  width: 38px;
  height: 21px;
  border-radius: 21px;
  background: var(--bg-input);
  border: 1px solid var(--border-strong);
  position: relative;
  transition: background 0.16s, border-color 0.16s;
  flex-shrink: 0;
}

.knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--text-muted);
  transition: transform 0.16s, background 0.16s;
}

input:checked + .track { background: var(--accent-strong); border-color: var(--accent-strong); }
input:checked + .track .knob { transform: translateX(17px); background: #fff; }

.text { font-size: 13.5px; color: var(--text); }
</style>
