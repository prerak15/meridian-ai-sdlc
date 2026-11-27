<script setup lang="ts">
defineProps<{
  label: string
  value: string | number
  icon: string
  color?: string
  hint?: string
}>()
</script>

<template>
  <v-card class="pa-4 h-100" variant="flat" border>
    <div class="d-flex align-center ga-3">
      <v-avatar :color="color ?? 'primary'" variant="tonal" size="44" rounded="lg">
        <v-icon :icon="icon" />
      </v-avatar>
      <div>
        <div class="text-label-large text-medium-emphasis">{{ label }}</div>
        <div class="text-headline-small font-weight-bold">{{ value }}</div>
        <div v-if="hint" class="text-body-small text-medium-emphasis">{{ hint }}</div>
      </div>
    </div>
  </v-card>
</template>
