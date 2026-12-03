---
name: write-plan
description: Produce plan.md, the implementation plan for an accepted spec.md (Stage 3 Build, plan mode). Use in the Plan agent when asked to plan implementation of an intent/<ID>-<slug>/ change, before any code is written.
---
# Write plan.md (no code changes in this step)

Inputs: `spec.md` and `intent.md` accepted by a person (not "self-approved" — if either is not, stop and say so) in `intent/<ID>-<slug>/`, CLAUDE.md. Read every file you plan to change.

Write `intent/<ID>-<slug>/plan.md`:

```markdown
# Plan: <title> (from spec.md <date>)
ID: <ID> · Status: draft · Approved by: <name, date>

## Files that change
(path — new/modified — why. Name the existing file used as the pattern to copy.)

## Order of work
(Numbered small steps, each ≤ ~150 changed lines, each ending with the exact targeted check — one test project/class,
client typecheck or one test file. The full verify runs once, after the last step.)

## Tests that prove it
(Test names per project, mapped to FR-n from spec.md. Write them before the code in each step.)

## Risks
(What could this break? Which step is riskiest and why? Data/migration, authorization, money/rounding, dates.)

## Alternatives considered
(Options not chosen and why.)

## Proof of done
(`powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` (macOS/Linux: `./scripts/verify.sh`) passes; UI checked as personas …; specific observable outcomes.)
```
Let the engineer interrogate the plan: what could the change break, which step is most risky, and which other options
did you choose not to take? Iterate until an engineer who has never seen the conversation could implement the change
from the plan alone. The engineer approves by filling "Approved by" (a tech lead or architect for higher-risk changes)
and commits plan.md — never fill "Approved by" or set `Status: approved` yourself, and do not start implementing in
the same turn (the `approval-gate` hook blocks both, and blocks code edits until a person approves); it joins the audit trail and the local review checks the eventual diff against it.
During implementation, when the work departs from the plan, update plan.md in the same commit (the plan-sync hook
enforces this).
