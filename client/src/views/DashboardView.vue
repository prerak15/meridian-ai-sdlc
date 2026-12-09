<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { claimsApi, dashboardApi } from '@/api'
import KpiCard from '@/components/KpiCard.vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusChip from '@/components/StatusChip.vue'
import { useAuthStore } from '@/stores/auth'
import { useNotifyStore } from '@/stores/notify'
import type { ClaimSummary, DashboardSummary } from '@/types/api'
import { formatCurrency, formatDate, formatPercent, humanize } from '@/utils/format'
import { claimStatusColor } from '@/utils/status'

const auth = useAuthStore()
const notify = useNotifyStore()
const router = useRouter()
const summary = ref<DashboardSummary | null>(null)
const recentClaims = ref<ClaimSummary[]>([])
const loading = ref(true)

const totalClaims = computed(() => summary.value?.claimsByStatus.reduce((s, c) => s + c.count, 0) ?? 0)
const totalPolicies = computed(() => summary.value?.policiesByProductLine.reduce((s, c) => s + c.count, 0) ?? 0)

const claimHeaders = [
  { title: 'Claim', key: 'claimNumber' },
  { title: 'Policyholder', key: 'policyholderName' },
  { title: 'Loss', key: 'lossType' },
  { title: 'Loss date', key: 'lossDate' },
  { title: 'Claimed', key: 'claimedAmount', align: 'end' as const },
  { title: 'Status', key: 'status' },
]

onMounted(async () => {
  try {
    const [s, claims] = await Promise.all([dashboardApi.summary(), claimsApi.list({ page: 1, pageSize: 6 })])
    summary.value = s
    recentClaims.value = claims.items
  } catch (err) {
    notify.error(err)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <PageHeader
    :title="`Welcome back, ${auth.user?.displayName.split(' ')[0] ?? ''}`"
    subtitle="Book of business at a glance"
  >
    <template #actions>
      <v-btn v-if="auth.can('quotePolicies')" color="primary" prepend-icon="mdi-plus" to="/policies/new"
        >New quote</v-btn
      >
      <v-btn v-if="auth.can('reportClaims')" variant="tonal" prepend-icon="mdi-alarm-light-outline" to="/claims/new">
        Report claim
      </v-btn>
    </template>
  </PageHeader>

  <v-skeleton-loader v-if="loading" type="card@4" />
  <template v-else-if="summary">
    <v-row>
      <v-col cols="12" sm="6" md="4" lg>
        <KpiCard
          label="Active policies"
          :value="summary.activePolicies"
          icon="mdi-file-check-outline"
          :hint="`${summary.openQuotes} open quotes`"
        />
      </v-col>
      <v-col cols="12" sm="6" md="4" lg>
        <KpiCard
          label="Gross written premium"
          :value="formatCurrency(summary.grossWrittenPremium, true)"
          icon="mdi-cash-multiple"
          color="secondary"
        />
      </v-col>
      <v-col cols="12" sm="6" md="4" lg>
        <KpiCard label="Open claims" :value="summary.openClaims" icon="mdi-shield-alert-outline" color="warning" />
      </v-col>
      <v-col cols="12" sm="6" md="4" lg>
        <KpiCard
          label="Loss ratio (paid)"
          :value="formatPercent(summary.lossRatio)"
          icon="mdi-chart-line"
          :color="summary.lossRatio > 0.7 ? 'error' : 'success'"
          :hint="`${formatCurrency(summary.paidLosses, true)} paid losses`"
        />
      </v-col>
      <v-col cols="12" sm="6" md="4" lg>
        <KpiCard
          label="Outstanding reserves"
          :value="formatCurrency(summary.outstandingReserves)"
          icon="mdi-scale-balance"
          color="secondary"
          hint="Across open claims"
          data-testid="kpi-outstanding-reserves"
        />
      </v-col>
    </v-row>

    <v-row class="mt-2">
      <v-col cols="12" md="4">
        <v-card variant="flat" border class="h-100">
          <v-card-title class="text-title-medium">Policies by line</v-card-title>
          <v-card-text>
            <div v-for="p in summary.policiesByProductLine" :key="p.key" class="mb-4">
              <div class="d-flex justify-space-between text-body-medium mb-1">
                <span>{{ p.key }}</span><span class="font-weight-medium">{{ p.count }}</span>
              </div>
              <v-progress-linear
                :model-value="(p.count / Math.max(totalPolicies, 1)) * 100"
                color="primary"
                height="8"
                rounded
              />
            </div>
          </v-card-text>
          <v-card-title class="text-title-medium">Claims by status</v-card-title>
          <v-card-text>
            <div v-for="c in summary.claimsByStatus" :key="c.key" class="mb-3">
              <div class="d-flex justify-space-between text-body-medium mb-1">
                <span>{{ humanize(c.key) }}</span><span class="font-weight-medium">{{ c.count }}</span>
              </div>
              <v-progress-linear
                :model-value="(c.count / Math.max(totalClaims, 1)) * 100"
                :color="claimStatusColor[c.key as keyof typeof claimStatusColor]"
                height="8"
                rounded
              />
            </div>
          </v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="8">
        <v-card variant="flat" border class="h-100">
          <v-card-title class="d-flex align-center text-title-medium">
            Recent claims
            <v-spacer />
            <v-btn variant="text" size="small" to="/claims" append-icon="mdi-arrow-right">View all</v-btn>
          </v-card-title>
          <v-data-table
            :headers="claimHeaders"
            :items="recentClaims"
            density="comfortable"
            hide-default-footer
            class="clickable-rows"
            @click:row="(_e: Event, { item }: { item: ClaimSummary }) => router.push(`/claims/${item.id}`)"
          >
            <template #[`item.claimNumber`]="{ item }"
              ><span class="mono">{{ item.claimNumber }}</span></template
            >
            <template #[`item.lossType`]="{ item }">{{ humanize(item.lossType) }}</template>
            <template #[`item.lossDate`]="{ item }"
              ><span class="text-no-wrap">{{ formatDate(item.lossDate) }}</span></template
            >
            <template #[`item.claimedAmount`]="{ item }">{{ formatCurrency(item.claimedAmount) }}</template>
            <template #[`item.status`]="{ item }"><StatusChip :status="item.status" kind="claim" /></template>
          </v-data-table>
        </v-card>
      </v-col>
    </v-row>
  </template>
</template>
