import { ref } from 'vue'
import { ApiError } from '@/api/http'
import { useNotifyStore } from '@/stores/notify'

/**
 * Maps server-side validation errors (problem details `errors`, camelCase paths) onto form fields.
 * Template: :error-messages="fieldErrors['address.postalCode']"
 */
export function useFieldErrors() {
  const fieldErrors = ref<Record<string, string[]>>({})
  const notify = useNotifyStore()

  function clear(): void {
    fieldErrors.value = {}
  }

  /** Returns true if the error was a validation error rendered inline. */
  function handle(err: unknown): boolean {
    if (err instanceof ApiError && err.isValidation) {
      fieldErrors.value = err.fieldErrors
      notify.error(new Error('Please correct the highlighted fields.'))
      return true
    }
    notify.error(err)
    return false
  }

  return { fieldErrors, clear, handle }
}
