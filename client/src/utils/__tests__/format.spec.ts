import { describe, expect, it } from 'vitest'
import { addDaysIso, formatCurrency, formatDate, formatPercent, humanize } from '../format'

describe('format', () => {
  it('formats currency with and without cents', () => {
    expect(formatCurrency(1234.5)).toBe('$1,234.50')
    expect(formatCurrency(1234.5, true)).toBe('$1,235')
    expect(formatCurrency(null)).toBe('—')
  })

  it('formats ISO date-only values without timezone drift', () => {
    expect(formatDate('2026-01-01')).toBe('Jan 1, 2026')
    expect(formatDate(null)).toBe('—')
  })

  it('humanizes PascalCase enum values', () => {
    expect(humanize('BodilyInjuryLiability')).toBe('Bodily Injury Liability')
    expect(humanize('UnderReview')).toBe('Under Review')
  })

  it('formats ratios as percentages', () => {
    expect(formatPercent(0.2525)).toBe('25.3%')
  })

  it('adds days across month boundaries', () => {
    expect(addDaysIso('2026-01-31', 1)).toBe('2026-02-01')
  })
})
