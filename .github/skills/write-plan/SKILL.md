---
name: write-plan
description: Produce plan.md, the implementation plan for an accepted spec.md (Stage 3 Build, plan mode). Use when asked to plan implementation of an intent/<ID>-<slug>/ change, before any code is written. Invoke as /write-plan <folder>, in Agent mode.
---
# Write plan.md (no code changes in this step)

Run in Agent mode: you write plan.md and record answers in intent.md and spec.md. If you cannot edit files (Copilot's
built-in Plan agent is read-only), stop and tell the engineer to run the same prompt in Agent mode.

Inputs: `spec.md` and `intent.md` accepted by a person in the file (not "self-approved" — if either is not, stop and say so; a saved, uncommitted acceptance counts) in `intent/<ID>-<slug>/`, AGENTS.md. Read every file you plan to change.

**First, the open questions.** Every open question in intent.md and every area of concern in spec.md needs an `Answer`
line from the engineer. If one has none, ask it word for word in your reply, then end your turn, and record the reply
under it as `Answer (<name>, <yyyy-mm-dd>): <their exact words>`.
Never answer one yourself. `question-gate` blocks plan.md until all are answered.

Write `intent/<ID>-<slug>/plan.md`:

```markdown
# Plan: <title> (from spec.md <date>)
ID: <ID> · Size: <S|M|L> · Status: draft · Approved by: <name, date>
Build model: <Claude Sonnet|Claude Opus|Claude Fable> · Effort: <medium|high|xhigh> — <one-line reason>

## Files that change
(path — new/modified — why. Name the existing file used as the pattern to copy.)

## Human applies
(Edits to protected files the engineer makes by hand before Build, as the exact change: `.csproj`, `Directory.*.props`,
`client/package.json`, `package-lock.json`, `global.json`, `scripts/`, `.github/hooks/`, `.vscode/settings.json`. The
agent cannot change them; the `protect-paths` hook blocks it. Other files the agent may change (lint and test
configuration, agents, skills, AGENTS.md); the reviewer lists them under "Governance files changed". "None" when there
are none.)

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

## Open questions
(Anything the engineer must decide before Build. Ask each in chat before you stop and record the reply under it as
`Answer (<name>, <yyyy-mm-dd>): <their exact words>[ → <the option chosen, copied from the question>]`. Code waits until every one is answered (question-gate). "None"
when there are none.)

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
prompt): choose them from "Claude models" in AGENTS.md, by the Size you chose and the risk areas the change touches.
Give the reason in a few words (the size and the risk areas).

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
and saves plan.md — never fill "Approved by" or set `Status: approved` yourself, and do not start implementing in
the same turn (the `approval-gate` hook blocks both, and blocks code edits until a person has approved the plan); it joins the audit trail and the local review checks the eventual diff against it.

End your turn with every open question in plan.md still unanswered, word for word (`stop-gate` checks; code waits for
the answers), the approval line — replace `Status: draft · Approved by: <name, date>` with
`Status: approved · Approved by: <name>, <yyyy-mm-dd>` — the recommended Build model and effort (from the `Build model`
line), and a prompt the engineer pastes into a **new chat** once the plan is approved, so Build starts with a small,
clean context (the Stage 4 prompt in `docs/ai-sdlc/STAGE-PROMPTS.md`), e.g.:
"Build with Claude Opus at effort `high` (Size L: money and a migration). Prompt for the new chat: Implement
intent/<ID>-<slug>/plan.md step by step. Follow AGENTS.md; after the last step run the full verify, then the subagents
as AGENTS.md says."

During implementation, when the work departs from the plan, update plan.md in the same commit (the plan-sync hook
enforces this).
