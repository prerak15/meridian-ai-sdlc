# Review instructions (Meridian Policy & Claims)

Used by the local AI review (the `reviewer` subagent in `.claude/agents/reviewer.md`) and as the checklist for the
engineer. Review happens on this machine before the engineer accepts the change — nothing is pushed. Findings never
approve a change on their own; the engineer (or a tech lead for higher-risk code) does.

## Passes
Run three passes and tag every finding with its pass:
- **Bugs** — logic errors, broken edge cases (term boundaries, leap years, rounding, zero/negative amounts, status
  transitions), regressions, missing error handling, provider-specific queries that will fail on SQLite.
- **Security** — missing `[Authorize(Policy=…)]`, UI permission not mirrored, PII in logs or errors, secrets, trusting
  client-supplied amounts, injection, over-posting.
- **Compliance** — the change matches `intent/<ID>-<slug>/spec.md` (every FR-n implemented and tested), `plan.md`
  (files, order, tests) and our design principles (CLAUDE.md architecture, the skills in `.github/skills/`); migration
  present for schema changes; audit trail intact.

## What Important means here
Important = would mis-price a policy, mis-pay a claim, break behaviour, leak data, bypass authorization, or breach a
written policy/skill. Naming, formatting and style are **Nits**.

## Cap the nits
Report at most five nits; summarise the rest as a count.

## Do not report
`**/Migrations/*.Designer.cs`, `AppDbContextModelSnapshot.cs`, `client/package-lock.json`, and anything
`powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` (macOS/Linux: `./scripts/verify.sh`) or the hooks already enforce (formatting, lint, analyzer warnings, architecture tests).

## Feed back
When a review flags a mistake for the second time, propose the exact line to add under "Things Claude gets wrong" in
CLAUDE.md (AGENTS.md). Also flag when the change has made CLAUDE.md or a skill outdated.
Once a month the tech lead tunes this file by rating findings and adjusting the nit cap.
