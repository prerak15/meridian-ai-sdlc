<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { useAuthStore } from '@/stores/auth'
import type { Permission } from '@/auth/permissions'

const auth = useAuthStore()
const router = useRouter()
const { mdAndUp } = useDisplay()
const drawer = ref<boolean | null>(null)

interface NavItem {
  title: string
  icon: string
  to: string
  permission?: Permission
}

const nav: NavItem[] = [
  { title: 'Dashboard', icon: 'mdi-view-dashboard-outline', to: '/' },
  { title: 'Customers', icon: 'mdi-account-group-outline', to: '/customers' },
  { title: 'Policies', icon: 'mdi-file-document-outline', to: '/policies' },
  { title: 'New quote', icon: 'mdi-calculator-variant-outline', to: '/policies/new', permission: 'quotePolicies' },
  { title: 'Claims', icon: 'mdi-shield-alert-outline', to: '/claims' },
  { title: 'Report a claim', icon: 'mdi-alarm-light-outline', to: '/claims/new', permission: 'reportClaims' },
  { title: 'Audit log', icon: 'mdi-history', to: '/admin/audit', permission: 'administer' },
]

const visibleNav = computed(() => nav.filter((n) => !n.permission || auth.can(n.permission)))
const initials = computed(() =>
  (auth.user?.displayName ?? '?')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2),
)

async function signOut(): Promise<void> {
  auth.logout()
  await router.push({ name: 'login' })
}
</script>

<template>
  <v-navigation-drawer v-model="drawer" :permanent="mdAndUp" color="primary" width="248">
    <div class="d-flex align-center ga-3 px-4 py-5">
      <v-avatar color="white" size="36" rounded="lg">
        <v-icon icon="mdi-shield-check" color="primary" />
      </v-avatar>
      <div>
        <div class="text-title-medium font-weight-bold">Meridian</div>
        <div class="text-label-small" style="opacity: 0.8">Policy &amp; Claims</div>
      </div>
    </div>
    <v-divider class="mb-2" style="opacity: 0.2" />
    <v-list nav density="comfortable">
      <v-list-item
        v-for="item in visibleNav"
        :key="item.to"
        :to="item.to"
        :prepend-icon="item.icon"
        :title="item.title"
        :exact="item.to === '/'"
        rounded="lg"
      />
    </v-list>
    <template #append>
      <div class="pa-4 text-label-small" style="opacity: 0.7">Fictitious demo carrier · v1.0</div>
    </template>
  </v-navigation-drawer>

  <v-app-bar flat border="b" color="surface">
    <v-app-bar-nav-icon v-if="!mdAndUp" aria-label="Toggle navigation" @click="drawer = !drawer" />
    <v-app-bar-title class="text-title-medium">{{ $route.meta.title }}</v-app-bar-title>
    <v-menu>
      <template #activator="{ props }">
        <v-btn v-bind="props" variant="text" class="mr-2" data-testid="user-menu">
          <v-avatar color="primary" size="32" class="mr-2">{{ initials }}</v-avatar>
          <span class="d-none d-sm-inline">{{ auth.user?.displayName }}</span>
          <v-icon icon="mdi-chevron-down" end />
        </v-btn>
      </template>
      <v-list min-width="220">
        <v-list-item :title="auth.user?.displayName" :subtitle="auth.roles.join(', ')" />
        <v-divider />
        <v-list-item prepend-icon="mdi-logout" title="Sign out" @click="signOut" />
      </v-list>
    </v-menu>
  </v-app-bar>

  <v-main>
    <v-container fluid class="page pa-4 pa-md-6">
      <router-view />
    </v-container>
  </v-main>
</template>
