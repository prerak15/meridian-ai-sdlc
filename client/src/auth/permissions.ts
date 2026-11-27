import type { Role } from '@/types/api'

/**
 * UI permissions. MUST mirror the authorization policies in
 * src/Meridian.Api/Infrastructure/ApiServiceCollectionExtensions.cs — the API is the real enforcement point;
 * the UI only hides actions the user cannot perform.
 */
export const permissions = {
  manageCustomers: ['Agent', 'Underwriter', 'Admin'],
  quotePolicies: ['Agent', 'Underwriter', 'Admin'],
  underwrite: ['Underwriter', 'Admin'],
  reportClaims: ['Agent', 'ClaimsAdjuster', 'ClaimsManager', 'Admin'],
  handleClaims: ['ClaimsAdjuster', 'ClaimsManager', 'Admin'],
  approveAboveAuthority: ['ClaimsManager', 'Admin'],
  administer: ['Admin'],
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof permissions

export function hasPermission(roles: readonly Role[], permission: Permission): boolean {
  const allowed: readonly Role[] = permissions[permission]
  return roles.some((r) => allowed.includes(r))
}
