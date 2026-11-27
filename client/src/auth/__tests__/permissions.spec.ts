import { describe, expect, it } from 'vitest'
import { hasPermission } from '../permissions'

describe('permissions', () => {
  it('lets underwriters issue policies but not agents', () => {
    expect(hasPermission(['Underwriter'], 'underwrite')).toBe(true)
    expect(hasPermission(['Agent'], 'underwrite')).toBe(false)
  })

  it('reserves above-authority approvals for claims managers and admins', () => {
    expect(hasPermission(['ClaimsAdjuster'], 'approveAboveAuthority')).toBe(false)
    expect(hasPermission(['ClaimsManager'], 'approveAboveAuthority')).toBe(true)
    expect(hasPermission(['Admin'], 'approveAboveAuthority')).toBe(true)
  })

  it('grants a permission when any role matches', () => {
    expect(hasPermission(['Agent', 'Admin'], 'administer')).toBe(true)
  })
})
