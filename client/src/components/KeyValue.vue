<script setup lang="ts">
defineProps<{
  label: string
  value?: string | number | null
}>()
</script>

<template>
  <div class="mb-3">
    <div class="kv-label">{{ label }}</div>
    <div class="kv-value">
      <slot>{{ value ?? '—' }}</slot>
    </div>
  </div>
</template>
