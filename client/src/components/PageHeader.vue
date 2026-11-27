<script setup lang="ts">
defineProps<{
  title: string
  subtitle?: string
  backTo?: string
}>()
</script>

<template>
  <div class="d-flex flex-wrap align-center ga-3 mb-6">
    <v-btn v-if="backTo" :to="backTo" icon="mdi-arrow-left" variant="text" aria-label="Back" />
    <div>
      <h1 class="text-headline-small font-weight-bold">{{ title }}</h1>
      <div v-if="subtitle" class="text-body-medium text-medium-emphasis">{{ subtitle }}</div>
    </div>
    <v-spacer />
    <div class="d-flex flex-wrap ga-2">
      <slot name="actions" />
    </div>
  </div>
</template>
