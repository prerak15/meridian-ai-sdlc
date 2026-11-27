---
name: write-plan
description: Produce plan.md, the implementation plan for an accepted spec.md (Stage 3 Build, plan mode). Use when asked to plan implementation of an intent/<ID>/ change, before any code is written.
---
# Write plan.md (no code changes in this step)

Inputs: accepted `spec.md` and `intent.md` in `intent/<ID>-<slug>/`, `AGENTS.md`. Read every file you plan to change.

Write `intent/<ID>-<slug>/plan.md`:

```markdown
# Plan: <title> (from spec.md <date>)
ID: <ID> · Status: draft · Approved by: <name, date>

## Files that change
(path — new/modified — why. Name the existing file used as the pattern to copy.)

## Order of work
(Numbered small steps, each ≤ ~150 changed lines, each ending with the exact verify command.)

## Tests that prove it
(Test names per project, mapped to FR-n from spec.md. Write them before the code in each step.)

## Risks
(What could this break? Which step is riskiest and why? Data/migration, authorization, money/rounding, dates.)

## Alternatives considered
(Options not chosen and why.)

## Proof of done
(`./scripts/verify.ps1` passes; UI checked as personas …; specific observable outcomes.)
```
Then interrogate your own plan: what could break, which step is most risky, what would a reviewer object to? Revise
until an engineer who never saw this conversation could implement it from the plan alone. Stop and ask the human to
approve. During implementation, if the work departs from the plan, update plan.md in the same commit.
