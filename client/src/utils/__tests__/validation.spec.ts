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

  it('rejects negative numbers but allows zero', () => {
    expect(rules.notNegative('Reserve amount')(-0.01)).toBe('Reserve amount cannot be negative')
    expect(rules.notNegative('Reserve amount')(0)).toBe(true)
    expect(rules.notNegative('Reserve amount')(12.5)).toBe(true)
    expect(rules.notNegative('Reserve amount')('')).toBe(true)
  })

  it('rejects values above a limit, inclusive of the limit itself', () => {
    const max = rules.max(30_000, 'Too much')
    expect(max(30_000)).toBe(true)
    expect(max(30_000.01)).toBe('Too much')
    expect(max('')).toBe(true)
  })

  it('limits text length', () => {
    expect(rules.maxLength(5)('abcde')).toBe(true)
    expect(rules.maxLength(5)('abcdef')).toBe('Must be 5 characters or fewer')
    expect(rules.maxLength(5)('')).toBe(true)
  })

  it('validates US ZIP codes', () => {
    expect(rules.zip()('78701')).toBe(true)
    expect(rules.zip()('78701-1234')).toBe(true)
    expect(rules.zip()('7870')).not.toBe(true)
  })
})
