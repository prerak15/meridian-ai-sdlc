# Spec: Search customers by phone and show active policy totals
ID: FEAT-01 · From: intent.md (2026-12-02) · Status: accepted (self-approved by Claude for this evaluation run, at the engineer's instruction, 2026-12-02) · Skills applied: brand-guidelines 1.0, secure-api-endpoint 1.0, insurance-compliance 1.0, vue-ui-standards 1.0, insurance-domain-rules 1.0, ef-core-schema-change 1.0

## Requirements
### Functional (numbered, testable)
FR-1 Given a customer with phone `(512) 555-0141`, when a user searches `5125550141`, `555-0141` or `(512) 555-0141`,
then the customer is in the result; punctuation (`( ) - . +`), spaces and tabs in both the stored value and the term are ignored.
FR-2 Given a search term with fewer than 4 digits, then phone digits are not used for matching (name, email and
customer-number matching is unchanged), so a term such as `CUS-1` or `jo2` does not match every phone number.
FR-3 Given a customer, when the customer list is returned, then each row has `activePolicyCount` (policies with status
`Active`) and `activeTotalPremium` (sum of those policies' `TotalPremium`, rounded with `Money.Round`; `0` when none).
FR-4 Given a customer, when the customer detail is returned, then it has the same `activePolicyCount` and `activeTotalPremium`.
FR-5 The customer list screen shows columns **Active policies** and **Active total premium** (currency format); the
customer detail contact card shows the same two figures. The search label mentions phone.
FR-6 Quoted, Cancelled and Expired policies do not count towards either figure; the existing `policyCount` is unchanged.

### Non-functional
- Security: no new endpoint, no authorization change; list and detail keep the existing authenticated-read fallback policy.
- PII: phone numbers and search terms are never logged; no new error messages contain them.
- Compatibility: queries translate on SQL Server and SQLite; no raw SQL; no SQL `Sum` over decimals.
- Performance: premium totals use one extra query per list page, bounded by page size (≤ 100 customers).
- Accessibility: new columns have header text; currency is not colour-coded.

## Design
### Domain
No change. "Active" = `PolicyStatus.Active`.

### Application
- New `Features/Customers/PhoneSearch.cs`: `PhoneSearch.Digits(string?) → string` (keeps `0-9` only) and
  `PhoneSearch.MinimumDigits = 4`.
- `ListCustomersHandler`: when the term has ≥ 4 digits, also match customers whose phone, with `(`, `)`, `-`, `.`, `+`
  and spaces removed via chained `string.Replace` (translates to `REPLACE` on both providers), contains the digits.
  After paging, `ActivePolicyTotalsLoader` (own file, shared with get and update) loads `(CustomerId, TotalPremium)`
  for active policies of the page's customers in one query and sets both `ActivePolicyCount` (row count) and
  `ActiveTotalPremium` (summed in memory, `Money.Round`) on each row. *(Changed during build from a per-row `Count`
  subquery: same result, fewer subqueries; recorded after review.)*
- `GetCustomerHandler`: same two figures for one customer (count + projected premiums summed in memory).
- DTOs: `CustomerSummaryDto` and `CustomerDto` gain `int ActivePolicyCount, decimal ActiveTotalPremium` (appended).

### API
No route change. `GET /api/v1/customers?search=` and `GET /api/v1/customers/{id}` responses gain the two fields
(additive, non-breaking; no new API version).

### Persistence
No schema change, no migration. See concern 1 for the `PhoneDigits` alternative.

### Client
- `types/api.ts`: add `activePolicyCount: number` and `activeTotalPremium: number` to `CustomerSummary` and `Customer`.
- `CustomerListView.vue`: headers **Active policies** (end-aligned) and **Active total premium** (end-aligned,
  `formatCurrency`); search label "Search by name, email, phone or customer number".
- `CustomerDetailView.vue`: two `KeyValue` rows in the contact card. The card refreshes after an edit save because the
  update response returns the full `CustomerDto`.
- No permission change (read-only data).

## Answers to intent open questions
1. **Compare normalised values in the query** rather than store `PhoneDigits`. Reasons: the ticket is App/Client-only;
   no migration or backfill; `REPLACE` is portable; the search already uses leading-wildcard `Contains`, which cannot use
   an index, so a `PhoneDigits` index would not speed up suffix searches such as `555-0141`.
2. Status `Active` (consistent with the dashboard's "Active policies").
3. `TotalPremium` (premium + fees + taxes) — what the customer pays and what the detail page already shows as "Total premium".

## Areas of concern  ⚠
1. **Scan cost at scale** (ef-core-schema-change). Normalised comparison scans the Customers table. Fine at current
   volume; if customers grow past ~100k, add a persisted `PhoneDigits` column with an index (expand/backfill migration).
   Decider: tech lead. Recommendation: accept for now.
2. **Phone in the URL query string** (insurance-compliance §4, secure-api-endpoint §6). Searching by phone puts the
   number in `?search=`, as name/email search already does. Serilog request logging logs the path only, not the query.
   Options: keep GET (existing pattern) or move search to POST. Decider: Compliance Officer. Recommendation: keep the
   existing pattern; confirm OpenTelemetry exporters redact `url.query`.
   **Decision (2026-12-02):** keep GET, consistent with existing name/email search. Evidence from local review:
   Serilog request logging logs the path only; `OpenTelemetry.Instrumentation.AspNetCore` 1.21.0 redacts `url.query`
   values by default. Residual exposure: browser history and proxy/access logs. Recorded by Claude standing in for the
   Compliance Officer under this run's self-approval — **a real Compliance Officer must confirm before production.**
3. **Stale "Active"** (insurance-domain-rules). Policies past expiration remain `Active` until FEAT-04 (expiry job) ships,
   so totals can include lapsed policies. Decider: product owner. Recommendation: accept; FEAT-04 fixes it.
4. **Country codes** — `+1 512 555 0141` (11 digits) does not match a stored 10-digit number. Out of scope; decider: product owner.

## Out of scope
International formats, country-code stripping, sorting/filtering by the new columns, a `PhoneDigits` column.
