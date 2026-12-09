# Spec: Claim reserves
ID: FEAT-06 · From: intent.md (2026-12-09) · Status: approved · Skills applied: brand-guidelines 1.0, secure-api-endpoint 1.0, insurance-compliance 1.0, vue-ui-standards 1.0, insurance-domain-rules 1.0, ef-core-schema-change 1.0

## Requirements
### Functional (numbered, testable)
FR-1 Given a claim in status Submitted, Under review or Approved and a user with role ClaimsAdjuster, ClaimsManager or
Admin, when they set a reserve with an amount from $0.00 up to and including the claim's coverage limit and a
non-blank reason, then a reserve history entry is added (amount, reason, user name, time, kind "Manual") and it
becomes the claim's current reserve.
FR-2 Given a claim with a current reserve, when a permitted user sets a new reserve, then a new history entry is
added and becomes the current reserve. Earlier entries are unchanged. Setting the same amount again with a new reason
is allowed and recorded.
FR-3 Given a reserve amount above the claim's coverage limit, when it is submitted, then the request is refused with
422 and code `reserve_exceeds_limit`, and nothing is saved.
FR-4 Given a claim in status Paid, Denied or Closed, when a reserve is submitted, then the request is refused with
422 and code `reserve_not_allowed`, and nothing is saved.
FR-5 Given a negative amount, an amount with more than 2 decimal places, a blank reason, or a reason longer than 1,000
characters, when it is submitted, then the request is refused with 400 and a field error, and nothing is saved.
FR-6 Given a user with role Agent or Underwriter, when they submit a reserve, then the API returns 403. Given no
authenticated user, it returns 401.
FR-7 Given a claim with a current reserve above $0, when the claim is paid, then in the same save a history entry of
$0.00 with kind "ReleasedOnPayment" and reason "Reserve released: claim paid." is added, by the user who recorded the
payment, and the current reserve becomes $0.00.
FR-8 Given a claim with a current reserve above $0, when the claim is denied, then in the same save a history entry of
$0.00 with kind "ReleasedOnDenial" and reason "Reserve released: claim denied." is added, by the user who denied it,
and the current reserve becomes $0.00.
FR-9 Given a claim with no reserve, or a current reserve of exactly $0, when it is paid or denied, then no release
entry is added (nothing was reserved). Pay, deny, approve, assign and close otherwise behave exactly as today.
FR-10 Given any claim, when anyone authenticated opens the claim detail screen, then it shows the current reserve
("No reserve set" when there is none) and the reserve history, newest first, with amount, reason, who and when.
Automatic release entries are labelled "Automatic" in text.
FR-11 Given the dashboard, when anyone authenticated opens it, then it shows an **Outstanding reserves** KPI equal to
the sum of the current reserve of every claim in status Submitted, Under review or Approved, to the cent. Claims with
no reserve count as $0. Paid, Denied and Closed claims never count.
FR-12 Given a reserve entry is saved (manual or automatic), then the audit log has a `Created` row for the
`ClaimReserve` with the acting user and correlation id. When the current reserve changes, it also has an `Updated` row
for the `Claim` showing the old and new `CurrentReserve`.
FR-13 Given two users adjust the same claim's reserve at the same time, when the second save happens, then it is
refused with 409 ("The record was changed by another user. Reload and try again.") and the first change stands.

