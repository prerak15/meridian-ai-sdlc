<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useNotifyStore } from '@/stores/notify'
import type { DemoUser } from '@/types/api'

const auth = useAuthStore()
const notify = useNotifyStore()
const route = useRoute()
const router = useRouter()

const users = ref<DemoUser[]>([])
const loading = ref(true)
const signingIn = ref<string | null>(null)
const unavailable = ref(false)

const icons: Record<string, string> = {
  Agent: 'mdi-handshake-outline',
  Underwriter: 'mdi-scale-balance',
  ClaimsAdjuster: 'mdi-clipboard-search-outline',
  ClaimsManager: 'mdi-account-tie-outline',
  Admin: 'mdi-shield-crown-outline',
}

onMounted(async () => {
  if (route.query.expired) notify.info('Your session expired. Please sign in again.')
  try {
    users.value = await authApi.demoUsers()
  } catch {
    unavailable.value = true
  } finally {
    loading.value = false
  }
})

async function signIn(user: DemoUser): Promise<void> {
  signingIn.value = user.userName
  try {
    await auth.loginAs(user.userName)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.replace(redirect)
  } catch (err) {
    notify.error(err)
  } finally {
    signingIn.value = null
  }
}
</script>

<template>
  <v-main class="bg-background">
    <v-container class="fill-height justify-center">
      <v-card max-width="760" width="100%" class="pa-6 pa-sm-8" elevation="2">
        <div class="d-flex align-center ga-3 mb-2">
          <v-avatar color="primary" size="44" rounded="lg"><v-icon icon="mdi-shield-check" /></v-avatar>
          <div>
            <h1 class="text-headline-small font-weight-bold">Meridian Policy &amp; Claims</h1>
            <div class="text-body-medium text-medium-emphasis">Meridian Mutual Insurance · fictitious demo carrier</div>
          </div>
        </div>
        <v-alert type="info" variant="tonal" density="compact" class="my-5">
          Development sign-in: choose a persona. Each has different permissions. Production uses Microsoft Entra ID SSO.
        </v-alert>
        <v-alert v-if="unavailable" type="error" variant="tonal" class="mb-4">
          Cannot reach the API or dev sign-in is disabled. Start the app with <code>scripts/app.ps1 start</code> or the
          VS Code task "run all" (Development environment).
        </v-alert>
        <v-skeleton-loader v-if="loading" type="list-item-two-line@4" />
        <v-row v-else>
          <v-col v-for="user in users" :key="user.userName" cols="12" sm="6">
            <v-card
              variant="outlined"
              :loading="signingIn === user.userName"
              :disabled="signingIn !== null"
              :data-testid="`persona-${user.userName}`"
              @click="signIn(user)"
            >
              <v-card-item>
                <template #prepend>
                  <v-avatar color="primary" variant="tonal" rounded="lg">
                    <v-icon :icon="icons[user.roles[0] ?? 'Agent']" />
                  </v-avatar>
                </template>
                <v-card-title>{{ user.displayName }}</v-card-title>
                <v-card-subtitle>{{ user.title }}</v-card-subtitle>
              </v-card-item>
            </v-card>
          </v-col>
        </v-row>
      </v-card>
    </v-container>
  </v-main>
</template>
