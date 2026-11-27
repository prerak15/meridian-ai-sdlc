import type { ClaimStatus, PolicyStatus } from '@/types/api'

export const policyStatusColor: Record<PolicyStatus, string> = {
  Quoted: 'info',
  Active: 'success',
  Cancelled: 'error',
  Expired: 'grey',
}

export const claimStatusColor: Record<ClaimStatus, string> = {
  Submitted: 'info',
  UnderReview: 'warning',
  Approved: 'teal',
  Denied: 'error',
  Paid: 'success',
  Closed: 'grey',
}

export const policyStatuses = Object.keys(policyStatusColor) as PolicyStatus[]
export const claimStatuses = Object.keys(claimStatusColor) as ClaimStatus[]
