import { defineStore } from 'pinia'
import { ref } from 'vue'
import { referenceApi } from '@/api'
import type { ProductLine, ReferenceData } from '@/types/api'

/** Lookup data loaded once per session. */
export const useReferenceDataStore = defineStore('referenceData', () => {
  const data = ref<ReferenceData | null>(null)
  let pending: Promise<ReferenceData> | null = null

  async function load(): Promise<ReferenceData> {
    if (data.value) return data.value
    pending ??= referenceApi.get().then((d) => (data.value = d))
    try {
      return await pending
    } finally {
      pending = null
    }
  }

  function product(line: ProductLine) {
    return data.value?.products.find((p) => p.productLine === line)
  }

  return { data, load, product }
})
