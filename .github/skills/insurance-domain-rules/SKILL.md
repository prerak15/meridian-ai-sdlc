---
name: insurance-domain-rules
description: Meridian domain modelling standard for policies, rating, claims and money. Use whenever creating or changing domain entities, business rules, rating/premium calculations, claim workflow, or Application use cases.
---
# Insurance domain rules

Owner: Chief Underwriter / Claims Director (fictitious). Version 1.0.

## Modelling
- Business rules live in `src/Meridian.Domain`. Entities: private setters, private parameterless ctor for EF, behaviour
  methods (`policy.Issue(now)`, `claim.Approve(...)`) that validate and change state. No public setters (arch test).
- Violations throw `BusinessRuleException("snake_case_code", "Plain-English message for the user.")`. Reuse codes where
  meaning is identical (`invalid_status_transition`, `must_be_positive`, ...); new codes are listed in the spec.
- Status changes go through an explicit allowed-from list (see `Claim.EnsureStatus`). Never set status directly.
- Ids are `Guid.CreateVersion7()` set in the domain. Child entities are added through the aggregate root.

## Money and dates
- `decimal` only; round once at the boundary of each stored amount with `Money.Round` (2dp, away from zero).
- Pro-rata = amount × days / term days, using `DateOnly.DayNumber` differences; term end is exclusive.
- Policy term: `[EffectiveDate, ExpirationDate)`. A cancelled policy covers `[EffectiveDate, CancellationDate)`.
- Pass `DateTimeOffset now` / `DateOnly today` into domain methods; handlers get them from `TimeProvider`.

## Rating
- One `IPremiumCalculator` per product line; register it in `Application/DependencyInjection.cs`.
- Every adjustment is an explainable `RatingFactor(Name, Description, Multiplier)` surfaced to the user.
- Fees and taxes are added in `RatingTables.Finalize`; minimum premium applies after all factors.
- Pricing changes need unit tests proving direction and magnitude (e.g. "young driver pays more").

## Claims
- Settlement = min(max(assessed − deductible, 0), limit). Adjuster authority limit `Claim.AdjusterAuthorityLimit`;
  above it requires ClaimsManager/Admin. Notes are append-only; closed claims are immutable.

## Use cases (Application)
- One file per use case in `Features/<Area>/`: `record XCommand : IRequest<TDto>`, `XValidator`, `internal sealed XHandler`.
- Handlers: load aggregate → call domain method → `SaveChangesAsync` → return DTO. No business decisions in handlers
  beyond authorization context (e.g. passing `hasManagerAuthority`).
- Audit is automatic for `AuditableEntity`; never write audit rows by hand.
