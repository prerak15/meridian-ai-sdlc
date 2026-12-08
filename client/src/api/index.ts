import { http } from './http'
import type {
  AuditEntry,
  Claim,
  ClaimNote,
  ClaimStatus,
  ClaimSummary,
  Customer,
  CustomerInput,
  CustomerSummary,
  DashboardSummary,
  DemoUser,
  Guid,
  PagedResult,
  Policy,
  PolicyStatus,
  PolicySummary,
  PremiumQuote,
  ProductLine,
  QuoteInput,
  ReferenceData,
  ReportClaimInput,
  TokenResponse,
  UserInfo,
  CancellationReason,
  IsoDate,
} from '@/types/api'

export interface PageQuery {
  page?: number
  pageSize?: number
  search?: string
}

const get = async <T>(url: string, params?: object) => (await http.get<T>(url, { params })).data
const post = async <T>(url: string, body?: unknown) => (await http.post<T>(url, body ?? {})).data
const put = async <T>(url: string, body: unknown) => (await http.put<T>(url, body)).data

export const authApi = {
  demoUsers: () => get<DemoUser[]>('/auth/demo-users'),
  devToken: (userName: string) => post<TokenResponse>('/auth/dev-token', { userName }),
  me: () => get<UserInfo>('/auth/me'),
}

export const referenceApi = {
  get: () => get<ReferenceData>('/reference-data'),
}

export const dashboardApi = {
  summary: () => get<DashboardSummary>('/dashboard/summary'),
}

export const customersApi = {
  list: (q: PageQuery) => get<PagedResult<CustomerSummary>>('/customers', q),
  get: (id: Guid) => get<Customer>(`/customers/${id}`),
  create: (input: CustomerInput) => post<Customer>('/customers', input),
  update: (id: Guid, input: CustomerInput & { concurrencyStamp: Guid }) => put<Customer>(`/customers/${id}`, input),
}

export interface PolicyQuery extends PageQuery {
  status?: PolicyStatus | null
  productLine?: ProductLine | null
  customerId?: Guid | null
}

export const policiesApi = {
  list: (q: PolicyQuery) => get<PagedResult<PolicySummary>>('/policies', q),
  get: (id: Guid) => get<Policy>(`/policies/${id}`),
  previewQuote: (input: QuoteInput) => post<PremiumQuote>('/policies/quote-preview', input),
  createQuote: (input: QuoteInput) => post<Policy>('/policies', input),
  issue: (id: Guid) => post<Policy>(`/policies/${id}/issue`),
  cancel: (id: Guid, cancellationDate: IsoDate, reason: CancellationReason) =>
    post<Policy>(`/policies/${id}/cancel`, { cancellationDate, reason }),
}

export interface ClaimQuery extends PageQuery {
  status?: ClaimStatus | null
  policyId?: Guid | null
  assignedAdjuster?: string | null
}

export const claimsApi = {
  list: (q: ClaimQuery) => get<PagedResult<ClaimSummary>>('/claims', q),
  get: (id: Guid) => get<Claim>(`/claims/${id}`),
  report: (input: ReportClaimInput) => post<Claim>('/claims', input),
  assign: (id: Guid, adjuster: string) => post<Claim>(`/claims/${id}/assign`, { adjuster }),
  approve: (id: Guid, assessedLoss: number, note?: string) =>
    post<Claim>(`/claims/${id}/approve`, { assessedLoss, note }),
  deny: (id: Guid, reason: string) => post<Claim>(`/claims/${id}/deny`, { reason }),
  pay: (id: Guid) => post<Claim>(`/claims/${id}/pay`),
  close: (id: Guid) => post<Claim>(`/claims/${id}/close`),
  addNote: (id: Guid, text: string) => post<ClaimNote>(`/claims/${id}/notes`, { text }),
  setReserve: (id: Guid, amount: number, reason: string) => post<Claim>(`/claims/${id}/reserves`, { amount, reason }),
}

export const auditApi = {
  list: (q: PageQuery & { entityName?: string; entityId?: string }) => get<PagedResult<AuditEntry>>('/audit', q),
}
