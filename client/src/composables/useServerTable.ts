import { ref, watch, type Ref } from 'vue'
import type { PagedResult } from '@/types/api'
import { useNotifyStore } from '@/stores/notify'

export interface TableOptions {
  page: number
  itemsPerPage: number
}

/**
 * State + loader for a <v-data-table-server>. Re-fetches when filters change (debounced) or the page changes.
 * Usage: const t = useServerTable((page, pageSize) => api.list({ page, pageSize, ...filters.value }), filters)
 */
export function useServerTable<T>(
  fetcher: (page: number, pageSize: number) => Promise<PagedResult<T>>,
  filters?: Ref<unknown>,
  debounceMs = 300,
) {
  const notify = useNotifyStore()
  const items = ref<T[]>([]) as Ref<T[]>
  const total = ref(0)
  const loading = ref(false)
  const options = ref<TableOptions>({ page: 1, itemsPerPage: 20 })
  let requestId = 0

  async function load(): Promise<void> {
    const current = ++requestId
    loading.value = true
    try {
      const result = await fetcher(options.value.page, options.value.itemsPerPage)
      if (current !== requestId) return // a newer request superseded this one
      items.value = result.items
      total.value = result.totalCount
    } catch (err) {
      notify.error(err)
    } finally {
      if (current === requestId) loading.value = false
    }
  }

  function onOptions(next: TableOptions): void {
    options.value = { page: next.page, itemsPerPage: next.itemsPerPage }
    void load()
  }

  if (filters) {
    let timer: ReturnType<typeof setTimeout> | undefined
    watch(
      filters,
      () => {
        clearTimeout(timer)
        timer = setTimeout(() => {
          options.value.page = 1
          void load()
        }, debounceMs)
      },
      { deep: true },
    )
  }

  return { items, total, loading, options, load, onOptions }
}
