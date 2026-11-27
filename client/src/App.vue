<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useNotifyStore } from '@/stores/notify'

const { queue } = storeToRefs(useNotifyStore())
</script>

<template>
  <v-app>
    <router-view />
    <v-snackbar-queue v-model="queue" location="bottom right" closable />
  </v-app>
</template>
