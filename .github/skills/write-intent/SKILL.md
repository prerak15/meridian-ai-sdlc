---
name: write-intent
description: Capture a new idea, ticket, bug or incident as intent.md (Stage 1 Plan of the AI-native SDLC). Use whenever someone describes a problem, feature idea, backlog item (FEAT-xx) or production issue that should become work.
---
# Write intent.md

Owner: Product owner for Meridian Policy & Claims. Template version 1.0.

1. Let the originator describe the problem in their own words. Ask the questions an analyst would ask, one or two at a
   time, until the idea is concrete: who is affected, what they cannot do today, what better looks like, constraints,
   what is out of scope, how success is measured.
2. Do **not** propose a technical design here. Intent is *what* and *why*, not *how*.
3. Write `intent/<ID>-<kebab-slug>/intent.md` using exactly this template (ID = backlog id such as FEAT-02, or
   `BUG-<yyyymmdd>-<slug>` / `INC-<yyyymmdd>-<slug>` for bugs and incidents):

```markdown
# Intent: <short title>
ID: <ID> · Author: <name (role)> · Date: <yyyy-mm-dd> · Status: draft
Source: <idea | ticket link | incident/alert link>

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
4. Read it back to the originator and correct anything misunderstood. Status stays `draft` until the product owner
   accepts it (the accept is the merge of the intent PR / commit).
