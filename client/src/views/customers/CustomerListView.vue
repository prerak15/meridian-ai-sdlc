<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { customersApi } from '@/api'
import PageHeader from '@/components/PageHeader.vue'
import { useServerTable } from '@/composables/useServerTable'
import { useAuthStore } from '@/stores/auth'
import type { Customer, CustomerSummary } from '@/types/api'
import { formatCurrency } from '@/utils/format'
import CustomerFormDialog from './CustomerFormDialog.vue'

const auth = useAuthStore()
const router = useRouter()
const search = ref('')
const dialog = ref(false)

const table = useServerTable<CustomerSummary>(
  (page, pageSize) => customersApi.list({ page, pageSize, search: search.value || undefined }),
  search,
)

const headers = [
  { title: 'Customer #', key: 'customerNumber', sortable: false },
  { title: 'Name', key: 'fullName', sortable: false },
  { title: 'Email', key: 'email', sortable: false },
  { title: 'Phone', key: 'phone', sortable: false },
  { title: 'State', key: 'state', sortable: false },
  { title: 'Policies', key: 'policyCount', sortable: false, align: 'end' as const },
  { title: 'Active policies', key: 'activePolicyCount', sortable: false, align: 'end' as const },
  { title: 'Active total premium', key: 'activeTotalPremium', sortable: false, align: 'end' as const },
]

function onSaved(customer: Customer): void {
  void router.push(`/customers/${customer.id}`)
}
</script>

<template>
  <PageHeader title="Customers" subtitle="Policyholders and prospects">
    <template #actions>
      <v-btn
        v-if="auth.can('manageCustomers')"
        color="primary"
        prepend-icon="mdi-account-plus-outline"
        @click="dialog = true"
      >
        New customer
      </v-btn>
    </template>
  </PageHeader>

  <v-card variant="flat" border>
    <v-card-text>
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        label="Search by name, email, phone or customer number"
        clearable
        hide-details
        max-width="480"
      />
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
      @click:row="(_e: Event, { item }: { item: CustomerSummary }) => router.push(`/customers/${item.id}`)"
    >
      <template #[`item.customerNumber`]="{ item }"
        ><span class="mono">{{ item.customerNumber }}</span></template
      >
      <template #[`item.phone`]="{ item }">{{ item.phone ?? '—' }}</template>
      <template #[`item.activeTotalPremium`]="{ item }">{{ formatCurrency(item.activeTotalPremium) }}</template>
    </v-data-table-server>
  </v-card>

  <CustomerFormDialog v-model="dialog" @saved="onSaved" />
</template>
