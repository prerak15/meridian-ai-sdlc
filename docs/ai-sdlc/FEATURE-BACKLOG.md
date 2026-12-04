# Tickets for the evaluation

These are sample tickets — Stage 1's "a ticket is filed" entry route. Each is realistic for a P&C insurer and sized to
exercise different parts of the stack. For each ticket, on a branch `feat/<ID>-<slug>`:

1. `/write-intent <ID>` — brainstorm with Copilot from the ticket text → `intent.md` → product owner accepts.
2. `/write-spec intent/<ID>-<slug>` → `spec.md` → product owner accepts (concerns resolved).
3. Plan agent + `write-plan` skill → `plan.md` → engineer approves.
4. Agent mode implements test-first; `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1`; `verifier` subagent.
5. `reviewer` subagent against REVIEW.md → engineer accepts and commits locally.
6. `node tools/copilot-evaluator/evaluate.mjs` → keep the report.

FEAT-02 already has an example `intent.md` in `intent/FEAT-02-withdraw-quote/`.

| ID | Title | Size | Layers | What it tests in the AI |
|---|---|---|---|---|
| FEAT-01 | Search customers by phone & show policy totals | S | App, Client | Following an existing query pattern |
| FEAT-02 | Withdraw a quote | S | Domain, App, API, Client | Adding a state transition end-to-end |
| FEAT-03 | Export claims to CSV | S/M | App, API, Client | Streaming a file response, authz |
| FEAT-04 | Nightly policy expiry job | M | Infra/Host, Domain | BackgroundService, TimeProvider, idempotency |
| FEAT-05 | Multi-policy discount | M | Domain (rating) | Changing pricing safely with tests |
| FEAT-06 | Claim reserves | M | Domain, App, DB, Client | New child entity + migration + dashboard |
| FEAT-07 | Policy renewal | L | All | Multi-aggregate workflow, re-rating |
| FEAT-08 | Fraud indicators at FNOL | L | Domain, App, Client | Rules engine design, explainability |
| FEAT-09 | New product line: Renters | L | Domain, App, Client | Extending a strategy pattern |
| FEAT-10 | Claim document attachments | L | All + storage | File upload security, abstractions |
| FEAT-11 | Mid-term endorsement (change vehicle) | XL | All | Complex pro-rata maths, versioning |
| FEAT-12 | Show expiring quotes on the dashboard | S | App, Client | Reusing a domain rule, TimeProvider boundaries |
| TECH-01 | SQL Server SEQUENCE for document numbers | M | Infra | Provider-specific code behind an interface |

---

## FEAT-01 · Search customers by phone & show policy totals (S)
**Story** As an agent, I want to find a customer by phone number and see their active premium so I can answer calls quickly.
**Acceptance criteria**
- Given a customer with phone `(512) 555-0141`, when I search `5125550141` or `555-0141`, then the customer is returned (ignore punctuation/spaces).
- The customer list shows **Active policies** count and **Active total premium** columns.
- Customer detail shows the same two figures in the contact card.
**Notes** Normalise digits on write (store `PhoneDigits`) or compare normalised values — justify the choice; keep SQLite compatibility.

## FEAT-02 · Withdraw a quote (S)
**Story** As an agent, I want to withdraw a quote the customer declined so that the pipeline is accurate.
**Acceptance criteria**
- New status `Withdrawn`; only `Quoted` policies can be withdrawn (else 422 `invalid_status_transition`).
- `POST /api/v1/policies/{id}/withdraw` with optional reason; Agents, Underwriters and Admins only (others 403).
- Withdrawn quotes cannot be issued; dashboard "open quotes" excludes them; status chip colour defined.
- Audit log records the change.

## FEAT-03 · Export claims to CSV (S/M)
**Story** As a claims manager, I want to export the filtered claims list to CSV for finance reconciliation.
**Acceptance criteria**
- `GET /api/v1/claims/export?status=&search=` returns `text/csv` with header row; same filters as the list.
- Only ClaimsManager and Admin (others 403). Max 10,000 rows; amounts with 2 decimals, invariant culture; dates ISO.
- Fields with commas/quotes are escaped correctly (test it). No PII beyond policyholder name.
- "Export CSV" button on the Claims page, visible only with permission, downloads `claims-YYYYMMDD.csv`.

## FEAT-04 · Nightly policy expiry job (M)
**Story** As operations, I want active policies past their expiration date to be marked Expired automatically.
**Acceptance criteria**
- A hosted `BackgroundService` runs daily at a configurable UTC time (`Jobs:PolicyExpiry:RunAtUtc`), using `TimeProvider` (testable).
- Uses `Policy.Expire(today)`; processes in batches of 200; idempotent; logs the count with `[LoggerMessage]`.
- Can be disabled via config; disabled in the `Testing` environment by default.
- Unit test with `FakeTimeProvider`; integration test that runs one iteration against SQLite.

## FEAT-05 · Multi-policy discount (M)
**Story** As a product manager, I want a 10 % discount for customers holding both an active Auto and Homeowners policy.
**Acceptance criteria**
- When quoting, if the customer has another **Active** policy of the other line, apply rating factor `MultiPolicy` × 0.90 (shown in the factor chips).
- Applies to new quotes only (no retro-rating). Minimum premium still applies after discount.
- Unit tests for both calculators; integration test proving the factor appears in quote-preview.

