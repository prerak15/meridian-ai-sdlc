/** Vuetify validation rules. Server-side validation is authoritative; these give fast feedback. */
type Rule = (v: unknown) => true | string

const str = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '')

export const rules = {
  required:
    (label = 'This field'): Rule =>
    (v) =>
      (v !== null && v !== undefined && (typeof v === 'object' || str(v).trim() !== '')) || `${label} is required`,
  email: (): Rule => (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(v)) || 'Enter a valid email address',
  zip: (): Rule => (v) => !v || /^\d{5}(-\d{4})?$/.test(str(v)) || 'Enter a valid ZIP code',
  state: (): Rule => (v) => !v || /^[A-Za-z]{2}$/.test(str(v)) || 'Use the 2-letter state code',
  vin: (): Rule => (v) => !v || /^[A-HJ-NPR-Z0-9]{17}$/i.test(str(v)) || 'VIN must be 17 characters (no I, O or Q)',
  positive:
    (label = 'Value'): Rule =>
    (v) =>
      (v !== '' && v !== null && Number(v) > 0) || `${label} must be greater than zero`,
  notNegative:
    (label = 'Value'): Rule =>
    (v) =>
      v === '' || v === null || v === undefined || Number(v) >= 0 || `${label} cannot be negative`,
  max:
    (limit: number, message: string): Rule =>
    (v) =>
      v === '' || v === null || v === undefined || Number(v) <= limit || message,
  minLength:
    (n: number): Rule =>
    (v) =>
      !v || str(v).trim().length >= n || `Must be at least ${n} characters`,
  maxLength:
    (n: number): Rule =>
    (v) =>
      !v || str(v).length <= n || `Must be ${n} characters or fewer`,
}
