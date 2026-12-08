# Architecture

```mermaid
flowchart LR
  subgraph Browser
    SPA["Vue 3.5 SPA<br/>Vuetify 4 · Pinia · Router"]
  end
  subgraph API["ASP.NET Core 10 (Meridian.Api)"]
    MW["Middleware<br/>Serilog · ExceptionHandler · Security headers<br/>CORS · AuthN (JWT) · Rate limit · AuthZ"]
    C["Controllers (v1)"]
  end
  subgraph App["Meridian.Application"]
    D["Dispatcher<br/>validation → handler"]
    H["Use-case handlers"]
  end
  subgraph Dom["Meridian.Domain"]
    E["Aggregates: Customer · Policy · Claim"]
    R["Rating engine (strategy per line)"]
  end
  subgraph Infra["Meridian.Infrastructure"]
    EF["EF Core 10 DbContext<br/>+ audit interceptor"]
    N["Document numbers"]
  end
  DB[("SQL Server / LocalDB (dev)<br/>in-memory SQLite (tests)")]
  OTel[["OTLP collector"]]
  SPA -- "/api/v1 (JSON, Bearer JWT)" --> MW --> C --> D --> H
  H --> E
  H --> R
  H --> EF --> DB
  N --> EF
  MW -. traces/metrics .-> OTel
```

## Request lifecycle
1. JWT validated (dev: locally issued persona tokens; prod: Microsoft Entra ID via `Auth:Jwt:Authority`).
2. Controller maps HTTP → command/query and calls `IDispatcher.Send`.
3. Dispatcher runs all FluentValidation validators (→ 400) then the handler.
4. Handler loads the aggregate, calls a domain method (rules → 422 `BusinessRuleException`), saves.
5. `AuditingInterceptor` stamps created/modified fields, rotates the concurrency stamp and writes `AuditLog` rows in the
   same transaction (with the trace id as correlation id).
6. `GlobalExceptionHandler` maps exceptions to RFC 9457 problem details; responses carry `X-Correlation-Id`.

## Key domain workflows
- **Quote → Issue → Cancel**: `Policy.CreateQuote` (validated coverages, term, risk), `Issue` (quote valid 30 days, effective
  date not passed), `Cancel` (pro-rata refund of written premium; fees/taxes fully earned), `Expire`.
- **Rating**: `RatingEngine` → `AutoPremiumCalculator` / `HomeownersPremiumCalculator`; explainable factors; fees, state premium
  tax and minimum premium in `RatingTables.Finalize`.
- **Claims**: `Claim.Report` (policy in force on loss date, coverage present, snapshot limit/deductible) → `AssignTo` →
  `Approve` (settlement = assessed − deductible capped at limit; > $25k needs ClaimsManager) / `Deny` → `RecordPayment` → `Close`.

## Roles and policies
| Policy | Roles |
|---|---|
| ManageCustomers, QuotePolicies | Agent, Underwriter, Admin |
| Underwrite (issue/cancel) | Underwriter, Admin |
| ReportClaims (FNOL, notes) | Agent, ClaimsAdjuster, ClaimsManager, Admin |
| HandleClaims (assign/approve/deny/pay/close) | ClaimsAdjuster, ClaimsManager, Admin |
| Administer (audit log) | Admin |

## Environments
| Environment | Database | Auth | Notes |
|---|---|---|---|
| Development | SQL Server LocalDB (migrated on start, seeded when empty) | Dev persona tokens | Scalar UI at `/scalar/v1` |
| Testing (integration tests) | In-memory SQLite per test class | Dev tokens | Started via WebApplicationFactory |
| Staging / Production | Azure SQL / SQL Server (migrations via pipeline) | Entra ID (`Authority`) | `InitializeOnStartup=false`, HSTS, OTLP export |

## Production hardening checklist (not in scope of the sample)
Secrets in Key Vault, migrations applied by the release pipeline, Entra ID app registrations + MSAL in the SPA, reverse
proxy serving the SPA and `/api`, WAF, backup/retention for the audit log, data classification and masking.
