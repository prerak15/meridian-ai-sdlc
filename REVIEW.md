# Review instructions (Meridian Policy & Claims)

Used by AI review (Copilot code review, the `reviewer` agent, `/review`) and as the checklist for human reviewers.
Findings never approve or block a PR on their own; a code owner approves via branch protection.

## Passes
Run three passes and tag every finding with its pass:
- **Bugs** — logic errors, broken edge cases (term boundaries, leap years, rounding, zero/negative amounts, status
  transitions), regressions, missing error handling, provider-specific queries that will fail on SQLite.
- **Security** — missing `[Authorize(Policy=…)]`, UI permission not mirrored, PII in logs or errors, secrets, trusting
  client-supplied amounts, injection, over-posting.
- **Compliance** — the diff matches `intent/<ID>/spec.md` (every FR-n implemented and tested) and `plan.md` (files, order,
  tests); architecture and skills (`.github/skills/`) followed; migration present for schema changes; audit trail intact.

## What Important means here
Important = would mis-price a policy, mis-pay a claim, break behaviour, leak data, bypass authorization, or breach a
written policy/skill. Naming, formatting and style are **Nits**.

## Cap the nits
Report at most five nits; summarise the rest as a count.

## Do not report
`**/Migrations/*.Designer.cs`, `AppDbContextModelSnapshot.cs`, `client/package-lock.json`, and anything CI already
enforces (formatting, lint, analyzer warnings, architecture tests).

## Feed back
If the same mistake is found a second time, propose the exact line to add under "Things the AI gets wrong" in AGENTS.md.
If the change makes AGENTS.md or a skill outdated, say so.
