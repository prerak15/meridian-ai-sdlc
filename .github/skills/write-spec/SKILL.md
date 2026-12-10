---
name: write-spec
description: Turn an accepted intent.md into a requirements and design spec.md (Stage 2 Design). Use when asked to write a spec, requirements or design for an intent/<ID>-<slug>/ folder. Invoke as /write-spec <folder> — the codified slash command for the design pass.
---
# Write spec.md from an accepted intent.md

Owner: Tech lead. Version 1.0.

Inputs: `intent/<ID>-<slug>/intent.md` (must have `Status: accepted`, set and committed by a person — if it is
draft, accepted only in the working copy, or accepted by an AI ("self-approved"), stop and say so) and AGENTS.md.

**First, the intent's open questions.** If any has no `Answer` line, ask the engineer each one, word for word, one or
two at a time, in your reply, then end your turn, and record each reply
under its question in intent.md as `Answer (<name>, <yyyy-mm-dd>): <their exact words>`. Never answer them yourself and
never answer them in spec.md: the spec follows the recorded answers. `question-gate` blocks spec.md until all are
answered.

Read the attached intent.md and produce a requirements and design spec for integrating it into the existing codebase.
Apply the organisation's skills so the spec conforms to our standards: **brand-guidelines**, **secure-api-endpoint**
(security), **insurance-compliance** (compliance), **vue-ui-standards** (UX), plus **insurance-domain-rules** and
**ef-core-schema-change**. Read the code areas the intent touches. Document the spec fully as spec.md, ready to hand to
the engineering team. Describe clearly any areas of concern, especially where you cannot satisfy contradicting
policies. Do **not** edit source code in this stage.

Write `intent/<ID>-<slug>/spec.md`:

```markdown
# Spec: <title>
ID: <ID> · From: intent.md (<date>) · Status: draft · Skills applied: <names + versions>

## Requirements
### Functional (numbered, testable)
FR-1 Given … when … then …
### Non-functional
(security, audit, performance, accessibility, compatibility)

## Design
### Domain        (entities, methods, invariants, new BusinessRuleException codes)
### Application   (use cases: request / validator / handler; DTO changes)
### API           (verb, route, authorization policy, status codes, ProblemDetails codes)
### Persistence   (entity configuration, migration name, data backfill, SQLite portability)
### Client        (types, api functions, permissions, views/components, empty/loading/error states)

## Areas of concern  ⚠
(Number them C1, C2 … at the start of a line. Each: the concern, which policy/skill it relates to, options (indented
a, b …), recommendation, who must decide, and the question that decides it. Flag anything where policies conflict or
the intent is ambiguous. Never silently resolve these: ask each in chat before you stop and record the reply under it
as `Answer (<name>, <yyyy-mm-dd>): <their exact words>[ → <the option chosen, copied from the question>]`. plan.md waits until every one is answered (question-gate).
The intent's open questions are answered in intent.md, not here.)

## Out of scope
```
Finish by asking the engineer each area of concern as a question, word for word, in your reply, then end your turn, and
record each reply under it as `Answer (<name>, <yyyy-mm-dd>): <their exact words>`; the product owner settles them
with each named policy owner. Never decide one yourself. spec.md sits beside intent.md — the pair records what was
asked for and what was decided. The product owner (with a tech lead for higher-risk changes) accepts the spec by
replacing `Status: draft` with `Status: accepted · Accepted by: <name>, <yyyy-mm-dd>` and committing it from their own
terminal (never yours: the hooks refuse it); that commit starts Stage 3
(plan mode). **Stop here**: leave `Status: draft` and end your turn with every area of concern still unanswered, word
for word (`stop-gate` checks), the acceptance line, and the next stage — the Plan model and effort from "Claude models"
in AGENTS.md and the Stage 3 prompt from `docs/ai-sdlc/STAGE-PROMPTS.md`, for a new chat. Never accept the spec
yourself (the `approval-gate` hook blocks it) and do not start the plan in the same turn.
