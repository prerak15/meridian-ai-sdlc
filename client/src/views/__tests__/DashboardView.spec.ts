import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { useAuthStore } from '@/stores/auth'
import type { DashboardSummary } from '@/types/api'
import DashboardView from '../DashboardView.vue'

const summary: DashboardSummary = {
  totalCustomers: 3,
  activePolicies: 5,
  openQuotes: 2,
  openClaims: 3,
  grossWrittenPremium: 12_000,
  paidLosses: 4_350,
  lossRatio: 0.3625,
  outstandingReserves: 1234.5,
  policiesByProductLine: [{ key: 'Auto', count: 5 }],
  claimsByStatus: [{ key: 'Submitted', count: 3 }],
}

vi.mock('@/api', () => ({
  dashboardApi: { summary: vi.fn(() => Promise.resolve(summary)) },
  claimsApi: { list: vi.fn(() => Promise.resolve({ items: [], page: 1, pageSize: 6, totalCount: 0 })) },
}))

const vuetify = createVuetify({ components, directives })

function mountView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().session = {
    token: 'token',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    user: { userName: 'agent', displayName: 'Alex Agent', roles: ['Agent'] },
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:path(.*)*', component: { template: '<div />' } }],
  })
  return mount(DashboardView, { global: { plugins: [vuetify, pinia, router] } })
}

describe('DashboardView', () => {
  beforeEach(() => sessionStorage.clear())

  it('renders outstanding reserves to the cent', async () => {
    const wrapper = mountView()
    await flushPromises()

    const card = wrapper.get('[data-testid="kpi-outstanding-reserves"]')
    expect(card.text()).toContain('Outstanding reserves')
    expect(card.text()).toContain('$1,234.50')
    expect(card.text()).toContain('Across open claims')
  })
})
