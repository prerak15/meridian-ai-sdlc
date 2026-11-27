import { defineStore } from 'pinia'
import { ref } from 'vue'
import { ApiError } from '@/api/http'

export interface Notification {
  id: number
  text: string
  color: 'success' | 'error' | 'info' | 'warning'
  timeout: number
}

let nextId = 1

export const useNotifyStore = defineStore('notify', () => {
  const queue = ref<Notification[]>([])

  function push(text: string, color: Notification['color'], timeout = 5000): void {
    queue.value.push({ id: nextId++, text, color, timeout })
  }

  const success = (text: string) => push(text, 'success', 3500)
  const info = (text: string) => push(text, 'info')

  /** Shows an error toast. Validation errors are expected to be rendered inline by the form instead. */
  function error(err: unknown, fallback = 'Something went wrong.'): void {
    if (err instanceof ApiError) {
      const suffix = err.status >= 500 && err.traceId ? ` (ref ${err.traceId.slice(0, 8)})` : ''
      push(`${err.message}${suffix}`, 'error', 8000)
    } else {
      push(err instanceof Error ? err.message : fallback, 'error', 8000)
    }
  }

  return { queue, success, info, error }
})
