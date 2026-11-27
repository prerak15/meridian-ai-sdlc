import axios, { AxiosError } from 'axios'
import type { ProblemDetails } from '@/types/api'

/** Normalised API error carrying RFC 9457 problem details. */
export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly traceId?: string
  readonly fieldErrors: Record<string, string[]>

  constructor(status: number, problem: ProblemDetails | undefined, fallback: string) {
    super(problem?.detail ?? problem?.title ?? fallback)
    this.name = 'ApiError'
    this.status = status
    this.code = problem?.code
    this.traceId = problem?.traceId
    this.fieldErrors = problem?.errors ?? {}
  }

  get isValidation(): boolean {
    return this.status === 400 && Object.keys(this.fieldErrors).length > 0
  }
}

type TokenProvider = () => string | null
type UnauthorizedHandler = () => void

let getToken: TokenProvider = () => null
let onUnauthorized: UnauthorizedHandler = () => {}

/** Wired up by the auth store at startup (avoids a circular import between http and store). */
export function configureHttpAuth(tokenProvider: TokenProvider, unauthorizedHandler: UnauthorizedHandler): void {
  getToken = tokenProvider
  onUnauthorized = unauthorizedHandler
}

export const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? '/api/v1',
  timeout: 30_000,
  headers: { Accept: 'application/json' },
})

http.interceptors.request.use((config) => {
  const token = getToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

http.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (error instanceof AxiosError) {
      const status = error.response?.status ?? 0
      if (status === 401) {
        onUnauthorized()
      }
      const problem = error.response?.data as ProblemDetails | undefined
      const fallback =
        status === 0 ? 'Unable to reach the server. Check your connection.' : `Request failed (${status}).`
      return Promise.reject(new ApiError(status, typeof problem === 'object' ? problem : undefined, fallback))
    }
    return Promise.reject(error instanceof Error ? error : new Error(String(error)))
  },
)
