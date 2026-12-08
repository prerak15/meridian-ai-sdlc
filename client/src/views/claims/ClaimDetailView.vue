<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { claimsApi } from '@/api'
import KeyValue from '@/components/KeyValue.vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusChip from '@/components/StatusChip.vue'
import { useFieldErrors } from '@/composables/useFieldErrors'
import { useAuthStore } from '@/stores/auth'
import { useNotifyStore } from '@/stores/notify'
import { useReferenceDataStore } from '@/stores/referenceData'
import type { Claim } from '@/types/api'
import { formatCurrency, formatDate, formatDateTime, humanize } from '@/utils/format'
import { rules } from '@/utils/validation'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const notify = useNotifyStore()
const reference = useReferenceDataStore()

const claim = ref<Claim | null>(null)
const loading = ref(true)
const busy = ref(false)
const dialog = ref<'assign' | 'approve' | 'deny' | 'reserve' | null>(null)
const adjuster = ref<string | null>(null)
const assessedLoss = ref<number | null>(null)
const approvalNote = ref('')
const denialReason = ref('')
const newNote = ref('')
const reserveAmount = ref<number | null>(null)
const reserveReason = ref('')
const { fieldErrors, clear: clearFieldErrors, handle: handleReserveError } = useFieldErrors()

const RESERVE_REASON_MAX = 1000
const reservableStatuses = ['Submitted', 'UnderReview', 'Approved']
const canSetReserve = computed(
  () => !!claim.value && auth.can('handleClaims') && reservableStatuses.includes(claim.value.status),
)
const reserveLimitMessage = computed(
  () => `Reserve cannot be more than the ${formatCurrency(claim.value?.coverageLimit)} coverage limit`,
)
const reserveValid = computed(() => {
  const amount = reserveAmount.value
  const reason = reserveReason.value
  return (
    typeof amount === 'number' &&
    amount >= 0 &&
    amount <= (claim.value?.coverageLimit ?? 0) &&
    reason.trim() !== '' &&
    reason.length <= RESERVE_REASON_MAX
  )
})

const authorityLimit = computed(() => reference.data?.adjusterAuthorityLimit ?? 25_000)
const projectedSettlement = computed(() => {
  if (!claim.value || !assessedLoss.value) return 0
  return Math.min(Math.max(assessedLoss.value - claim.value.deductible, 0), claim.value.coverageLimit)
})
const needsManager = computed(
  () => projectedSettlement.value > authorityLimit.value && !auth.can('approveAboveAuthority'),
)

const steps = ['Submitted', 'UnderReview', 'Approved', 'Paid', 'Closed'] as const
const currentStep = computed(() => {
  const s = claim.value?.status
  if (s === 'Denied') return 2
  return Math.max(steps.indexOf(s as (typeof steps)[number]), 0)
})

async function load(): Promise<void> {
  loading.value = true
  try {
    const [c] = await Promise.all([claimsApi.get(props.id), reference.load()])
    claim.value = c
  } catch (err) {
    notify.error(err)
  } finally {
    loading.value = false
  }
}

async function run(action: () => Promise<Claim>, message: string): Promise<void> {
  busy.value = true
  try {
    claim.value = await action()
    dialog.value = null
    notify.success(message)
  } catch (err) {
    notify.error(err)
  } finally {
    busy.value = false
  }
}

function openAssign(): void {
  adjuster.value = claim.value?.assignedAdjuster ?? auth.user?.userName ?? null
  dialog.value = 'assign'
}

function openApprove(): void {
  assessedLoss.value = claim.value?.claimedAmount ?? null
  approvalNote.value = ''
  dialog.value = 'approve'
}

function openReserve(): void {
  reserveAmount.value = claim.value?.currentReserve ?? null
  reserveReason.value = ''
  clearFieldErrors()
  dialog.value = 'reserve'
}

async function setReserve(): Promise<void> {
  busy.value = true
  clearFieldErrors()
  try {
    claim.value = await claimsApi.setReserve(props.id, Number(reserveAmount.value), reserveReason.value)
    dialog.value = null
    notify.success(`Reserve set to ${formatCurrency(claim.value.currentReserve)}`)
  } catch (err) {
    handleReserveError(err)
  } finally {
    busy.value = false
  }
}

const assign = () => run(() => claimsApi.assign(props.id, adjuster.value ?? ''), `Assigned to ${adjuster.value}`)
const approve = () =>
  run(() => claimsApi.approve(props.id, Number(assessedLoss.value), approvalNote.value || undefined), 'Claim approved')
const deny = () => run(() => claimsApi.deny(props.id, denialReason.value), 'Claim denied')
const pay = () => run(() => claimsApi.pay(props.id), 'Payment recorded')
const close = () => run(() => claimsApi.close(props.id), 'Claim closed')

async function addNote(): Promise<void> {
  if (!newNote.value.trim() || !claim.value) return
  busy.value = true
  try {
    const note = await claimsApi.addNote(props.id, newNote.value)
    claim.value.notes.unshift(note)
    newNote.value = ''
  } catch (err) {
    notify.error(err)
  } finally {
    busy.value = false
  }
}

