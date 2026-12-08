---
name: write-plan
description: Produce plan.md, the implementation plan for an accepted spec.md (Stage 3 Build, plan mode). Use in the Plan agent when asked to plan implementation of an intent/<ID>-<slug>/ change, before any code is written.
---
# Write plan.md (no code changes in this step)

Inputs: `spec.md` and `intent.md` accepted by a person (not "self-approved" — if either is not, stop and say so) in `intent/<ID>-<slug>/`, AGENTS.md. Read every file you plan to change.

Write `intent/<ID>-<slug>/plan.md`:

```markdown
# Plan: <title> (from spec.md <date>)
ID: <ID> · Size: <S|M|L> · Status: draft · Approved by: <name, date>
Build model: <Claude Sonnet|Claude Opus|Claude Fable> · Effort: <medium|high|xhigh> — <one-line reason>

## Files that change
(path — new/modified — why. Name the existing file used as the pattern to copy.)

## Human applies
(Edits to protected files the engineer makes by hand before Build: `.csproj`, `Directory.Packages.props`,
`client/package.json`, `global.json`, `.github/hooks/`. The agent cannot edit them; the `protect-paths` hook blocks it.
"None" when there are none.)

## Order of work
(Numbered small steps, each ≤ ~150 changed lines. Each step writes its tests first and runs them to see them fail,
then writes the code, then ends with the exact targeted check — one test class
(`dotnet test --project tests/<Project> --filter-class "*<Class>"`), `npm --prefix client run typecheck`, or one client
test file (`npm --prefix client test -- <file>`). The full verify runs once, after the last step.)

## Tests that prove it
(Test names per project, mapped to FR-n from spec.md.)

## Risks
(What could this break? Which step is riskiest and why? Data/migration, authorization, money/rounding, dates.)

## Alternatives considered
(Options not chosen and why.)

## Proof of done
(`powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` passes once, after the last step. The verifier
checks each changed screen as the named personas with page snapshots against the API response, plus a screenshot of
each changed screen and of each state whose layout the spec describes; list the specific observable outcomes.)
```

**Size** (the engineer sees it when approving; `code-simplifier` is skipped for S):
- **S**: about 150 changed lines or fewer in all, no schema change or migration, no new endpoint, and nothing that
  touches authorization, money/rating, claim decisions or personal data.
- **M**: bigger than S, up to a few hundred changed lines, or any one of the things S excludes.
- **L**: several areas (domain + API + UI + migration), or more than ~500 changed lines.
When in doubt, choose the larger size.

**Build model and effort** (the `Build model` line; the engineer picks them in the new Build chat before pasting the
prompt). Name the model family; use the newest version of it the engineer's tool offers. Effort is the reasoning level
where the tool lets you set it (Claude Code: `/model` or `/effort`; elsewhere the model picker's thinking setting).
- **S** → Claude Sonnet, effort `medium`: small and well specified; a faster, cheaper model does it as well.
- **M** → Claude Sonnet, effort `high`. If it touches authorization, money/rating, claim decisions, personal data or
  the schema → Claude Opus, effort `high`.
- **L** → Claude Opus, effort `high`; `xhigh` when it combines several of those risk areas (for example money and a
  migration and a workflow change), or when the plan's riskiest step is hard to test.
- **Claude Fable** (most capable, about twice Opus's price) only for an unusually hard, cross-cutting change, or when
  Opus at `xhigh` has already failed at the plan; effort `high`.
When in doubt, choose the stronger model, as with Size. Give the reason in a few words (the size and the risk areas).

**Self-check before you show the plan.** Fix the plan until every line holds:
- Every new or changed state-changing endpoint has integration tests for success, 400, 401 (no user, as in
  `tests/Meridian.IntegrationTests/PlatformTests.cs`), 403 and 422.
- Every list or filter has a test for an empty result and for a filter that matches nothing.
- Time-dependent tests use `FakeTimeProvider` (as `tests/Meridian.UnitTests/Application/ValidatorTests.cs` does);
  do not change the shared test factory to control time.
- Every protected file the change needs is under "Human applies", not in a step.
- Every file in "Files that change" was read, and every FR-n in spec.md maps to at least one test.

Let the engineer interrogate the plan: what could the change break, which step is most risky, and which other options
did you choose not to take? Iterate until an engineer who has never seen the conversation could implement the change
from the plan alone. The engineer approves by filling "Approved by" (a tech lead or architect for higher-risk changes)
and commits plan.md — never fill "Approved by" or set `Status: approved` yourself, and do not start implementing in
the same turn (the `approval-gate` hook blocks both, and blocks code edits until a person approves); it joins the audit trail and the local review checks the eventual diff against it.

End your turn with the recommended Build model and effort (from the `Build model` line), and a prompt the engineer
pastes into a **new chat** once the plan is approved, so Build starts with a small, clean context, e.g.:
"Build with Claude Opus at effort `high` (Size L: money and a migration). Prompt for the new chat: Implement
intent/<ID>-<slug>/plan.md step by step. Follow AGENTS.md; after the last step run the full verify, then the subagents
as AGENTS.md says."

During implementation, when the work departs from the plan, update plan.md in the same commit (the plan-sync hook
enforces this).
