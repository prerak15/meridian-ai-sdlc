const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const currencyWhole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const dateFmt = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
const dateTimeFmt = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

export function formatCurrency(value: number | null | undefined, whole = false): string {
  if (value === null || value === undefined) return '—'
  return (whole ? currencyWhole : currency).format(value)
}

/** Formats an ISO date-only string (yyyy-MM-dd) without timezone shifting. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return value
  return dateFmt.format(new Date(Date.UTC(y, m - 1, d)))
}

export function formatDateTime(value: string | null | undefined): string {
  return value ? dateTimeFmt.format(new Date(value)) : '—'
}

export function formatPercent(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`
}

/** "BodilyInjuryLiability" → "Bodily Injury Liability" */
export function humanize(value: string | null | undefined): string {
  if (!value) return '—'
  return value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
}

/** Today's date as yyyy-MM-dd in UTC (the API's DateOnly convention). */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
