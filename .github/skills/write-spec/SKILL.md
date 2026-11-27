---
name: write-spec
description: Turn an accepted intent.md into a requirements and design spec.md (Stage 2 Design). Use when asked to write a spec, requirements, or design for an intent/<ID>/ folder.
---
# Write spec.md from an accepted intent.md

Owner: Tech lead. Version 1.0.

Inputs: `intent/<ID>-<slug>/intent.md` (must have Status: accepted — if not, stop and say so), `AGENTS.md`, and the
policy skills: `insurance-domain-rules`, `secure-api-endpoint`, `ef-core-schema-change`, `vue-ui-standards`.
Read the code areas the intent touches before writing. Do **not** edit source code in this stage.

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
Finish by listing the areas of concern for the product owner to resolve with the policy owner. The product owner
accepts the spec (Status: accepted) — that acceptance starts Stage 3 (plan).
