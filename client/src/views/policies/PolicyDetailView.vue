<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { claimsApi, policiesApi } from '@/api'
import KeyValue from '@/components/KeyValue.vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusChip from '@/components/StatusChip.vue'
import { useAuthStore } from '@/stores/auth'
import { useNotifyStore } from '@/stores/notify'
import { useReferenceDataStore } from '@/stores/referenceData'
import type { CancellationReason, ClaimSummary, Policy } from '@/types/api'
import { formatCurrency, formatDate, formatDateTime, humanize, todayIso } from '@/utils/format'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const notify = useNotifyStore()
const reference = useReferenceDataStore()
const router = useRouter()

const policy = ref<Policy | null>(null)
const claims = ref<ClaimSummary[]>([])
const loading = ref(true)
const busy = ref(false)
const cancelDialog = ref(false)
const cancelDate = ref(todayIso())
const cancelReason = ref<CancellationReason>('CustomerRequest')

const quoteExpired = computed(
  () => policy.value?.status === 'Quoted' && new Date(policy.value.quoteExpiresAt) < new Date(),
)

const coverageHeaders = [
  { title: 'Coverage', key: 'type' },
  { title: 'Limit', key: 'limit', align: 'end' as const },
  { title: 'Deductible', key: 'deductible', align: 'end' as const },
  { title: 'Premium', key: 'premium', align: 'end' as const },
]
const claimHeaders = [
  { title: 'Claim #', key: 'claimNumber' },
  { title: 'Loss', key: 'lossType' },
  { title: 'Loss date', key: 'lossDate' },
  { title: 'Claimed', key: 'claimedAmount', align: 'end' as const },
  { title: 'Status', key: 'status' },
]

async function load(): Promise<void> {
  loading.value = true
  try {
    const [p, c] = await Promise.all([
      policiesApi.get(props.id),
      claimsApi.list({ policyId: props.id, pageSize: 50 }),
      reference.load(),
    ])
    policy.value = p
    claims.value = c.items
  } catch (err) {
    notify.error(err)
  } finally {
    loading.value = false
  }
}

async function issue(): Promise<void> {
  busy.value = true
  try {
    policy.value = await policiesApi.issue(props.id)
    notify.success(`Policy ${policy.value.policyNumber} is now in force`)
  } catch (err) {
    notify.error(err)
  } finally {
    busy.value = false
  }
}

async function cancel(): Promise<void> {
  busy.value = true
  try {
    policy.value = await policiesApi.cancel(props.id, cancelDate.value, cancelReason.value)
    cancelDialog.value = false
    notify.success(`Policy cancelled. Return premium ${formatCurrency(policy.value.refundAmount)}`)
  } catch (err) {
    notify.error(err)
  } finally {
    busy.value = false
  }
}

onMounted(load)
</script>

