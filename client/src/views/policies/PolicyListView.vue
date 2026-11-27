<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { policiesApi } from '@/api'
import PageHeader from '@/components/PageHeader.vue'
import StatusChip from '@/components/StatusChip.vue'
import { useServerTable } from '@/composables/useServerTable'
import { useAuthStore } from '@/stores/auth'
import type { PolicyStatus, PolicySummary, ProductLine } from '@/types/api'
import { formatCurrency, formatDate } from '@/utils/format'
import { policyStatuses } from '@/utils/status'

const auth = useAuthStore()
const router = useRouter()
const filters = ref<{ search: string; status: PolicyStatus | null; productLine: ProductLine | null }>({
  search: '',
  status: null,
  productLine: null,
})

const table = useServerTable<PolicySummary>(
  (page, pageSize) =>
    policiesApi.list({
      page,
      pageSize,
      search: filters.value.search || undefined,
      status: filters.value.status,
      productLine: filters.value.productLine,
    }),
  filters,
)

const headers = [
  { title: 'Policy #', key: 'policyNumber', sortable: false },
  { title: 'Policyholder', key: 'customerName', sortable: false },
  { title: 'Line', key: 'productLine', sortable: false },
  { title: 'Status', key: 'status', sortable: false },
  { title: 'Effective', key: 'effectiveDate', sortable: false },
  { title: 'Expires', key: 'expirationDate', sortable: false },
  { title: 'Total premium', key: 'totalPremium', sortable: false, align: 'end' as const },
]
</script>

<template>
  <PageHeader title="Policies" subtitle="Quotes and in-force business">
    <template #actions>
      <v-btn v-if="auth.can('quotePolicies')" color="primary" prepend-icon="mdi-plus" to="/policies/new"
        >New quote</v-btn
      >
    </template>
  </PageHeader>

  <v-card variant="flat" border>
    <v-card-text>
      <v-row dense>
        <v-col cols="12" md="5">
          <v-text-field
            v-model="filters.search"
            prepend-inner-icon="mdi-magnify"
            label="Policy number or policyholder"
            clearable
            hide-details
          />
        </v-col>
        <v-col cols="6" md="3">
          <v-select v-model="filters.status" :items="policyStatuses" label="Status" clearable hide-details />
        </v-col>
        <v-col cols="6" md="3">
          <v-select
            v-model="filters.productLine"
            :items="['Auto', 'Homeowners']"
            label="Product line"
            clearable
            hide-details
          />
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
      @click:row="(_e: Event, { item }: { item: PolicySummary }) => router.push(`/policies/${item.id}`)"
    >
      <template #[`item.policyNumber`]="{ item }"
        ><span class="mono">{{ item.policyNumber }}</span></template
      >
      <template #[`item.status`]="{ item }"><StatusChip :status="item.status" kind="policy" /></template>
      <template #[`item.effectiveDate`]="{ item }">{{ formatDate(item.effectiveDate) }}</template>
      <template #[`item.expirationDate`]="{ item }">{{ formatDate(item.expirationDate) }}</template>
      <template #[`item.totalPremium`]="{ item }">{{ formatCurrency(item.totalPremium) }}</template>
    </v-data-table-server>
  </v-card>
</template>
