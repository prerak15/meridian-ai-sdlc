import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../auth'

vi.mock('@/api', () => ({
  authApi: {
    devToken: vi.fn(() =>
      Promise.resolve({
        accessToken: 'token-123',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        user: { userName: 'underwriter', displayName: 'Uma Underwriter', roles: ['Underwriter'] },
      }),
    ),
  },
}))

describe('auth store', () => {
  beforeEach(() => {
    sessionStorage.clear()
    setActivePinia(createPinia())
  })

  it('starts signed out', () => {
    const auth = useAuthStore()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.can('underwrite')).toBe(false)
  })

  it('signs in, persists the session and derives permissions', async () => {
    const auth = useAuthStore()
    await auth.loginAs('underwriter')

    expect(auth.isAuthenticated).toBe(true)
    expect(auth.can('underwrite')).toBe(true)
    expect(auth.can('handleClaims')).toBe(false)
    expect(sessionStorage.getItem('meridian.session')).toContain('token-123')
  })

  it('clears the session on logout', async () => {
    const auth = useAuthStore()
    await auth.loginAs('underwriter')
    auth.logout()

    expect(auth.isAuthenticated).toBe(false)
    expect(sessionStorage.getItem('meridian.session')).toBeNull()
  })
})
