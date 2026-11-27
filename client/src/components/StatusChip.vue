<script setup lang="ts">
import { computed } from 'vue'
import type { ClaimStatus, PolicyStatus } from '@/types/api'
import { claimStatusColor, policyStatusColor } from '@/utils/status'
import { humanize } from '@/utils/format'

const props = defineProps<{
  status: PolicyStatus | ClaimStatus
  kind: 'policy' | 'claim'
}>()

const color = computed(() =>
  props.kind === 'policy'
    ? policyStatusColor[props.status as PolicyStatus]
    : claimStatusColor[props.status as ClaimStatus],
)
</script>

<template>
  <v-chip :color="color" class="font-weight-medium" data-testid="status-chip">{{ humanize(status) }}</v-chip>
</template>
