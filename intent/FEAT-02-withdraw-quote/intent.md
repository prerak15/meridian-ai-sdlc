# Intent: Withdraw a quote the customer declined
ID: FEAT-02 · Author: Example Agent (sales) · Date: 2026-11-27 · Status: draft (example — accept or edit before use)
Source: backlog docs/ai-sdlc/FEATURE-BACKLOG.md

## Problem
When a customer declines a quote, it stays "Quoted" until it silently expires after 30 days. The dashboard's
"open quotes" count and the policy list overstate the pipeline, and agents cannot record why the customer said no.

## Proposed outcome
An agent or underwriter can mark a quote as withdrawn with an optional reason. Withdrawn quotes no longer count as open,
cannot be issued, and show a distinct status everywhere quotes are listed.

## Affected users and systems
Agents, Underwriters, Admins (action). Everyone (visibility). Policies API, policy list/detail screens, dashboard.

## Constraints
Only quotes can be withdrawn — never in-force policies (cancellation is a different, regulated process).
The change must be recorded in the audit trail with who and when. No PII in the reason field guidance.

## Success measures
"Open quotes" on the dashboard matches agents' real pipeline; withdrawn reasons can be reviewed by sales leadership.

## Out of scope
Reporting on withdrawal reasons; re-opening a withdrawn quote.

## Open questions
1. Should the reason be free text or a fixed list (price, coverage, went elsewhere, other)?
2. Can ClaimsAdjusters see withdrawn quotes in lists, or should they be hidden by default?
