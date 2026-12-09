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
as `Answer (<name>, <yyyy-mm-dd>): <their exact words>`. plan.md waits until every one is answered (question-gate).
The intent's open questions are answered in intent.md, not here.)

## Out of scope
