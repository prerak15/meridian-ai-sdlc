<script setup lang="ts">
import { ref } from 'vue'
import { auditApi } from '@/api'
import PageHeader from '@/components/PageHeader.vue'
import { useServerTable } from '@/composables/useServerTable'
import type { AuditEntry } from '@/types/api'
import { formatDateTime } from '@/utils/format'

const filters = ref<{ entityName: string | null; entityId: string }>({ entityName: null, entityId: '' })

const table = useServerTable<AuditEntry>(
  (page, pageSize) =>
    auditApi.list({
      page,
      pageSize,
      entityName: filters.value.entityName ?? undefined,
      entityId: filters.value.entityId || undefined,
    }),
  filters,
)

const headers = [
  { title: 'When', key: 'timestamp', sortable: false },
  { title: 'User', key: 'userName', sortable: false },
  { title: 'Entity', key: 'entityName', sortable: false },
  { title: 'Action', key: 'action', sortable: false },
  { title: 'Entity id', key: 'entityId', sortable: false },
  { title: '', key: 'data-table-expand' },
]

function pretty(json: string | null): string {
  if (!json) return '(no changes recorded)'
  try {
    return JSON.stringify(JSON.parse(json), null, 2)
  } catch {
    return json
  }
}
</script>

<template>
  <PageHeader title="Audit log" subtitle="Immutable record of every change to customers, policies and claims" />
  <v-card variant="flat" border>
    <v-card-text>
      <v-row dense>
        <v-col cols="6" md="3">
          <v-select
            v-model="filters.entityName"
            :items="['Customer', 'Policy', 'Claim']"
            label="Entity"
            clearable
            hide-details
          />
        </v-col>
        <v-col cols="6" md="5">
          <v-text-field v-model="filters.entityId" label="Entity id" clearable hide-details class="mono" />
        </v-col>
      </v-row>
    </v-card-text>
    <v-data-table-server
      :headers="headers"
      :items="table.items.value"
      :items-length="table.total.value"
      :loading="table.loading.value"
      :items-per-page="table.options.value.itemsPerPage"
      :page="table.options.value.page"
      item-value="id"
      show-expand
      @update:options="table.onOptions"
    >
      <template #[`item.timestamp`]="{ item }">{{ formatDateTime(item.timestamp) }}</template>
      <template #[`item.action`]="{ item }">
        <v-chip :color="item.action === 'Created' ? 'success' : item.action === 'Deleted' ? 'error' : 'info'">{{
          item.action
        }}</v-chip>
      </template>
      <template #[`item.entityId`]="{ item }"
        ><span class="mono text-body-small">{{ item.entityId }}</span></template
      >
      <template #expanded-row="{ columns, item }">
        <tr>
          <td :colspan="columns.length" class="py-3">
            <pre class="mono text-body-small" style="white-space: pre-wrap">{{ pretty(item.changes) }}</pre>
            <div v-if="item.correlationId" class="text-body-small text-medium-emphasis">
              Correlation id: {{ item.correlationId }}
            </div>
          </td>
        </tr>
      </template>
    </v-data-table-server>
  </v-card>
</template>
