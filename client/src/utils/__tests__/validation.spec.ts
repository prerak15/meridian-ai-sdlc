import { describe, expect, it } from 'vitest'
import { rules } from '../validation'

describe('validation rules', () => {
  it('requires a value', () => {
    expect(rules.required('Name')('')).toBe('Name is required')
    expect(rules.required('Name')('Ann')).toBe(true)
    expect(rules.required('Customer')({ id: '1' })).toBe(true)
    expect(rules.required('Customer')(null)).toBe('Customer is required')
  })

  it('validates VINs (17 chars, no I/O/Q)', () => {
    expect(rules.vin()('1HGCM82633A004352')).toBe(true)
    expect(rules.vin()('1HGCM82633A00435I')).not.toBe(true)
    expect(rules.vin()('SHORT')).not.toBe(true)
  })

  it('validates US ZIP codes', () => {
    expect(rules.zip()('78701')).toBe(true)
    expect(rules.zip()('78701-1234')).toBe(true)
    expect(rules.zip()('7870')).not.toBe(true)
  })
})
