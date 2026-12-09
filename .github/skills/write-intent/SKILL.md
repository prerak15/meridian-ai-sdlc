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
(Only what the originator or product owner must decide; give the options and your recommendation in the question. Ask
each in chat before you stop and record the reply under it as `Answer (<name>, <yyyy-mm-dd>): <their exact words>`;
never answer one yourself. spec.md waits until every one is answered (question-gate). "None" when there are none.)
1. <question>
   Answer (<name>, <yyyy-mm-dd>): <their exact words>
```
4. Read it back to the originator and correct anything misunderstood. Then ask them every open question that is left,
   word for word, one or two at a time (Claude Code: the AskUserQuestion tool; Copilot: in your reply), and record each
   reply under its question as `Answer (<name>, <yyyy-mm-dd>): <their exact words>`. Never answer or decide one
   yourself. A question they want to leave open stays unanswered: `question-gate` keeps spec.md from being written
   until it is answered, and `stop-gate` keeps your turn from ending without asking it.
5. Commit intent.md on the change branch (`feat/<ID>-<slug>`). Author and timestamp join the record. Status stays
   `draft` until the product owner accepts it by setting `Status: accepted` (committed with their name) — that decision
   is what starts Stage 2.
6. **Stop here.** End your turn with: every open question still unanswered, word for word; that intent.md is ready
   for the product owner, who accepts it by replacing `Status: draft` with
   `Status: accepted · Accepted by: <name>, <yyyy-mm-dd>`; and the next stage — the Spec model and effort from
   "Claude models" in AGENTS.md and the Stage 2 prompt from `docs/ai-sdlc/STAGE-PROMPTS.md`, for a new chat. Never set
   `Status: accepted` yourself, even if asked (the `approval-gate` hook blocks it), and do not start the spec.
