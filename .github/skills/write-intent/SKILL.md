---
name: write-intent
description: Capture an idea or a ticket as intent.md (Stage 1 Plan of the AI-native SDLC). Use whenever someone describes a problem, feature idea, bug or backlog ticket (FEAT-xx) that should become work. Invoke as /write-intent.
---
# Write intent.md

Owner: Product owner for Meridian Policy & Claims. Template version 1.0.

1. Let the originator describe the problem in their own words. Ask the questions an analyst would ask, one or two at a
   time, until the idea is concrete: who is affected, what they cannot do today, what better looks like, constraints,
   what is out of scope, how success is measured.
2. Do **not** propose a technical design here. Intent is *what* and *why*, not *how*.
3. Write `intent/<ID>-<kebab-slug>/intent.md` using exactly this template (ID = ticket id such as FEAT-02, or
   `BUG-<yyyymmdd>-<slug>` for a bug):

```markdown
# Intent: <short title>
ID: <ID> · Author: <name (role)> · Date: <yyyy-mm-dd> · Status: draft
Source: <idea | ticket id>

## Problem
<What is wrong or missing today, for whom, with evidence (numbers, quotes, tickets).>

## Proposed outcome
<What better looks like from the user's point of view. Observable, testable.>

## Affected users and systems
<Personas (Agent, Underwriter, ClaimsAdjuster, ClaimsManager, Admin, policyholder) and systems/areas.>

## Constraints
<Regulatory, security/PII, performance, compatibility, deadlines, "must not change X".>

## Success measures
<How we will know it worked.>

## Out of scope
## Open questions
1. ...
```
4. Read it back to the originator and correct anything misunderstood.
5. Commit intent.md on the change branch (`feat/<ID>-<slug>`). Author and timestamp join the record. Status stays
   `draft` until the product owner accepts it by setting `Status: accepted` (committed with their name) — that decision
   is what starts Stage 2.
6. **Stop here.** End your turn by telling the originator that intent.md is ready for the product owner. Never set
   `Status: accepted` yourself, even if asked (the `approval-gate` hook blocks it), and do not start the spec.
