import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import StatusChip from '../StatusChip.vue'

const vuetify = createVuetify({ components })

describe('StatusChip', () => {
  it('renders a humanized claim status', () => {
    const wrapper = mount(StatusChip, {
      props: { status: 'UnderReview', kind: 'claim' },
      global: { plugins: [vuetify] },
    })
    expect(wrapper.get('[data-testid="status-chip"]').text()).toBe('Under Review')
  })

  it('uses the success colour for active policies', () => {
    const wrapper = mount(StatusChip, { props: { status: 'Active', kind: 'policy' }, global: { plugins: [vuetify] } })
    expect(wrapper.get('[data-testid="status-chip"]').classes()).toContain('text-success')
  })
})
