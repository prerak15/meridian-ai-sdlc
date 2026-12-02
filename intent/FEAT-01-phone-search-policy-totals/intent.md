# Intent: Search customers by phone and show active policy totals
ID: FEAT-01 · Author: Claude (on behalf of the originator, sales operations) · Date: 2026-12-02 · Status: accepted (self-approved by Claude for this evaluation run, at the engineer's instruction, 2026-12-02)
Source: ticket FEAT-01 (docs/ai-sdlc/FEATURE-BACKLOG.md)

## Problem
Agents answer inbound calls where the caller ID is the only thing they have. The customer search only matches name,
email and customer number, so an agent has to ask the caller to identify themselves before they can find the record.
Once found, the list and the detail page show how many policies the customer has in total (quotes, cancelled and
expired included), not what is in force or what the customer pays today, so the agent opens each policy to work it out.

## Proposed outcome
- An agent types a phone number in any common format (`5125550141`, `555-0141`, `(512) 555-0141`) into the customer
  search and the matching customer is returned; punctuation and spaces are ignored.
- The customer list shows two new columns: **Active policies** (count) and **Active total premium**.
- The customer detail contact card shows the same two figures.

## Affected users and systems
Agents (primary), Underwriters, Adjusters, Managers and Admins (anyone who can read customers). Customers API list and
detail, customer list and detail screens.

## Constraints
- Must work on SQL Server and SQLite (dev and tests).
- Phone numbers are PII: they must not be logged and must not be put in URLs beyond the existing search query string.
- Money totals are decimals rounded with `Money.Round`; no SQL `Sum` over decimals.
- No dependency changes.

## Success measures
An agent finds a caller from the caller ID in one search; the in-force premium is visible without opening policies.

## Out of scope
International number formats and country-code stripping; partial matches shorter than 4 digits; sorting or filtering
by the new columns; changes to who may read customers.

## Open questions
1. Store a normalised `PhoneDigits` column, or compare normalised values in the query?
2. Does "active" mean status `Active`, or in force today (an Active policy past its expiration date until the expiry job runs)?
3. Is "total premium" the written premium or the total including fees and taxes?
