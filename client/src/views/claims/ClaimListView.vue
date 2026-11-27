<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { claimsApi } from '@/api'
import PageHeader from '@/components/PageHeader.vue'
import StatusChip from '@/components/StatusChip.vue'
import { useServerTable } from '@/composables/useServerTable'
import { useAuthStore } from '@/stores/auth'
import type { ClaimStatus, ClaimSummary } from '@/types/api'
import { formatCurrency, formatDate, humanize } from '@/utils/format'
import { claimStatuses } from '@/utils/status'

const auth = useAuthStore()
const router = useRouter()
const filters = ref<{ search: string; status: ClaimStatus | null; mine: boolean }>({
  search: '',
  status: null,
  mine: false,
})

const table = useServerTable<ClaimSummary>(
  (page, pageSize) =>
    claimsApi.list({
      page,
      pageSize,
      search: filters.value.search || undefined,
      status: filters.value.status,
      assignedAdjuster: filters.value.mine ? auth.user?.userName : undefined,
    }),
  filters,
)

const headers = [
  { title: 'Claim #', key: 'claimNumber', sortable: false },
  { title: 'Policy #', key: 'policyNumber', sortable: false },
  { title: 'Policyholder', key: 'policyholderName', sortable: false },
  { title: 'Loss', key: 'lossType', sortable: false },
  { title: 'Loss date', key: 'lossDate', sortable: false },
  { title: 'Claimed', key: 'claimedAmount', sortable: false, align: 'end' as const },
  { title: 'Adjuster', key: 'assignedAdjuster', sortable: false },
  { title: 'Status', key: 'status', sortable: false },
]
</script>

<template>
  <PageHeader title="Claims" subtitle="First notice of loss through settlement">
    <template #actions>
      <v-btn v-if="auth.can('reportClaims')" color="primary" prepend-icon="mdi-alarm-light-outline" to="/claims/new"
        >Report claim</v-btn
      >
    </template>
  </PageHeader>

  <v-card variant="flat" border>
    <v-card-text>
      <v-row dense align="center">
        <v-col cols="12" md="5">
          <v-text-field
            v-model="filters.search"
            prepend-inner-icon="mdi-magnify"
            label="Claim #, policy # or surname"
            clearable
            hide-details
          />
        </v-col>
        <v-col cols="6" md="3">
          <v-select
            v-model="filters.status"
            :items="claimStatuses"
            :item-title="humanize"
            label="Status"
            clearable
            hide-details
          />
        </v-col>
        <v-col v-if="auth.can('handleClaims')" cols="6" md="3">
          <v-switch v-model="filters.mine" label="Assigned to me" color="primary" hide-details inset />
        </v-col>
      </v-row>
    </v-card-text>
    <v-data-table-server
      :headers="headers"
      :items="table.items.value"
      :items-length="table.total.value"
      :loading="table.loading.value"
      :items-per-page="table.options.value.itemsPerPage"
      :page="table.options.value.page"
      class="clickable-rows"
      @update:options="table.onOptions"
      @click:row="(_e: Event, { item }: { item: ClaimSummary }) => router.push(`/claims/${item.id}`)"
    >
      <template #[`item.claimNumber`]="{ item }"
        ><span class="mono">{{ item.claimNumber }}</span></template
      >
      <template #[`item.policyNumber`]="{ item }"
        ><span class="mono">{{ item.policyNumber }}</span></template
      >
      <template #[`item.lossType`]="{ item }">{{ humanize(item.lossType) }}</template>
      <template #[`item.lossDate`]="{ item }">{{ formatDate(item.lossDate) }}</template>
      <template #[`item.claimedAmount`]="{ item }">{{ formatCurrency(item.claimedAmount) }}</template>
      <template #[`item.assignedAdjuster`]="{ item }">{{ item.assignedAdjuster ?? 'Unassigned' }}</template>
      <template #[`item.status`]="{ item }"><StatusChip :status="item.status" kind="claim" /></template>
    </v-data-table-server>
  </v-card>
</template>