### Non-functional
- **Security**: new endpoint behind `[Authorize(Policy = Policies.HandleClaims)]` (roles ClaimsAdjuster,
  ClaimsManager, Admin: exactly the intent's set). No new policy. The amount is validated and rounded server-side.
- **Audit**: `ClaimReserve` is an `AuditableEntity` and the change goes through EF, so the auditing interceptor records
  it. No hand-written audit rows. History rows are never updated or deleted by application code, and no endpoint
  edits or deletes them.
- **PII/logging**: reserve reasons are never written to logs or put into ProblemDetails messages. Log claim ids and
  claim numbers only.
- **Compatibility**: additive only. A new endpoint, new fields on `ClaimDto` and `DashboardSummaryDto`, a new table
  and a nullable column. No API version bump. Existing clients ignore the new fields.
- **Portability**: every query runs on SQL Server and SQLite. No SQL `Sum` over decimals.
- **Performance**: the dashboard adds one projection of `CurrentReserve` for open claims (a few hundred rows today),
  summed in memory. The claim detail adds one `Include`.
- **Accessibility**: the reserve dialog inputs have labels. The "Automatic" marker is text, not colour alone. Any new
  icon-only button has an `aria-label`.

## Design
### Domain
- New enum `ReserveChangeKind { Manual, ReleasedOnPayment, ReleasedOnDenial }` in `Domain/Claims/Enums.cs`, persisted
  as a string.
- New child entity `ClaimReserve : AuditableEntity` (`Domain/Claims/ClaimReserve.cs`). It has a private EF constructor
  and an internal constructor `(decimal amount, string reason, ReserveChangeKind kind, string setBy, DateTimeOffset setAt)`.
  Its properties have private setters: `ClaimId`, `Amount`, `Reason`, `Kind`, `SetBy`, `SetAt`. It has no mutating
  methods: entries are immutable once created.
- `Claim` gets:
  - `public const int ReserveReasonMaxLength = 1000;`
  - `public decimal? CurrentReserve { get; private set; }`: null means no reserve has ever been set.
  - `private readonly List<ClaimReserve> _reserves` and `IReadOnlyCollection<ClaimReserve> Reserves`.
  - `public ClaimReserve SetReserve(decimal amount, string reason, string setBy, DateTimeOffset now)`:
    1. The status must be Submitted, UnderReview or Approved, else
       `BusinessRuleException("reserve_not_allowed", "A reserve can only be set on a claim that is submitted, under review or approved.")`.
    2. `Guard.NotNegative(amount, "Reserve")` (reuses `must_not_be_negative`), then `Money.Round`.
    3. If the rounded amount is above `CoverageLimit`:
       `BusinessRuleException("reserve_exceeds_limit", "A reserve cannot be more than the claim's coverage limit of $25,000.00.")`.
       The limit is formatted en-US as `$1,234.56` (see concern C6).
    4. `Guard.NotBlank(reason, "Reserve reason")`, then add an entry of kind `Manual` and set `CurrentReserve`.
  - A private `ReleaseReserve(ReserveChangeKind kind, string reason, string actor, DateTimeOffset now)`, called only
    when `CurrentReserve > 0`. It adds a $0.00 entry and sets `CurrentReserve = 0`.
  - Signature changes (no change to the allowed transitions):
    - `Deny(string reason)` becomes `Deny(string reason, string actor, DateTimeOffset now)`.
    - `RecordPayment(DateTimeOffset now)` becomes `RecordPayment(DateTimeOffset now, string actor)`.

    Each calls `ReleaseReserve` after its existing status change. Callers to update: the two handlers,
    `DemoDataSeeder` and `ClaimTests`.
- New BusinessRuleException codes: **`reserve_exceeds_limit`**, **`reserve_not_allowed`**. The existing
  `must_not_be_negative` and `required` codes are reused for the same meanings.
- Invariants:
  - The current reserve always equals the newest entry's amount.
  - The current reserve is between 0 and `CoverageLimit` inclusive.
  - Paid and Denied claims have a current reserve of null or 0.
  - Entries are only ever appended.

### Application
- `Features/Claims/SetClaimReserve.cs`:
  - `record SetClaimReserveCommand(Guid ClaimId, decimal Amount, string Reason) : IRequest<ClaimDto>`.
  - `SetClaimReserveValidator`:
    - `Amount`: `GreaterThanOrEqualTo(0)` and `PrecisionScale(18, 2, true)`.
    - `Reason`: `NotEmpty()` and `MaximumLength(Claim.ReserveReasonMaxLength)`.
  - `internal sealed SetClaimReserveHandler`: loads the aggregate, calls
    `claim.SetReserve(request.Amount, request.Reason, user.UserName, clock.GetUtcNow())`, saves and returns
    `ClaimDto.From(claim)`. It adds no claim note (the history is the record; see Out of scope).
- `DenyClaimHandler` and `PayClaimHandler` pass `user.UserName` (and `now`) into the new domain signatures. Their notes
  are unchanged.
- `ClaimLoading.LoadAggregateAsync` adds `.Include(c => c.Reserves)`.
- DTOs:
  - New `record ClaimReserveDto(Guid Id, decimal Amount, string Reason, ReserveChangeKind Kind, string SetBy, DateTimeOffset SetAt)`.
  - `ClaimDto` gains `decimal? CurrentReserve` and `IReadOnlyList<ClaimReserveDto> ReserveHistory`, ordered by `SetAt`
    descending, then `Id` descending as a tie-break (v7 ids are time-ordered).
  - `DashboardSummaryDto` gains `decimal OutstandingReserves`. Add it after `LossRatio`; the record is positional, so
    update the constructor call.
- `GetDashboardSummaryHandler` computes `OutstandingReserves` like the existing `paidLosses`:
  `db.Claims.Where(c => OpenClaimStatuses.Contains(c.Status) && c.CurrentReserve != null).Select(c => c.CurrentReserve!.Value).ToListAsync()`,
  then `.Sum()` in memory.

### API
| Verb | Route | Policy | Body | Responses |
|---|---|---|---|---|
| POST | `api/v1/claims/{id:guid}/reserves` | `HandleClaims` | `SetReserveRequest(decimal Amount, string Reason)` | 200 `ClaimDto` · 400 validation · 401 · 403 · 404 · 409 concurrency · 422 `reserve_exceeds_limit` / `reserve_not_allowed` / `must_not_be_negative` |

- The thin action in `ClaimsController` dispatches `SetClaimReserveCommand(id, request.Amount, request.Reason)`. Add
  `ProducesResponseType` for 400, 403, 404 and 422.
- It returns the whole `ClaimDto`, like the other workflow actions, so the screen refreshes the reserve and the history
  in one round trip.
- `GET api/v1/claims/{id}` and `GET api/v1/dashboard/summary` keep their current authorization (any authenticated
  user) and return the new fields.
- Integration tests (`tests/Meridian.IntegrationTests`):
  - Success as ClaimsAdjuster, ClaimsManager and Admin.
  - 400 for a negative amount, 3 decimal places, a blank reason and a reason of 1,001 characters.
  - 401 with no user. 403 as Agent and as Underwriter. 404 for an unknown id.
  - 422 `reserve_exceeds_limit` for limit + $0.01. Exactly the limit succeeds.
  - 422 `reserve_not_allowed` on a paid claim.
  - Pay and deny release the reserve, and history and audit rows exist.
  - The dashboard total excludes paid, denied and closed claims and counts claims with no reserve as $0.

### Persistence
- `ClaimReserveConfiguration` (in `ClaimConfiguration.cs`, next to `ClaimNoteConfiguration`):
  - Table `ClaimReserves`. `Amount` `decimal(18,2)` (global convention). `Reason` max length 1000, required.
  - `Kind` string, max length 30. `SetBy` max length 256, required. `SetAt` required.
  - `ConfigureAuditable()`.
- `ClaimConfiguration`:
  - `CurrentReserve` nullable `decimal(18,2)`.
  - `HasMany(c => c.Reserves).WithOne().HasForeignKey(r => r.ClaimId).OnDelete(DeleteBehavior.Restrict)`. This is
    Restrict, not Cascade like notes: reserve history is a financial record and claims are never hard-deleted.
  - Field access mode on the `Reserves` navigation. An index on `ClaimId`, which EF adds for the foreign key.
- Migration **`AddClaimReserves`**, generated with the `dotnet ef migrations add` command in AGENTS.md:
  - A new table plus one nullable column on `Claims`.
  - Purely additive, so it is backwards compatible with the running version.
  - No data backfill: existing claims get `CurrentReserve = NULL` (out of scope per intent).
- SQLite portability: no raw SQL. The decimal total is summed in memory (above). Ordering by `SetAt` happens in memory
  on the loaded aggregate, not in SQL, so SQLite's `DateTimeOffset` ordering limits don't apply.
- `verify` must report no pending model changes.

### Client
- `types/api.ts`:
  - `export type ReserveChangeKind = 'Manual' | 'ReleasedOnPayment' | 'ReleasedOnDenial'`.
  - `interface ClaimReserve { id; amount: number; reason: string; kind: ReserveChangeKind; setBy: string; setAt: string }`.
  - `Claim` gains `currentReserve: number | null` and `reserveHistory: ClaimReserve[]`.
  - `DashboardSummary` gains `outstandingReserves: number`.
- `api/index.ts`: `claimsApi.setReserve(id, amount, reason) => post<Claim>(`/claims/${id}/reserves`, { amount, reason })`.
- Permissions: reuse `handleClaims`. No new entry, because no new API policy.
- `ClaimDetailView.vue`:
  - **Financials card**: add `KeyValue label="Reserve"` showing `formatCurrency(claim.currentReserve)`, or the text
    "No reserve set" when it is null (`data-testid="current-reserve"`).
  - **Action**: when `auth.can('handleClaims')` and the status is Submitted, UnderReview or Approved, show a tonal
    button "Set reserve" (or "Adjust reserve" when one exists) with `prepend-icon="mdi-scale-balance"` and
    `data-testid="set-reserve"`.
  - **Dialog "Set reserve"** (max-width 480):
    - Amount field: `type="number"`, `prefix="$"`, label "Reserve amount", rules required, not negative and
      ≤ coverage limit. Hint: "Up to the {formatCurrency(coverageLimit)} coverage limit".
    - Reason textarea: label "Reason", rules required and max 1000, `counter`. Hint: "Explain what changed. Don't
      include personal details."
    - Server 400 errors show inline via `useFieldErrors`. 422 and 409 errors show through `notify.error`.
    - On success, toast "Reserve set to $1,234.56" and replace `claim` with the response.
  - **New card "Reserve history"** (`data-testid="reserve-history"`), in the right-hand column above "Activity &
    notes":
    - A compact `v-table` with columns Date (`formatDateTime`), Amount (`formatCurrency`), Reason and Set by.
    - Automatic entries show a small text chip "Automatic" next to the reason.
    - Empty state: "No reserve has been set on this claim." Loading uses the page's existing skeleton. Errors use the
      page's existing load-error toast.
- `DashboardView.vue`: a new `KpiCard` with label "Outstanding reserves", value
  `formatCurrency(summary.outstandingReserves)` (to the cent, not `whole`), `icon="mdi-scale-balance"`,
  `color="secondary"` (a financial highlight per the brand guidelines) and hint "Across open claims".
- Client tests in `__tests__`:
  - The detail view hides "Set reserve" for Agent, and for a Paid claim.
  - It shows "No reserve set".
  - It renders the history newest first with the "Automatic" label.
  - The dashboard renders the KPI to the cent.

## Answers to intent open questions
Decisions on 2026-12-09 were made by prerak (engineer) in the design review.
1. **Existing open claims without a reserve**: yes. They show "No reserve set" on the claim detail screen and count as
   $0 in Outstanding reserves. No backfill.
2. **Manual reserve of exactly $0**: allowed. "Expect no payment" is a meaningful estimate, and the intent only rules
   out negatives. A manual $0 entry still needs a reason. *Decided 2026-12-09.*
3. **Reserve versus approved amount**: left to the adjuster. There is no rule and no automatic adjustment on approval,
   because the intent asks not to change the approve step. See concern C2. *Decided 2026-12-09.*
4. **Reserve required before approval**: no. Requiring one would change the existing approve step, which the intent
   rules out. *Decided 2026-12-09.*

## Areas of concern  ⚠
**C1. Agents and Underwriters see reserves.** *Policy: insurance-compliance §3 (fair claims handling), §4
(minimisation).*
- The concern: reserve figures are the insurer's internal estimate of liability. An Agent may relay them to a
  policyholder and influence a settlement negotiation. Many insurers restrict reserve visibility to claims staff and
  finance. The intent explicitly grants view access to Agents and Underwriters, and the dashboard figure goes to
  everyone.
- Options:
  - (a) As the intent says.
  - (b) Hide per-claim reserves from Agents (a new view permission and a DTO projection by role), keeping only the
    aggregate dashboard KPI.
  - (c) Hide both.
- Recommendation: (a) for this release, as written, because the intent is explicit. Ask the Compliance Officer and
  the Claims Director to confirm before release.
- Who decides: product owner with the Compliance Officer and the Claims Director.
- **Decision (2026-12-09): (a), everyone sees reserves, as in the intent.** Flag this to the Compliance Officer and
  the Claims Director before release.

**C2. Reserves on Approved claims may not match the approved amount.** *Policy: insurance-domain-rules (Claims),
insurance-compliance §3 ("payments equal approved amounts").*
- The concern: once a claim is approved, its liability is known exactly, because payment will equal `ApprovedAmount`.
  If the adjuster doesn't adjust the reserve, Outstanding reserves misstates liabilities for Approved claims, in
  either direction.
- Options:
  - (a) Leave it to the adjuster (this spec).
  - (b) On approval, automatically set the reserve to the approved amount with a system reason. This is the same
    pattern as the pay/deny release, but it adds behaviour to the approve step.
  - (c) Refuse approval when the reserve is below the approved amount. This changes the workflow.
- Recommendation: (a) now. Consider (b) as a follow-up if finance needs exact figures.
- Who decides: Claims Director.
- **Decision (2026-12-09): (a), left to the adjuster.** Option (b) remains a possible follow-up.

**C3. No reserve authority limit.** *Policy: insurance-domain-rules (adjuster authority limit $25,000 on
settlements).*
- The concern: any adjuster can reserve up to the full coverage limit, unlike settlements. The intent states this
  deliberately and lists authority limits as out of scope, so there is no conflict to resolve now. This spec records
  it because the gap is visible to auditors.
- Who decides: Claims Director (already decided in the intent; for awareness).

**C4. Free-text reasons in the audit trail.** *Policy: secure-api-endpoint §6, insurance-compliance §4.*
- The concern: the reason is stored in `ClaimReserves.Reason` and in the audit row's change JSON. The intent expects no
  PII in reasons, but it is free text, so an adjuster could type a name. This is the same exposure as the existing
  denial reasons and notes. Reasons are never logged or put in error messages.
- Mitigation: a UI hint ("Don't include personal details").
- Recommendation: accept, with the hint.
- Who decides: Compliance Officer.
- **Decision (2026-12-09): UI hint only.** No sign-off from the Compliance Officer is required before release.

**C5. Automatic release entries are attributed to the acting user.** *Policy: insurance-compliance §1
(attributable).*
- The intent asks for a "system reason". This spec records the user whose pay or deny action caused the release as
  `SetBy`, so it stays attributable. It also marks the entry `Kind = ReleasedOnPayment/ReleasedOnDenial` and shows it
  as "Automatic".
- The alternative is `SetBy = "system"`, which loses who triggered the release.
- Recommendation: the acting user, as specified.
- Who decides: product owner.
- **Decision (2026-12-09): the acting user,** with an "Automatic" label and a system reason.

**C6. Currency format in business-rule messages.** *Policy: brand-guidelines (money as `$1,234.56`).*
- The concern: existing messages use `{x:C}`, which depends on the server culture. This spec formats the new
  `reserve_exceeds_limit` message with the en-US culture explicitly, so it always reads `$25,000.00`.
- The existing messages are left as they are (out of scope), so the codebase stays slightly inconsistent.
- Who decides: tech lead.
- **Decision (2026-12-09): fixed en-US for the new message.** Existing messages are unchanged.

**C7. The release depends on pay/deny going through the domain.** If a future path sets the status without
`RecordPayment`/`Deny`, a reserve could stay on a settled claim. The dashboard also filters by open status, so the
KPI stays correct even then. No action needed. This is recorded for the reviewer.

## Out of scope
- Reserve authority limits or approval of large reserves (intent).
- Reserve types (indemnity or expense), recoveries, salvage and subrogation (intent).
- Reserve reports, exports, trends, and a reserve column on the claims list (intent: one dashboard figure only).
- Backfilling reserves for existing claims, and changing the demo seed data to add reserves (intent).
- Notifications on reserve changes (intent).
- Writing a claim note for each reserve change: the reserve history is the record.
- Changing the existing `:C` formatting in other business-rule messages (C6).
