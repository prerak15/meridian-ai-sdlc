<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { claimsApi, policiesApi } from '@/api'
import PageHeader from '@/components/PageHeader.vue'
import { useFieldErrors } from '@/composables/useFieldErrors'
import { useNotifyStore } from '@/stores/notify'
import { useReferenceDataStore } from '@/stores/referenceData'
import type { CoverageType, LossType, Policy, PolicySummary } from '@/types/api'
import { formatCurrency, formatDate, humanize, todayIso } from '@/utils/format'
import { rules } from '@/utils/validation'

const route = useRoute()
const router = useRouter()
const notify = useNotifyStore()
const reference = useReferenceDataStore()
const { fieldErrors, clear, handle } = useFieldErrors()

const form = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const policyOptions = ref<PolicySummary[]>([])
const policySearch = ref('')
const selectedPolicy = ref<PolicySummary | null>(null)
const policyId = computed(() => selectedPolicy.value?.id ?? null)
const policy = ref<Policy | null>(null)
const coverageType = ref<CoverageType | null>(null)
const lossType = ref<LossType | null>(null)
const lossDate = ref(todayIso())
const description = ref('')
const claimedAmount = ref<number | null>(null)
const saving = ref(false)

const coverageOptions = computed(() =>
  (policy.value?.coverages ?? []).map((c) => ({
    title: `${humanize(c.type)} — limit ${formatCurrency(c.limit, true)}, deductible ${formatCurrency(c.deductible, true)}`,
    value: c.type,
  })),
)

async function searchPolicies(term: string): Promise<void> {
  policyOptions.value = (await policiesApi.list({ search: term || undefined, status: 'Active', pageSize: 15 })).items
}

let timer: ReturnType<typeof setTimeout> | undefined
watch(policySearch, (term) => {
  clearTimeout(timer)
  timer = setTimeout(() => void searchPolicies(term), 250)
})

watch(policyId, async (id) => {
  policy.value = null
  coverageType.value = null
  if (id) policy.value = await policiesApi.get(id)
})

async function submit(): Promise<void> {
  const result = await form.value?.validate()
  if (!result?.valid || !policyId.value || !coverageType.value || !lossType.value || claimedAmount.value === null)
    return
  saving.value = true
  clear()
  try {
    const claim = await claimsApi.report({
      policyId: policyId.value,
      coverageType: coverageType.value,
      lossType: lossType.value,
      lossDate: lossDate.value,
      description: description.value,
      claimedAmount: Number(claimedAmount.value),
    })
    notify.success(`Claim ${claim.claimNumber} reported`)
    await router.push(`/claims/${claim.id}`)
  } catch (err) {
    handle(err)
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  try {
    await Promise.all([reference.load(), searchPolicies('')])
    const preselected = route.query.policyId
    if (typeof preselected === 'string') {
      const p = await policiesApi.get(preselected)
      if (!policyOptions.value.some((o) => o.id === p.id)) policyOptions.value.unshift(p)
      selectedPolicy.value = p
    }
  } catch (err) {
    notify.error(err)
  }
})
</script>

<template>
  <PageHeader title="Report a claim" subtitle="First notice of loss (FNOL)" back-to="/claims" />

  <v-row>
    <v-col cols="12" lg="8">
      <v-card variant="flat" border>
        <v-form ref="form" @submit.prevent="submit">
          <v-card-text>
            <v-row dense>
              <v-col cols="12">
                <v-autocomplete
                  v-model="selectedPolicy"
                  v-model:search="policySearch"
                  :items="policyOptions"
                  item-value="id"
                  return-object
                  :item-title="(p: PolicySummary) => `${p.policyNumber} · ${p.customerName}`"
                  label="Active policy"
                  no-filter
                  :rules="[rules.required('Policy')]"
                  :error-messages="fieldErrors.policyId"
                />
              </v-col>
              <v-col cols="12">
                <v-select
                  v-model="coverageType"
                  :items="coverageOptions"
                  label="Coverage"
                  :disabled="!policy"
                  :rules="[rules.required('Coverage')]"
                  :error-messages="fieldErrors.coverageType"
                />
              </v-col>
              <v-col cols="12" sm="6">
                <v-select
                  v-model="lossType"
                  :items="reference.data?.lossTypes ?? []"
                  :item-title="humanize"
                  label="Type of loss"
                  :rules="[rules.required('Loss type')]"
                />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="lossDate"
                  type="date"
                  label="Date of loss"
                  :max="todayIso()"
                  :min="policy?.effectiveDate"
                  :rules="[rules.required('Loss date')]"
                  :error-messages="fieldErrors.lossDate"
                />
              </v-col>
              <v-col cols="12">
                <v-textarea
                  v-model="description"
                  label="What happened?"
                  rows="4"
                  counter="4000"
                  :rules="[rules.required('Description'), rules.minLength(10)]"
                  :error-messages="fieldErrors.description"
                />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model.number="claimedAmount"
                  type="number"
                  label="Estimated loss amount"
                  prefix="$"
                  :rules="[rules.positive('Amount')]"
                  :error-messages="fieldErrors.claimedAmount"
                />
              </v-col>
            </v-row>
          </v-card-text>
          <v-card-actions class="pa-4">
            <v-spacer />
            <v-btn variant="text" to="/claims">Cancel</v-btn>
            <v-btn color="primary" variant="flat" type="submit" :loading="saving">Submit claim</v-btn>
          </v-card-actions>
        </v-form>
      </v-card>
    </v-col>
    <v-col cols="12" lg="4">
      <v-card v-if="policy" variant="tonal" color="primary" title="Policy in force">
        <v-card-text>
          <div class="font-weight-medium">{{ policy.policyNumber }} · {{ policy.productLine }}</div>
          <div>{{ policy.customerName }}</div>
          <div>{{ formatDate(policy.effectiveDate) }} – {{ formatDate(policy.expirationDate) }}</div>
          <div v-if="policy.vehicle" class="mt-2">
            {{ policy.vehicle.year }} {{ policy.vehicle.make }} {{ policy.vehicle.model }}
          </div>
          <div v-if="policy.property" class="mt-2">
            {{ policy.property.address.line1 }}, {{ policy.property.address.city }}
          </div>
        </v-card-text>
      </v-card>
    </v-col>
  </v-row>
</template>