onMounted(load)
</script>

<template>
  <v-skeleton-loader v-if="loading && !claim" type="article, list-item-three-line@3" />
  <template v-else-if="claim">
    <PageHeader
      :title="claim.claimNumber"
      :subtitle="`${humanize(claim.lossType)} · ${claim.policyholderName}`"
      back-to="/claims"
    >
      <template #actions>
        <StatusChip :status="claim.status" kind="claim" class="align-self-center" />
        <template v-if="auth.can('handleClaims')">
          <v-btn
            v-if="['Submitted', 'UnderReview'].includes(claim.status)"
            variant="tonal"
            prepend-icon="mdi-account-arrow-right-outline"
            @click="openAssign"
          >
            {{ claim.assignedAdjuster ? 'Reassign' : 'Assign' }}
          </v-btn>
          <v-btn
            v-if="claim.status === 'UnderReview'"
            color="success"
            prepend-icon="mdi-check"
            data-testid="approve-claim"
            @click="openApprove"
            >Approve</v-btn
          >
          <v-btn
            v-if="claim.status === 'UnderReview'"
            color="error"
            variant="tonal"
            prepend-icon="mdi-close"
            @click="dialog = 'deny'"
            >Deny</v-btn
          >
          <v-btn
            v-if="claim.status === 'Approved'"
            color="primary"
            prepend-icon="mdi-cash-fast"
            :loading="busy"
            @click="pay"
            >Record payment</v-btn
          >
          <v-btn
            v-if="['Paid', 'Denied'].includes(claim.status)"
            variant="tonal"
            prepend-icon="mdi-archive-outline"
            :loading="busy"
            @click="close"
            >Close claim</v-btn
          >
          <v-btn
            v-if="canSetReserve"
            variant="tonal"
            prepend-icon="mdi-scale-balance"
            data-testid="set-reserve"
            @click="openReserve"
            >{{ claim.currentReserve === null ? 'Set reserve' : 'Adjust reserve' }}</v-btn
          >
        </template>
      </template>
    </PageHeader>

    <v-card variant="flat" border class="mb-4 pa-2">
      <div class="d-flex flex-wrap justify-space-between px-2">
        <div v-for="(s, i) in steps" :key="s" class="d-flex align-center ga-2 py-2">
          <v-avatar
            size="28"
            :color="claim.status === 'Denied' && i === 2 ? 'error' : i <= currentStep ? 'primary' : 'grey-lighten-2'"
            class="text-label-large"
          >
            <v-icon v-if="claim.status === 'Denied' && i === 2" icon="mdi-close" size="16" />
            <template v-else>{{ i + 1 }}</template>
          </v-avatar>
          <span :class="i <= currentStep ? 'font-weight-medium' : 'text-medium-emphasis'">
            {{ claim.status === 'Denied' && i === 2 ? 'Denied' : humanize(s) }}
          </span>
        </div>
      </div>
    </v-card>

    <v-row>
      <v-col cols="12" md="5">
        <v-card variant="flat" border title="Loss details" class="mb-4">
          <v-card-text>
            <KeyValue label="Policy">
              <router-link :to="`/policies/${claim.policyId}`" class="mono">{{ claim.policyNumber }}</router-link>
            </KeyValue>
            <KeyValue label="Coverage" :value="humanize(claim.coverageType)" />
            <KeyValue label="Date of loss" :value="formatDate(claim.lossDate)" />
            <KeyValue label="Reported" :value="formatDateTime(claim.reportedAt)" />
            <KeyValue label="Description" :value="claim.description" />
          </v-card-text>
        </v-card>
        <v-card variant="flat" border title="Financials">
          <v-card-text>
            <v-row dense>
              <v-col cols="6"><KeyValue label="Claimed" :value="formatCurrency(claim.claimedAmount)" /></v-col>
              <v-col cols="6"
                ><KeyValue label="Coverage limit" :value="formatCurrency(claim.coverageLimit, true)"
              /></v-col>
              <v-col cols="6"><KeyValue label="Deductible" :value="formatCurrency(claim.deductible, true)" /></v-col>
              <v-col cols="6"
                ><KeyValue label="Approved settlement" :value="formatCurrency(claim.approvedAmount)"
              /></v-col>
              <v-col cols="6"><KeyValue label="Paid" :value="formatCurrency(claim.paidAmount)" /></v-col>
              <v-col cols="6"><KeyValue label="Adjuster" :value="claim.assignedAdjuster ?? 'Unassigned'" /></v-col>
              <v-col cols="6"
                ><KeyValue
                  label="Reserve"
                  :value="claim.currentReserve === null ? 'No reserve set' : formatCurrency(claim.currentReserve)"
                  data-testid="current-reserve"
              /></v-col>
            </v-row>
            <v-alert v-if="claim.denialReason" type="error" variant="tonal" density="compact" class="mt-2">{{
              claim.denialReason
            }}</v-alert>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="7">
        <v-card variant="flat" border title="Reserve history" class="mb-4" data-testid="reserve-history">
          <v-card-text>
            <p v-if="claim.reserveHistory.length === 0" class="text-body-medium text-medium-emphasis">
              No reserve has been set on this claim.
            </p>
            <v-table v-else density="compact">
              <thead>
                <tr>
                  <th>Date</th>
                  <th class="text-end">Amount</th>
                  <th>Reason</th>
                  <th>Set by</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entry in claim.reserveHistory" :key="entry.id" data-testid="reserve-history-row">
                  <td class="text-no-wrap">{{ formatDateTime(entry.setAt) }}</td>
                  <td class="text-end text-no-wrap">{{ formatCurrency(entry.amount) }}</td>
                  <td>
                    {{ entry.reason }}
                    <v-chip v-if="entry.kind !== 'Manual'" size="x-small" variant="outlined" class="ml-1"
                      >Automatic</v-chip
                    >
                  </td>
                  <td>{{ entry.setBy }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-card-text>
        </v-card>
        <v-card variant="flat" border title="Activity & notes">
          <v-card-text>
            <div v-if="claim.status !== 'Closed' && auth.can('reportClaims')" class="d-flex ga-2 mb-4">
              <v-text-field
                v-model="newNote"
                label="Add a note"
                hide-details
                density="compact"
                @keyup.enter="addNote"
              />
              <v-btn color="primary" variant="tonal" :loading="busy" :disabled="!newNote.trim()" @click="addNote"
                >Add</v-btn
              >
            </div>
            <v-timeline side="end" density="compact" truncate-line="both">
              <v-timeline-item v-for="note in claim.notes" :key="note.id" dot-color="primary" size="x-small">
                <div class="text-body-medium">{{ note.text }}</div>
                <div class="text-body-small text-medium-emphasis">
                  {{ note.author }} · {{ formatDateTime(note.createdAt) }}
                </div>
              </v-timeline-item>
            </v-timeline>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog :model-value="dialog === 'assign'" max-width="420" @update:model-value="dialog = null">
      <v-card title="Assign adjuster">
        <v-card-text>
          <v-select v-model="adjuster" :items="reference.data?.adjusters ?? []" label="Adjuster" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialog = null">Cancel</v-btn>
          <v-btn color="primary" variant="flat" :loading="busy" :disabled="!adjuster" @click="assign">Assign</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="dialog === 'approve'" max-width="480" @update:model-value="dialog = null">
      <v-card title="Approve settlement">
        <v-card-text>
          <v-text-field
            v-model.number="assessedLoss"
            type="number"
            prefix="$"
            label="Assessed loss"
            :rules="[rules.positive('Assessed loss')]"
          />
          <v-text-field v-model="approvalNote" label="Note (optional)" />
          <div class="d-flex justify-space-between text-body-medium">
            <span>Less deductible</span><span>−{{ formatCurrency(claim.deductible) }}</span>
          </div>
          <div class="d-flex justify-space-between text-title-medium font-weight-bold mt-1">
            <span>Settlement</span
            ><span data-testid="projected-settlement">{{ formatCurrency(projectedSettlement) }}</span>
          </div>
          <v-alert v-if="needsManager" type="warning" variant="tonal" density="compact" class="mt-3">
            Settlements above {{ formatCurrency(authorityLimit, true) }} require a Claims Manager.
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialog = null">Cancel</v-btn>
          <v-btn
            color="success"
            variant="flat"
            :loading="busy"
            :disabled="!assessedLoss || projectedSettlement <= 0 || needsManager"
            @click="approve"
          >
            Approve
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="dialog === 'deny'" max-width="480" @update:model-value="dialog = null">
      <v-card title="Deny claim">
        <v-card-text>
          <v-textarea
            v-model="denialReason"
            label="Reason for denial"
            rows="3"
            :rules="[rules.required('Reason'), rules.minLength(10)]"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialog = null">Cancel</v-btn>
          <v-btn color="error" variant="flat" :loading="busy" :disabled="denialReason.trim().length < 10" @click="deny"
            >Deny claim</v-btn
          >
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="dialog === 'reserve'" max-width="480" @update:model-value="dialog = null">
      <v-card title="Set reserve">
        <v-card-text>
          <v-text-field
            v-model.number="reserveAmount"
            type="number"
            prefix="$"
            label="Reserve amount"
            :hint="`Up to the ${formatCurrency(claim.coverageLimit)} coverage limit`"
            persistent-hint
            class="mb-2"
            :rules="[
              rules.required('Reserve amount'),
              rules.notNegative('Reserve amount'),
              rules.max(claim.coverageLimit, reserveLimitMessage),
            ]"
            :error-messages="fieldErrors.amount"
          />
          <v-textarea
            v-model="reserveReason"
            label="Reason"
            rows="3"
            :counter="RESERVE_REASON_MAX"
            hint="Explain what changed. Don't include personal details."
            persistent-hint
            :rules="[rules.required('Reason'), rules.maxLength(RESERVE_REASON_MAX)]"
            :error-messages="fieldErrors.reason"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialog = null">Cancel</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :loading="busy"
            :disabled="!reserveValid"
            data-testid="confirm-reserve"
            @click="setReserve"
            >Set reserve</v-btn
          >
        </v-card-actions>
      </v-card>
    </v-dialog>
  </template>
</template>