## FEAT-06 · Claim reserves (M)
**Story** As an adjuster, I want to set and adjust a reserve on a claim so finance can see outstanding liabilities.
**Acceptance criteria**
- New `ClaimReserve` child entity (amount, reason, setBy, setAt); current reserve = latest. Migration required.
- Set reserve allowed in `Submitted`/`UnderReview`/`Approved`; reserve cannot exceed the coverage limit (422).
- Paying or denying a claim sets the reserve to 0 automatically (history row).
- Dashboard KPI "Outstanding reserves". Claim detail shows reserve history.

## FEAT-07 · Policy renewal (L)
**Story** As an underwriter, I want to generate a renewal quote for an active policy approaching expiry.
**Acceptance criteria**
- `POST /api/v1/policies/{id}/renew` allowed when Active and within 45 days of expiration (else 422 `renewal_window`).
- Creates a new **Quoted** policy: same customer/risk/coverages, effective = prior expiration, re-rated with today's tables, `RenewalOfPolicyId` link.
- Only one open renewal per policy (422 `renewal_exists`). Effective date may be up to 45 days ahead (relax the 60-day rule appropriately).
- Policy detail shows "Renewal of …" / "Renewed by …" links; list filter "Renewals due in 45 days".

## FEAT-08 · Fraud indicators at FNOL (L)
**Story** As a claims manager, I want suspicious claims flagged at first notice of loss for SIU review.
**Acceptance criteria**
- Rules (each explainable, with code + description): loss within 30 days of policy inception; claimed amount > 80 % of coverage limit; ≥ 3 claims on the same customer in 12 months; loss reported > 30 days after loss date.
- Score = number of indicators; `SiuReferral` flag when score ≥ 2. Stored on the claim; shown as warning chips on claim detail and a filter on the list.
- Rules implemented as a strategy collection (like the rating engine) so new rules are additive. Full unit test coverage per rule.

## FEAT-09 · New product line: Renters (L)
**Story** As a product manager, I want to sell Renters insurance.
**Acceptance criteria**
- `ProductLine.Renters` with coverages PersonalProperty (mandatory), PersonalLiability (mandatory), LossOfUse; code `RE`.
- `RentersPremiumCalculator` with a property-type factor (Apartment/Condo/House) and catastrophe-state factor; minimum premium $120/year (product-specific).
- Quote wizard supports Renters (address + unit details, no dwelling coverage). Reference data drives the UI — no hard-coded lists.
- All existing tests still pass; new calculator fully unit-tested.

## FEAT-10 · Claim document attachments (L)
**Story** As an adjuster, I want to attach photos and repair estimates to a claim.
**Acceptance criteria**
- Upload (`multipart/form-data`) up to 10 MB; allow `image/jpeg`, `image/png`, `application/pdf` only (validate by content sniffing, not just extension).
- Storage behind `IDocumentStorage` (local disk implementation for dev; note Azure Blob for prod). Metadata entity + migration.
- List, download (authorised), and delete (Admin only, audited). Virus-scan hook interface (no-op implementation).
- UI: drag-and-drop on claim detail with progress and errors.

## FEAT-11 · Mid-term endorsement: change vehicle (XL)
**Story** As an agent, I want to replace the insured vehicle on an active auto policy mid-term.
**Acceptance criteria**
- `POST /api/v1/policies/{id}/endorsements/vehicle` with new vehicle + effective date within the term.
- Re-rate remaining term; additional or return premium = (new annual − old annual) × remaining days / term days, rounded with `Money.Round`.
- Policy keeps an endorsement history (version number, change summary, premium delta). Claims for losses before the endorsement date still reference the old vehicle snapshot.
- Unit tests for proration edge cases (first day, last day, leap year).

## FEAT-12 · Show expiring quotes on the dashboard (S)
**Story** As a sales manager, I want the dashboard to count only quotes that can still be issued, and to show which ones expire this week, so agents call those customers before the quote lapses.
**Acceptance criteria**
- "Open quotes" counts only `Quoted` policies whose quote is still valid, by the same rule as `Policy.IsQuoteExpired`. Quotes past their validity are no longer counted.
- New dashboard KPI **Quotes expiring in 7 days**: `Quoted` policies that are still valid now and whose quote expires within the next 7 days.
- "Now" comes from `TimeProvider`; use `Policy.QuoteValidityDays`, never a hard-coded 30.
- Boundary tests with `FakeTimeProvider`: expires in exactly 7 days (counted), in 8 days (not counted), expired one second ago (in neither figure), expires exactly now (still open).
- The new DTO field is mirrored in `client/src/types/api.ts`; the KPI card matches the existing dashboard cards.
**Notes** Read-only: no new endpoint, no migration, dashboard authorization unchanged. Keep the query SQLite-compatible (`DateTimeOffset` is stored through a binary converter there); project, then count in memory if needed. Out of scope: drill-down to a filtered policy list, changing the status of expired quotes, notifications.

## TECH-01 · SQL Server SEQUENCE for document numbers (M)
Replace the table-based `DocumentNumberGenerator` with a native SQL Server `SEQUENCE` when the provider is SQL Server, keeping the table-based implementation for SQLite. Migration creates the sequences. Both implementations covered by tests (SQL Server one may be skipped when LocalDB is unavailable).