<template>
  <v-skeleton-loader v-if="loading && !policy" type="article, table" />
  <template v-else-if="policy">
    <PageHeader
      :title="policy.policyNumber"
      :subtitle="`${policy.productLine} · ${policy.customerName}`"
      back-to="/policies"
    >
      <template #actions>
        <StatusChip :status="policy.status" kind="policy" class="align-self-center" />
        <v-btn
          v-if="policy.status === 'Quoted' && auth.can('underwrite')"
          color="success"
          prepend-icon="mdi-check-decagram"
          :loading="busy"
          :disabled="quoteExpired"
          data-testid="issue-policy"
          @click="issue"
        >
          Issue policy
        </v-btn>
        <v-btn
          v-if="policy.status === 'Active' && auth.can('underwrite')"
          color="error"
          variant="tonal"
          prepend-icon="mdi-cancel"
          @click="cancelDialog = true"
        >
          Cancel policy
        </v-btn>
        <v-btn
          v-if="policy.status === 'Active' && auth.can('reportClaims')"
          variant="tonal"
          prepend-icon="mdi-alarm-light-outline"
          :to="{ name: 'claim-new', query: { policyId: policy.id } }"
        >
          Report claim
        </v-btn>
      </template>
    </PageHeader>

    <v-alert v-if="quoteExpired" type="warning" variant="tonal" class="mb-4">
      This quote expired on {{ formatDateTime(policy.quoteExpiresAt) }}. Create a new quote to bind coverage.
    </v-alert>
    <v-alert v-else-if="policy.status === 'Quoted'" type="info" variant="tonal" class="mb-4">
      Quote valid until {{ formatDateTime(policy.quoteExpiresAt) }}.
      <span v-if="!auth.can('underwrite')">An underwriter must issue this policy.</span>
    </v-alert>
    <v-alert v-if="policy.status === 'Cancelled'" type="error" variant="tonal" class="mb-4">
      Cancelled effective {{ formatDate(policy.cancellationDate) }} ({{ humanize(policy.cancellationReason) }}). Return
      premium {{ formatCurrency(policy.refundAmount) }}.
    </v-alert>

    <v-row>
      <v-col cols="12" md="4">
        <v-card variant="flat" border title="Summary" class="mb-4">
          <v-card-text>
            <KeyValue label="Policyholder">
              <router-link :to="`/customers/${policy.customerId}`">{{ policy.customerName }}</router-link>
            </KeyValue>
            <KeyValue
              label="Term"
              :value="`${formatDate(policy.effectiveDate)} – ${formatDate(policy.expirationDate)} (${policy.termMonths} mo)`"
            />
            <KeyValue label="Written premium" :value="formatCurrency(policy.premium)" />
            <KeyValue
              label="Fees + taxes"
              :value="`${formatCurrency(policy.fees)} + ${formatCurrency(policy.taxes)}`"
            />
            <KeyValue label="Total premium"
              ><span class="text-title-large text-primary">{{ formatCurrency(policy.totalPremium) }}</span></KeyValue
            >
            <KeyValue label="Quoted" :value="`${formatDateTime(policy.quotedAt)} by ${policy.createdBy}`" />
            <KeyValue v-if="policy.issuedAt" label="Issued" :value="formatDateTime(policy.issuedAt)" />
          </v-card-text>
        </v-card>
        <v-card v-if="policy.vehicle" variant="flat" border title="Insured vehicle">
          <v-card-text>
            <KeyValue
              label="Vehicle"
              :value="`${policy.vehicle.year} ${policy.vehicle.make} ${policy.vehicle.model}`"
            />
            <KeyValue label="VIN"
              ><span class="mono">{{ policy.vehicle.vin }}</span></KeyValue
            >
            <KeyValue label="Market value" :value="formatCurrency(policy.vehicle.marketValue, true)" />
            <KeyValue label="Annual mileage" :value="policy.vehicle.annualMileage.toLocaleString()" />
          </v-card-text>
        </v-card>
        <v-card v-if="policy.property" variant="flat" border title="Insured property">
          <v-card-text>
            <KeyValue
              label="Address"
              :value="`${policy.property.address.line1}, ${policy.property.address.city}, ${policy.property.address.state}`"
            />
            <KeyValue
              label="Construction"
              :value="`${humanize(policy.property.constructionType)}, built ${policy.property.yearBuilt}`"
            />
            <KeyValue label="Size" :value="`${policy.property.squareFeet.toLocaleString()} sq ft`" />
            <KeyValue label="Replacement cost" :value="formatCurrency(policy.property.replacementCost, true)" />
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="8">
        <v-card variant="flat" border title="Coverages" class="mb-4">
          <v-data-table :headers="coverageHeaders" :items="policy.coverages" hide-default-footer density="comfortable">
            <template #[`item.type`]="{ item }">{{ humanize(item.type) }}</template>
            <template #[`item.limit`]="{ item }">{{ formatCurrency(item.limit, true) }}</template>
            <template #[`item.deductible`]="{ item }">{{ formatCurrency(item.deductible, true) }}</template>
            <template #[`item.premium`]="{ item }">{{ formatCurrency(item.premium) }}</template>
          </v-data-table>
        </v-card>
        <v-card variant="flat" border title="Claims">
          <v-data-table
            :headers="claimHeaders"
            :items="claims"
            hide-default-footer
            class="clickable-rows"
            density="comfortable"
            @click:row="(_e: Event, { item }: { item: ClaimSummary }) => router.push(`/claims/${item.id}`)"
          >
            <template #[`item.claimNumber`]="{ item }"
              ><span class="mono">{{ item.claimNumber }}</span></template
            >
            <template #[`item.lossType`]="{ item }">{{ humanize(item.lossType) }}</template>
            <template #[`item.lossDate`]="{ item }">{{ formatDate(item.lossDate) }}</template>
            <template #[`item.claimedAmount`]="{ item }">{{ formatCurrency(item.claimedAmount) }}</template>
            <template #[`item.status`]="{ item }"><StatusChip :status="item.status" kind="claim" /></template>
            <template #no-data>No claims on this policy.</template>
          </v-data-table>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="cancelDialog" max-width="480">
      <v-card title="Cancel policy" :subtitle="policy.policyNumber">
        <v-card-text>
          <v-text-field
            v-model="cancelDate"
            type="date"
            label="Cancellation date"
            :min="policy.effectiveDate"
            :max="policy.expirationDate"
          />
          <v-select
            v-model="cancelReason"
            :items="reference.data?.cancellationReasons ?? []"
            :item-title="humanize"
            label="Reason"
          />
          <div class="text-body-small text-medium-emphasis">
            Unused premium is refunded pro-rata; fees and taxes are fully earned.
          </div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="cancelDialog = false">Keep policy</v-btn>
          <v-btn color="error" variant="flat" :loading="busy" @click="cancel">Cancel policy</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </template>
</template>
