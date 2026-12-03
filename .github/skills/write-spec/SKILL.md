---
name: write-spec
description: Turn an accepted intent.md into a requirements and design spec.md (Stage 2 Design). Use when asked to write a spec, requirements or design for an intent/<ID>-<slug>/ folder. Invoke as /write-spec <folder> — the codified slash command for the design pass.
---
# Write spec.md from an accepted intent.md

Owner: Tech lead. Version 1.0.

Inputs: `intent/<ID>-<slug>/intent.md` (must have `Status: accepted`, set by a person — if it is
draft or was accepted by an AI ("self-approved"), stop and say so) and AGENTS.md.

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

## Answers to intent open questions
## Areas of concern  ⚠
(Each: the concern, which policy/skill it relates to, options, recommendation, who must decide.
 Flag anything where policies conflict or the intent is ambiguous. Never silently resolve these.)

## Out of scope
```
Finish by listing the areas of concern for the product owner to resolve with each named policy owner. Commit spec.md
alongside intent.md — the pair records what was asked for and what was decided. The product owner (with a tech lead
for higher-risk changes) accepts the spec by setting `Status: accepted`; that acceptance starts Stage 3 (plan mode).
**Stop here**: leave `Status: draft`, end your turn and ask for review. Never accept the spec yourself (the
`approval-gate` hook blocks it) and do not start the plan in the same turn.
