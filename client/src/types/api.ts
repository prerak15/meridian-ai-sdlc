// Contracts mirrored from the ASP.NET Core API (Meridian.Application DTOs).
// Keep in sync with the backend; the OpenAPI document at /openapi/v1.json is the source of truth.

export type Guid = string
/** ISO date (yyyy-MM-dd), maps to C# DateOnly */
export type IsoDate = string
/** ISO 8601 timestamp, maps to C# DateTimeOffset */
export type IsoDateTime = string

export type ProductLine = 'Auto' | 'Homeowners'
export type PolicyStatus = 'Quoted' | 'Active' | 'Cancelled' | 'Expired'
export type CoverageType =
  | 'BodilyInjuryLiability'
  | 'PropertyDamageLiability'
  | 'Collision'
  | 'Comprehensive'
  | 'UninsuredMotorist'
  | 'Dwelling'
  | 'PersonalProperty'
  | 'PersonalLiability'
  | 'LossOfUse'
export type ConstructionType = 'Frame' | 'Masonry' | 'FireResistive'
export type CancellationReason = 'CustomerRequest' | 'NonPayment' | 'UnderwritingDecision' | 'SoldInsuredItem' | 'Other'
export type ClaimStatus = 'Submitted' | 'UnderReview' | 'Approved' | 'Denied' | 'Paid' | 'Closed'
export type LossType = 'Collision' | 'Theft' | 'Vandalism' | 'Fire' | 'WaterDamage' | 'Weather' | 'Liability' | 'Other'

export interface PagedResult<T> {
  items: T[]
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

export interface Address {
  line1: string
  line2?: string | null
  city: string
  state: string
  postalCode: string
  country: string
}

export interface CustomerSummary {
  id: Guid
  customerNumber: string
  fullName: string
  email: string
  phone: string | null
  state: string
  policyCount: number
  activePolicyCount: number
  activeTotalPremium: number
}

export interface Customer {
  id: Guid
  customerNumber: string
  firstName: string
  lastName: string
  fullName: string
  email: string
  phone: string | null
  dateOfBirth: IsoDate
  address: Address
  createdAt: IsoDateTime
  concurrencyStamp: Guid
  activePolicyCount: number
  activeTotalPremium: number
}

export interface CustomerInput {
  firstName: string
  lastName: string
  email: string
  phone: string | null
  dateOfBirth: IsoDate
  address: Address
}

export interface CoverageSelection {
  type: CoverageType
  limit: number
  deductible: number
}

export interface Coverage extends CoverageSelection {
  premium: number
}

export interface Vehicle {
  vin: string
  make: string
  model: string
  year: number
  marketValue: number
  annualMileage: number
}

export interface Property {
  address: Address
  yearBuilt: number
  constructionType: ConstructionType
  squareFeet: number
  replacementCost: number
}

export interface QuoteInput {
  customerId: Guid
  productLine: ProductLine
  effectiveDate: IsoDate
  termMonths: number
  coverages: CoverageSelection[]
  vehicle: Vehicle | null
  property: Property | null
}

export interface RatingFactor {
  name: string
  description: string
  multiplier: number
}

export interface PremiumQuote {
  coverages: Coverage[]
  factors: RatingFactor[]
  premium: number
  fees: number
  taxes: number
  total: number
}

export interface PolicySummary {
  id: Guid
  policyNumber: string
  customerId: Guid
  customerName: string
  productLine: ProductLine
  status: PolicyStatus
  effectiveDate: IsoDate
  expirationDate: IsoDate
  totalPremium: number
}

export interface Policy extends PolicySummary {
  termMonths: number
  premium: number
  fees: number
  taxes: number
  quotedAt: IsoDateTime
  quoteExpiresAt: IsoDateTime
  issuedAt: IsoDateTime | null
  cancellationDate: IsoDate | null
  cancellationReason: CancellationReason | null
  refundAmount: number | null
  vehicle: Vehicle | null
  property: Property | null
  coverages: Coverage[]
  createdBy: string
}

export interface ClaimNote {
  id: Guid
  text: string
  author: string
  createdAt: IsoDateTime
}

export type ReserveChangeKind = 'Manual' | 'ReleasedOnPayment' | 'ReleasedOnDenial'

export interface ClaimReserve {
  id: Guid
  amount: number
  reason: string
  kind: ReserveChangeKind
  setBy: string
  setAt: IsoDateTime
}

export interface ClaimSummary {
  id: Guid
  claimNumber: string
  policyNumber: string
  policyholderName: string
  lossType: LossType
  lossDate: IsoDate
  claimedAmount: number
  status: ClaimStatus
  assignedAdjuster: string | null
}

export interface Claim {
  id: Guid
  claimNumber: string
  policyId: Guid
  policyNumber: string
  policyholderName: string
  coverageType: CoverageType
  lossType: LossType
  lossDate: IsoDate
  reportedAt: IsoDateTime
  description: string
  claimedAmount: number
  coverageLimit: number
  deductible: number
  status: ClaimStatus
  assignedAdjuster: string | null
  approvedAmount: number | null
  paidAmount: number | null
  paidAt: IsoDateTime | null
  denialReason: string | null
  closedAt: IsoDateTime | null
  notes: ClaimNote[]
  /** Null when no reserve has ever been set. */
  currentReserve: number | null
  /** Newest first. */
  reserveHistory: ClaimReserve[]
}

export interface ReportClaimInput {
  policyId: Guid
  coverageType: CoverageType
  lossType: LossType
  lossDate: IsoDate
  description: string
  claimedAmount: number
}

export interface CountByKey {
  key: string
  count: number
}

export interface DashboardSummary {
  totalCustomers: number
  activePolicies: number
  openQuotes: number
  openClaims: number
  grossWrittenPremium: number
  paidLosses: number
  lossRatio: number
  outstandingReserves: number
  policiesByProductLine: CountByKey[]
  claimsByStatus: CountByKey[]
}

export interface ProductDefinition {
  productLine: ProductLine
  coverages: CoverageType[]
  mandatoryCoverages: CoverageType[]
}

export interface ReferenceData {
  products: ProductDefinition[]
  termMonths: number[]
  lossTypes: LossType[]
  cancellationReasons: CancellationReason[]
  constructionTypes: ConstructionType[]
  adjusters: string[]
  adjusterAuthorityLimit: number
}

export interface AuditEntry {
  id: number
  entityName: string
  entityId: string
  action: string
  changes: string | null
  userName: string
  timestamp: IsoDateTime
  correlationId: string | null
}

export interface UserInfo {
  userName: string
  displayName: string
  roles: Role[]
}

export interface DemoUser extends UserInfo {
  title: string
}

export interface TokenResponse {
  accessToken: string
  expiresAt: IsoDateTime
  user: UserInfo
}

export type Role = 'Agent' | 'Underwriter' | 'ClaimsAdjuster' | 'ClaimsManager' | 'Admin'

/** RFC 9457 problem details as returned by the API. */
export interface ProblemDetails {
  type?: string
  title?: string
  status?: number
  detail?: string
  code?: string
  traceId?: string
  errors?: Record<string, string[]>
}
