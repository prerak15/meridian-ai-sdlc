<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { customersApi, policiesApi } from '@/api'
import { ApiError } from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import { useFieldErrors } from '@/composables/useFieldErrors'
import { useNotifyStore } from '@/stores/notify'
import { useReferenceDataStore } from '@/stores/referenceData'
import type { CustomerSummary, PremiumQuote, ProductLine, Property, QuoteInput, Vehicle } from '@/types/api'
import { addDaysIso, formatCurrency, humanize, todayIso } from '@/utils/format'
import { rules } from '@/utils/validation'
import { buildCoverageRows, deductibleOptions, valueLinkedCoverages, type CoverageRow } from './coverageDefaults'

const route = useRoute()
const router = useRouter()
const notify = useNotifyStore()
const reference = useReferenceDataStore()
const { fieldErrors, clear, handle } = useFieldErrors()

const form = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const customerOptions = ref<CustomerSummary[]>([])
const customerSearch = ref('')
const customerLoading = ref(false)

const customer = ref<CustomerSummary | null>(null)
const customerId = computed(() => customer.value?.id ?? null)
const productLine = ref<ProductLine>('Auto')
const effectiveDate = ref(todayIso())
const termMonths = ref(12)
const vehicle = ref<Vehicle>({
  vin: '',
  make: '',
  model: '',
  year: new Date().getFullYear() - 3,
  marketValue: 25_000,
  annualMileage: 12_000,
})
const property = ref<Property>({
  address: { line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US' },
  yearBuilt: 2000,
  constructionType: 'Masonry',
  squareFeet: 2000,
  replacementCost: 400_000,
})
const coverages = ref<CoverageRow[]>([])

const preview = ref<PremiumQuote | null>(null)
const previewError = ref<string | null>(null)
const previewing = ref(false)
const saving = ref(false)

const insuredValue = computed(() =>
  productLine.value === 'Auto' ? vehicle.value.marketValue : property.value.replacementCost,
)

function resetCoverages(): void {
  const def = reference.product(productLine.value)
  if (!def) return
  coverages.value = buildCoverageRows(
    productLine.value,
    def.coverages,
    def.mandatoryCoverages,
    Number(insuredValue.value) || 0,
  )
}

const input = computed<QuoteInput | null>(() => {
  if (!customerId.value) return null
  return {
    customerId: customerId.value,
    productLine: productLine.value,
    effectiveDate: effectiveDate.value,
    termMonths: termMonths.value,
    coverages: coverages.value
      .filter((c) => c.included)
      .map((c) => ({ type: c.type, limit: Number(c.limit), deductible: Number(c.deductible) })),
    vehicle: productLine.value === 'Auto' ? { ...vehicle.value, vin: vehicle.value.vin.toUpperCase() } : null,
    property:
      productLine.value === 'Homeowners'
        ? {
            ...property.value,
            address: { ...property.value.address, state: property.value.address.state.toUpperCase() },
          }
        : null,
  }
})

// Keep value-linked limits (collision, comprehensive, dwelling) in step with the insured value.
watch(insuredValue, (value) => {
  for (const c of coverages.value) {
    if (valueLinkedCoverages.includes(c.type)) c.limit = Number(value) || 0
  }
})

watch(productLine, resetCoverages)

// Live rating: debounce changes and call the non-persisting preview endpoint.
let previewTimer: ReturnType<typeof setTimeout> | undefined
let previewSeq = 0
watch(
  input,
  (value) => {
    clearTimeout(previewTimer)
    if (!value) return
    previewTimer = setTimeout(() => void runPreview(value), 450)
  },
  { deep: true },
)

async function runPreview(value: QuoteInput): Promise<void> {
  const seq = ++previewSeq
  previewing.value = true
  try {
    const result = await policiesApi.previewQuote(value)
    if (seq !== previewSeq) return
    preview.value = result
    previewError.value = null
  } catch (err) {
    if (seq !== previewSeq) return
    preview.value = null
    previewError.value =
      err instanceof ApiError && err.isValidation
        ? (Object.values(err.fieldErrors).flat()[0] ?? err.message)
        : (err as Error).message
  } finally {
    if (seq === previewSeq) previewing.value = false
  }
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(customerSearch, (term) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(async () => {
    customerLoading.value = true
    try {
      customerOptions.value = (await customersApi.list({ search: term || undefined, pageSize: 15 })).items
    } finally {
      customerLoading.value = false
    }
  }, 250)
})

// Default the property address to the customer's address for homeowners quotes.
watch(customerId, async (id) => {
  if (!id || productLine.value !== 'Homeowners' || property.value.address.line1) return
  const customer = await customersApi.get(id)
  property.value.address = { ...customer.address }
})

async function save(): Promise<void> {
  const result = await form.value?.validate()
  if (!result?.valid || !input.value) return
  saving.value = true
  clear()
  try {
    const policy = await policiesApi.createQuote(input.value)
    notify.success(`Quote ${policy.policyNumber} saved`)
    await router.push(`/policies/${policy.id}`)
  } catch (err) {
    handle(err)
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  try {
    await reference.load()
    resetCoverages()
    customerOptions.value = (await customersApi.list({ pageSize: 15 })).items
    const preselected = route.query.customerId
    if (typeof preselected === 'string') {
      const c = await customersApi.get(preselected)
      customer.value = {
        id: c.id,
        customerNumber: c.customerNumber,
        fullName: c.fullName,
        email: c.email,
        phone: c.phone,
        state: c.address.state,
        policyCount: 0,
        activePolicyCount: c.activePolicyCount,
        activeTotalPremium: c.activeTotalPremium,
      }
      if (!customerOptions.value.some((o) => o.id === c.id)) customerOptions.value.unshift(customer.value)
    }
  } catch (err) {
    notify.error(err)
  }
})
</script>

<template>
  <PageHeader
    title="New quote"
    subtitle="Rate a policy in real time, then save it as a quote for underwriting"
    back-to="/policies"
  />

  <v-form ref="form" @submit.prevent="save">
    <v-row>
      <v-col cols="12" lg="8">
        <v-card variant="flat" border class="mb-4" title="1 · Policyholder & product">
          <v-card-text>
            <v-row dense>
              <v-col cols="12">
                <v-autocomplete
                  v-model="customer"
                  v-model:search="customerSearch"
                  :items="customerOptions"
                  :loading="customerLoading"
                  item-title="fullName"
                  item-value="id"
                  return-object
                  label="Customer"
                  no-filter
                  :rules="[rules.required('Customer')]"
                  :error-messages="fieldErrors.customerId"
                  data-testid="customer-select"
                >
                  <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :subtitle="`${item.customerNumber} · ${item.email}`" />
                  </template>
                </v-autocomplete>
              </v-col>
              <v-col cols="12" sm="4">
                <v-btn-toggle v-model="productLine" mandatory color="primary" variant="outlined" divided class="w-100">
                  <v-btn value="Auto" prepend-icon="mdi-car" class="flex-grow-1">Auto</v-btn>
                  <v-btn value="Homeowners" prepend-icon="mdi-home" class="flex-grow-1">Home</v-btn>
                </v-btn-toggle>
              </v-col>
              <v-col cols="6" sm="4">
                <v-text-field
                  v-model="effectiveDate"
                  type="date"
                  label="Effective date"
                  :min="todayIso()"
                  :max="addDaysIso(todayIso(), 60)"
                  :rules="[rules.required('Effective date')]"
                  :error-messages="fieldErrors.effectiveDate"
                />
              </v-col>
              <v-col cols="6" sm="4">
                <v-select v-model="termMonths" :items="reference.data?.termMonths ?? [12]" label="Term (months)" />
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>

        <v-card variant="flat" border class="mb-4" :title="productLine === 'Auto' ? '2 · Vehicle' : '2 · Property'">
          <v-card-text>
            <v-row v-if="productLine === 'Auto'" dense>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="vehicle.vin"
                  label="VIN"
                  maxlength="17"
                  counter
                  class="mono"
                  :rules="[rules.required('VIN'), rules.vin()]"
                  :error-messages="fieldErrors['vehicle.vin']"
                />
              </v-col>
              <v-col cols="6" sm="3"
                ><v-text-field
                  v-model.number="vehicle.year"
                  type="number"
                  label="Year"
                  :error-messages="fieldErrors['vehicle.year']"
              /></v-col>
              <v-col cols="6" sm="3"
                ><v-text-field v-model.number="vehicle.annualMileage" type="number" label="Annual miles"
              /></v-col>
              <v-col cols="6" sm="4"
                ><v-text-field v-model="vehicle.make" label="Make" :rules="[rules.required('Make')]"
              /></v-col>
              <v-col cols="6" sm="4"
                ><v-text-field v-model="vehicle.model" label="Model" :rules="[rules.required('Model')]"
              /></v-col>
              <v-col cols="12" sm="4">
                <v-text-field
                  v-model.number="vehicle.marketValue"
                  type="number"
                  label="Market value"
                  prefix="$"
                  :rules="[rules.positive('Market value')]"
                />
              </v-col>
            </v-row>
            <v-row v-else dense>
              <v-col cols="12" sm="8"
                ><v-text-field
                  v-model="property.address.line1"
                  label="Street address"
                  :rules="[rules.required('Street')]"
              /></v-col>
              <v-col cols="12" sm="4"
                ><v-text-field v-model="property.address.city" label="City" :rules="[rules.required('City')]"
              /></v-col>
              <v-col cols="6" sm="2"
                ><v-text-field
                  v-model="property.address.state"
                  label="State"
                  maxlength="2"
                  :rules="[rules.required('State'), rules.state()]"
              /></v-col>
              <v-col cols="6" sm="3"
                ><v-text-field
                  v-model="property.address.postalCode"
                  label="ZIP"
                  :rules="[rules.required('ZIP'), rules.zip()]"
              /></v-col>
              <v-col cols="6" sm="3"
                ><v-text-field v-model.number="property.yearBuilt" type="number" label="Year built"
              /></v-col>
              <v-col cols="6" sm="4">
                <v-select
                  v-model="property.constructionType"
                  :items="reference.data?.constructionTypes ?? []"
                  :item-title="humanize"
                  label="Construction"
                />
              </v-col>
              <v-col cols="6" sm="4"
                ><v-text-field v-model.number="property.squareFeet" type="number" label="Square feet"
              /></v-col>
              <v-col cols="6" sm="4">
                <v-text-field
                  v-model.number="property.replacementCost"
                  type="number"
                  label="Replacement cost"
                  prefix="$"
                  :rules="[rules.positive('Replacement cost')]"
                />
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>

        <v-card variant="flat" border title="3 · Coverages">
          <v-table density="comfortable">
            <thead>
              <tr>
                <th style="width: 48px"></th>
                <th>Coverage</th>
                <th style="width: 200px">Limit</th>
                <th style="width: 160px">Deductible</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in coverages" :key="c.type">
                <td>
                  <v-checkbox-btn
                    v-model="c.included"
                    :disabled="c.mandatory"
                    :aria-label="`Include ${humanize(c.type)}`"
                  />
                </td>
                <td>
                  {{ humanize(c.type) }}
                  <v-chip v-if="c.mandatory" class="ml-2" color="primary">Required</v-chip>
                </td>
                <td>
                  <v-text-field
                    v-model.number="c.limit"
                    type="number"
                    prefix="$"
                    density="compact"
                    hide-details
                    :disabled="!c.included"
                    :readonly="valueLinkedCoverages.includes(c.type)"
                  />
                </td>
                <td>
                  <v-select
                    v-model="c.deductible"
                    :items="deductibleOptions"
                    density="compact"
                    hide-details
                    :disabled="!c.included"
                  />
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
      </v-col>

      <v-col cols="12" lg="4">
        <v-card variant="flat" border class="position-sticky" style="top: 80px">
          <v-card-item>
            <v-card-title>Premium</v-card-title>
            <v-card-subtitle>Live rating · not saved until you click “Save quote”</v-card-subtitle>
          </v-card-item>
          <v-progress-linear v-if="previewing" indeterminate color="primary" />
          <v-card-text>
            <v-alert v-if="!customerId" type="info" variant="tonal" density="compact"
              >Select a customer to see pricing.</v-alert
            >
            <v-alert
              v-else-if="previewError"
              type="warning"
              variant="tonal"
              density="compact"
              data-testid="preview-error"
              >{{ previewError }}</v-alert
            >
            <template v-else-if="preview">
              <div class="text-display-small font-weight-bold text-primary" data-testid="premium-total">
                {{ formatCurrency(preview.total) }}
              </div>
              <div class="text-body-medium text-medium-emphasis mb-4">total for {{ termMonths }} months</div>
              <v-list density="compact" class="pa-0">
                <v-list-item v-for="c in preview.coverages" :key="c.type" :title="humanize(c.type)" class="px-0">
                  <template #append>{{ formatCurrency(c.premium) }}</template>
                </v-list-item>
                <v-divider class="my-1" />
                <v-list-item title="Policy fee" class="px-0"
                  ><template #append>{{ formatCurrency(preview.fees) }}</template></v-list-item
                >
                <v-list-item title="Premium tax" class="px-0"
                  ><template #append>{{ formatCurrency(preview.taxes) }}</template></v-list-item
                >
              </v-list>
              <div class="text-title-small mt-4 mb-1">Rating factors</div>
              <div class="d-flex flex-wrap ga-1">
                <v-chip
                  v-for="f in preview.factors"
                  :key="f.name"
                  :color="f.multiplier > 1 ? 'warning' : f.multiplier < 1 ? 'success' : undefined"
                >
                  {{ f.description }} · ×{{ f.multiplier }}
                </v-chip>
              </div>
            </template>
          </v-card-text>
          <v-card-actions class="pa-4">
            <v-btn
              block
              color="primary"
              variant="flat"
              size="large"
              type="submit"
              :loading="saving"
              :disabled="!preview"
              data-testid="save-quote"
            >
              Save quote
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>
  </v-form>
</template>
