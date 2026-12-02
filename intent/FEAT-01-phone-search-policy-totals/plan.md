# Plan: Search customers by phone and show active policy totals (from spec.md 2026-12-02)
ID: FEAT-01 · Status: approved · Approved by: Claude (self-approved for this evaluation run at the engineer's instruction), 2026-12-02

## Files that change
- `src/Meridian.Application/Features/Customers/PhoneSearch.cs` — new — digit normalisation helper (pattern: small static helpers in `Application/Common`).
- `src/Meridian.Application/Features/Customers/CustomerQueries.cs` — modified — phone match, active count, premium totals (pattern: `GetDashboardSummary.cs` for project-then-sum).
- `src/Meridian.Application/Features/Customers/ActivePolicyTotalsLoader.cs` — new — *departure after review*: shared loader for active count + total premium, used by list, get and update (moved out of `CustomerQueries.cs`).
- `src/Meridian.Application/Features/Customers/CustomerDtos.cs` — modified — two new fields on both DTOs.
- `src/Meridian.Application/Features/Customers/CreateCustomer.cs`, `UpdateCustomer.cs` — modified only if they build `CustomerDto` (a new customer has 0/0).
- `tests/Meridian.UnitTests/Application/PhoneSearchTests.cs` — new — FR-1, FR-2 normalisation.
- `tests/Meridian.IntegrationTests/CustomerApiTests.cs` — modified — FR-1..FR-4, FR-6 (pattern: `PolicyAndClaimLifecycleTests.CreateActivePolicyAsync`).
- `client/src/types/api.ts` — modified — mirror DTO fields.
- `client/src/views/customers/CustomerListView.vue` — modified — columns + search label (FR-5).
- `client/src/views/customers/CustomerDetailView.vue` — modified — contact card figures (FR-5).
- `client/src/views/policies/QuoteWizardView.vue` — modified — *departure found during step 3*: it builds a
  `CustomerSummary` literal from a `Customer` for the preselected customer, so strict TS requires the two new fields.
  It copies them from the fetched customer; no behaviour change.

## Order of work
1. Write `PhoneSearchTests` (fail), add `PhoneSearch.cs`. Verify: `dotnet test --project tests/Meridian.UnitTests`.
2. Write integration tests for phone search and totals (fail), then DTO fields + handler changes. Verify: `dotnet build Meridian.slnx` then `dotnet test`.
3. Client types and views. Verify: `npm --prefix client run typecheck`, `npm --prefix client run lint`, `npm --prefix client test`.
4. Full check: `./scripts/verify.sh` (Windows: `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1`); run the app and check the screens as Alex Agent.

## Tests that prove it
- UnitTests `PhoneSearchTests`: `Digits_strips_punctuation_and_spaces` (FR-1), `Digits_of_null_or_text_is_empty` (FR-2).
- IntegrationTests `CustomerApiTests`:
  - `Search_by_phone_ignores_punctuation` — theory over `5125550141`, `555-0141`, `(512) 555-0141` (FR-1).
  - `Search_with_fewer_than_four_digits_does_not_match_on_phone` (FR-2).
  - `List_and_detail_show_active_policy_count_and_total_premium` — one Active, one Quoted and one Cancelled policy: count 1, total = the active policy's `totalPremium` on list and detail (FR-3, FR-4, FR-6).
- No new endpoint, so no new 400/422/403 tests; existing `Claims_adjuster_cannot_create_customers` still covers 403.

## Risks
- Riskiest: step 2 — `string.Replace` chain and `Count` subquery must translate on SQLite and SQL Server; tests run on SQLite, SQL Server translation of `REPLACE` is standard.
- Integration tests share one DB per class: phone fixtures use unique numbers per test so matches are exact.
- Money: summing `TotalPremium` in memory then `Money.Round`; no rounding drift since inputs are already 2dp.
- DTO shape change is additive; the client must not break if values are 0.

## Alternatives considered
- Persisted `PhoneDigits` column + index: needs Domain change, migration and backfill; does not help leading-wildcard search. Rejected for now (spec concern 1).
- Client-side totals from the detail page's policy list: wrong beyond 100 policies and not available on the list. Rejected.
- SQL `Sum` over `TotalPremium`: not portable to SQLite. Rejected.

## Proof of done
`./scripts/verify.sh` (Windows: `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1`) ends with "VERIFY: PASSED"; as Alex Agent, searching `555-0141` returns Olivia Bennett, the list shows the two new columns, and Olivia's detail card shows the same figures.
