<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { customersApi, policiesApi } from '@/api'
import KeyValue from '@/components/KeyValue.vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusChip from '@/components/StatusChip.vue'
import { useAuthStore } from '@/stores/auth'
import { useNotifyStore } from '@/stores/notify'
import type { Customer, PolicySummary } from '@/types/api'
import { formatCurrency, formatDate } from '@/utils/format'
import CustomerFormDialog from './CustomerFormDialog.vue'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const notify = useNotifyStore()
const router = useRouter()
const customer = ref<Customer | null>(null)
const policies = ref<PolicySummary[]>([])
const loading = ref(true)
const editing = ref(false)

const headers = [
  { title: 'Policy #', key: 'policyNumber' },
  { title: 'Line', key: 'productLine' },
  { title: 'Status', key: 'status' },
  { title: 'Effective', key: 'effectiveDate' },
  { title: 'Expires', key: 'expirationDate' },
  { title: 'Total premium', key: 'totalPremium', align: 'end' as const },
]

async function load(): Promise<void> {
  loading.value = true
  try {
    const [c, p] = await Promise.all([
      customersApi.get(props.id),
      policiesApi.list({ customerId: props.id, pageSize: 100 }),
    ])
    customer.value = c
    policies.value = p.items
  } catch (err) {
    notify.error(err)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <v-skeleton-loader v-if="loading && !customer" type="article, table" />
  <template v-else-if="customer">
    <PageHeader :title="customer.fullName" :subtitle="customer.customerNumber" back-to="/customers">
      <template #actions>
        <v-btn
          v-if="auth.can('manageCustomers')"
          variant="tonal"
          prepend-icon="mdi-pencil-outline"
          @click="editing = true"
          >Edit</v-btn
        >
        <v-btn
          v-if="auth.can('quotePolicies')"
          color="primary"
          prepend-icon="mdi-calculator-variant-outline"
          :to="{ name: 'quote-new', query: { customerId: customer.id } }"
        >
          New quote
        </v-btn>
      </template>
    </PageHeader>

    <v-row>
      <v-col cols="12" md="4">
        <v-card variant="flat" border title="Contact details">
          <v-card-text>
            <KeyValue label="Email" :value="customer.email" />
            <KeyValue label="Phone" :value="customer.phone" />
            <KeyValue label="Active policies" :value="customer.activePolicyCount" />
            <KeyValue label="Active total premium" :value="formatCurrency(customer.activeTotalPremium)" />
            <KeyValue label="Date of birth" :value="formatDate(customer.dateOfBirth)" />
            <KeyValue label="Address">
              {{ customer.address.line1 }}<span v-if="customer.address.line2">, {{ customer.address.line2 }}</span
              ><br />
              {{ customer.address.city }}, {{ customer.address.state }} {{ customer.address.postalCode }}
            </KeyValue>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="8">
        <v-card variant="flat" border title="Policies">
          <v-data-table
            :headers="headers"
            :items="policies"
            class="clickable-rows"
            :hide-default-footer="policies.length <= 10"
            @click:row="(_e: Event, { item }: { item: PolicySummary }) => router.push(`/policies/${item.id}`)"
          >
            <template #[`item.policyNumber`]="{ item }"
              ><span class="mono">{{ item.policyNumber }}</span></template
            >
            <template #[`item.status`]="{ item }"><StatusChip :status="item.status" kind="policy" /></template>
            <template #[`item.effectiveDate`]="{ item }">{{ formatDate(item.effectiveDate) }}</template>
            <template #[`item.expirationDate`]="{ item }">{{ formatDate(item.expirationDate) }}</template>
            <template #[`item.totalPremium`]="{ item }">{{ formatCurrency(item.totalPremium) }}</template>
            <template #no-data>No policies yet.</template>
          </v-data-table>
        </v-card>
      </v-col>
    </v-row>

    <CustomerFormDialog v-model="editing" :customer="customer" @saved="(c) => (customer = c)" />
  </template>
</template>
