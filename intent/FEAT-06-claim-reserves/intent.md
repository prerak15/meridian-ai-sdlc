# Intent: Claim reserves
ID: FEAT-06 · Author: Claude (drafted with prerak, engineer, from the ticket) · Date: 2026-12-09
Status: accepted · Accepted by: prerak, 2026-12-09
Source: ticket FEAT-06

## Problem
Adjusters cannot record how much they expect an open claim to cost. Today a claim carries its coverage limit, an
approved amount once approved, and a paid amount once paid, but nothing for the period before a decision. Finance
therefore has no figure for outstanding liabilities on open claims, and nobody can see how the expected cost of a
claim changed over time or why.

## Proposed outcome
- A ClaimsAdjuster, ClaimsManager or Admin can set a reserve on a claim that is Submitted, Under review or Approved,
  and adjust it later. Each change records the amount, a required reason, who set it and when.
- The claim's current reserve is the most recent one. The claim detail screen shows the current reserve and the full
  reserve history (amount, reason, who, when), newest first.
- A reserve can never exceed the claim's coverage limit; trying to do so is refused with a clear business-rule
  message.
- When a claim is paid or denied, its reserve drops to $0 automatically, and that drop appears in the history with a
  system reason, so nothing stays reserved on a settled claim.
- The dashboard shows a new KPI, **Outstanding reserves**: the total current reserve across claims, to the cent,
  visible to everyone who can see the dashboard today.
- Agents and Underwriters can see reserves but cannot change them.

## Affected users and systems
- ClaimsAdjuster, ClaimsManager, Admin: set and adjust reserves.
- Agent, Underwriter: view only (claim detail, dashboard).
- Finance (through the dashboard figure): reads outstanding liabilities.
- Areas: claim workflow, claim detail screen, dashboard, audit trail, database.

## Constraints
- No reserve authority limit for now: any permitted user can set any reserve up to the coverage limit (unlike
  settlements, where amounts above $25,000 need a ClaimsManager).
- Reserve history is a financial record: rows are never edited or deleted, and every change is in the audit trail.
- Amounts are in dollars and cents, never negative.
- Must not change the existing claim workflow (submit, assign, approve, deny, pay, close) or its permissions.
- The app runs on SQL Server; the tests run on SQLite. Both must work.
- No PII in reasons is expected; reasons must not be written to logs.

## Success measures
- Finance can read the total outstanding reserves from the dashboard without a spreadsheet.
- For any claim, the history answers "what did we expect this to cost, when, and why did it change".
- Paid, denied and closed claims never contribute to Outstanding reserves.
- Every reserve change appears in the audit log with the user who made it.

## Out of scope
- Reserve authority limits or approval of large reserves.
- Separate reserve types (indemnity versus expense), recoveries, salvage or subrogation.
- Reserve reports, exports or trends beyond the one dashboard figure.
- Back-filling reserves for existing claims.
- Notifications when a reserve changes.

## Open questions
1. Existing open claims have no reserve. Should they show "No reserve set" and count as $0 in Outstanding reserves?
2. Can a permitted user set a reserve of exactly $0 manually (e.g. "expect no payment"), or must a manual reserve be
   above $0?
3. When a claim is approved for an amount, should the reserve be required to match, or at least not be below, the
   approved amount, or is it left to the adjuster?
4. Should a reserve be required before a claim can be approved?
