import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { claimsApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import type { Claim, ClaimReserve, Role } from '@/types/api'
import ClaimDetailView from '../ClaimDetailView.vue'

vi.mock('@/api', () => ({
  claimsApi: { get: vi.fn() },
  referenceApi: {
    get: vi.fn(() =>
      Promise.resolve({
        products: [],
        termMonths: [6, 12],
        lossTypes: [],
        cancellationReasons: [],
        constructionTypes: [],
        adjusters: ['adjuster'],
        adjusterAuthorityLimit: 25_000,
      }),
    ),
  },
}))

const vuetify = createVuetify({ components, directives })

function claim(overrides: Partial<Claim> = {}): Claim {
  return {
    id: 'c1',
    claimNumber: 'CLM-2026-000001',
    policyId: 'p1',
    policyNumber: 'POL-AU-2026-000001',
    policyholderName: 'Grace Hopper',
    coverageType: 'Collision',
    lossType: 'Collision',
    lossDate: '2026-12-01',
    reportedAt: '2026-12-02T10:00:00Z',
    description: 'Rear-ended at a red light.',
    claimedAmount: 5_000,
    coverageLimit: 30_000,
    deductible: 500,
    status: 'UnderReview',
    assignedAdjuster: 'adjuster',
    approvedAmount: null,
    paidAmount: null,
    paidAt: null,
    denialReason: null,
    closedAt: null,
    notes: [],
    currentReserve: null,
    reserveHistory: [],
    ...overrides,
  }
}

function reserve(overrides: Partial<ClaimReserve>): ClaimReserve {
  return {
    id: 'r1',
    amount: 1_000,
    reason: 'Initial estimate.',
    kind: 'Manual',
    setBy: 'adjuster',
    setAt: '2026-12-03T10:00:00Z',
    ...overrides,
  }
}

async function mountAs(role: Role, data: Claim) {
  vi.mocked(claimsApi.get).mockResolvedValue(data)
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().session = {
    token: 'token',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    user: { userName: 'someone', displayName: 'Some One', roles: [role] },
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:path(.*)*', component: { template: '<div />' } }],
  })
  const wrapper = mount(ClaimDetailView, { props: { id: data.id }, global: { plugins: [vuetify, pinia, router] } })
  await flushPromises()
  return wrapper
}

describe('ClaimDetailView reserves', () => {
  beforeEach(() => sessionStorage.clear())

  it('hides Set reserve for an agent', async () => {
    const wrapper = await mountAs('Agent', claim())

    expect(wrapper.find('[data-testid="set-reserve"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="current-reserve"]').exists()).toBe(true)
  })

  it('hides Set reserve on a paid claim as an adjuster', async () => {
    const wrapper = await mountAs('ClaimsAdjuster', claim({ status: 'Paid', approvedAmount: 1_500, paidAmount: 1_500 }))

    expect(wrapper.find('[data-testid="set-reserve"]').exists()).toBe(false)
  })

  it('shows Set reserve for an adjuster on an open claim, and Adjust reserve once one exists', async () => {
    const withoutReserve = await mountAs('ClaimsAdjuster', claim())
    expect(withoutReserve.get('[data-testid="set-reserve"]').text()).toBe('Set reserve')

    const withReserve = await mountAs(
      'ClaimsAdjuster',
      claim({ status: 'Approved', currentReserve: 1_000, reserveHistory: [reserve({})] }),
    )
    expect(withReserve.get('[data-testid="set-reserve"]').text()).toBe('Adjust reserve')
  })

  it('shows No reserve set when currentReserve is null, and the empty history text', async () => {
    const wrapper = await mountAs('Agent', claim())

    expect(wrapper.get('[data-testid="current-reserve"]').text()).toContain('No reserve set')
    expect(wrapper.get('[data-testid="reserve-history"]').text()).toContain('No reserve has been set on this claim.')
  })

  it('renders reserve history newest first with an Automatic label on release entries', async () => {
    const history = [
      reserve({
        id: 'r3',
        amount: 0,
        reason: 'Reserve released: claim denied.',
        kind: 'ReleasedOnDenial',
        setBy: 'manager',
        setAt: '2026-12-05T10:00:00Z',
      }),
      reserve({ id: 'r2', amount: 2_000, reason: 'Repair quote received.', setAt: '2026-12-04T10:00:00Z' }),
      reserve({ id: 'r1', amount: 1_234.56, reason: 'Initial estimate.', setAt: '2026-12-03T10:00:00Z' }),
    ]
    const wrapper = await mountAs('Agent', claim({ status: 'Denied', currentReserve: 0, reserveHistory: history }))

    expect(wrapper.get('[data-testid="current-reserve"]').text()).toContain('$0.00')
    const rows = wrapper.findAll('[data-testid="reserve-history-row"]')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.text()).toContain('$0.00')
    expect(rows[0]!.text()).toContain('Reserve released: claim denied.')
    expect(rows[0]!.text()).toContain('Automatic')
    expect(rows[0]!.text()).toContain('manager')
    expect(rows[1]!.text()).toContain('$2,000.00')
    expect(rows[1]!.text()).not.toContain('Automatic')
    expect(rows[2]!.text()).toContain('$1,234.56')
    expect(rows[2]!.text()).toContain('Initial estimate.')
  })
})
