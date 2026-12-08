---
name: secure-api-endpoint
description: Meridian API security and design standard. Use whenever creating or modifying an API endpoint or controller, changing authorization, handling PII, or reviewing API code.
---
# Secure API endpoint standard

Owner: Application Security (fictitious). Version 1.0.

1. **Authentication**: all endpoints require a JWT (fallback policy). Only `/health/*` and dev-only auth endpoints are
   anonymous. In shared environments tokens come from Microsoft Entra ID (`Auth:Jwt:Authority`).
2. **Authorization**: every state-changing endpoint has `[Authorize(Policy = Policies.X)]`. New policy ⇒ add to
   `Application/Security/Roles.cs`, map roles in `ApiServiceCollectionExtensions.AddAuth`, mirror in
   `client/src/auth/permissions.ts`. Record-level checks throw `ForbiddenAccessException`.
3. **Input validation**: request bodies validated by FluentValidation (400) before the handler; business rules return 422
   with `code`. Never trust client-calculated amounts (recalculate server-side).
4. **Errors**: never return stack traces or exception messages from infrastructure; `GlobalExceptionHandler` produces
   RFC 9457 ProblemDetails with `traceId`.
5. **Audit**: state changes must go through EF on an `AuditableEntity` so the audit interceptor records actor, action,
   entity, changes and correlation id.
6. **PII**: names, emails, phone, DOB, addresses, VINs never appear in logs or error messages. Log ids and numbers only.
7. **Contract**: route `api/v{version}/<resource>`, nouns, lowercase; `ProducesResponseType` for 400/403/404/422; return
   DTOs, never entities. Breaking changes need a new API version.
8. **Tests**: integration test per endpoint covering success, 400, 401 with no user, 403 for a persona without permission, 422 (with code).

Before reporting done, run `dotnet test --project tests/Meridian.IntegrationTests` and include the summary.
