import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { authApi } from '@/api'
import { configureHttpAuth } from '@/api/http'
import { hasPermission, type Permission } from '@/auth/permissions'
import type { UserInfo } from '@/types/api'

const STORAGE_KEY = 'meridian.session'

interface Session {
  token: string
  expiresAt: string
  user: UserInfo
}

function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const session = JSON.parse(raw) as Session
    return new Date(session.expiresAt) > new Date() ? session : null
  } catch {
    return null
  }
}

export const useAuthStore = defineStore('auth', () => {
  const session = ref<Session | null>(loadSession())

  const isAuthenticated = computed(() => session.value !== null)
  const user = computed(() => session.value?.user ?? null)
  const roles = computed(() => session.value?.user.roles ?? [])

  function can(permission: Permission): boolean {
    return hasPermission(roles.value, permission)
  }

  /** Development persona login. Production uses Microsoft Entra ID (MSAL) — see docs/architecture.md. */
  async function loginAs(userName: string): Promise<void> {
    const response = await authApi.devToken(userName)
    session.value = { token: response.accessToken, expiresAt: response.expiresAt, user: response.user }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session.value))
  }

  function logout(): void {
    session.value = null
    sessionStorage.removeItem(STORAGE_KEY)
  }

  configureHttpAuth(
    () => session.value?.token ?? null,
    () => {
      if (session.value) {
        logout()
        window.location.assign('/login?expired=1')
      }
    },
  )

  return { session, isAuthenticated, user, roles, can, loginAs, logout }
})
