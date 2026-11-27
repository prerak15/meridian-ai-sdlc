# AI-Native SDLC Playbook — applied with Claude models in GitHub Copilot (VS Code, Windows)

This repository implements **Anthropic's *The AI-Native SDLC Playbook*** (L. Claxton, Anthropic) for a team whose
agent is **GitHub Copilot in VS Code using Claude models** rather than Claude Code. The playbook's plays are kept
as written; only the tooling is mapped. Where Copilot has no equivalent, the gap is stated and a deterministic
substitute (git hook / CI) is provided.

> Core idea from the playbook: code is no longer the bottleneck. Every stage **commits an artifact** that the next stage
> reads — `intent.md → spec.md → plan.md → diff + tests → PR with review findings → incident → intent.md` — and that
> chain of commits is the audit trail. Humans stay accountable at the gates.

## The loop in this repo

| Stage | Play | Artifact (committed) | Copilot in VS Code | Gate (human) |
|---|---|---|---|---|
| 1 Plan | Capture as intent.md | `intent/<ID>-<slug>/intent.md` | `/intent` + skill `write-intent` | Product owner accepts (merge) |
| 2 Design | Requirements & design | `spec.md` (same folder) | `/spec` + skill `write-spec` + policy skills | Product owner accepts; concerns → policy owner |
| 3 Build | Plan mode first | `plan.md` | `/plan` (Copilot **Plan** agent, read-only) + skill `write-plan` | Engineer approves ("Approved by:") ; tech lead if higher risk |
| 3 Build | Auto mode | code + tests | `/implement` in **Agent** mode with auto-approved safe commands | — (review artifacts afterwards) |
| 3 Build | CLAUDE.md | `AGENTS.md` (+ `CLAUDE.md` → it) | Loaded automatically every request | Code owners review changes |
| 3 Build | Skills | `.github/skills/*/SKILL.md` | Copilot Agent Skills | Policy owner signs off changes |
| 3 Build | Hooks (guardrails) | `scripts/guardrails/*`, `.githooks/pre-commit`, `.claude/settings.json` | git pre-commit + CI (works for any agent) | Blocks explain the route to approval |
| 3 Build | Parallel sessions & subagents | `.github/agents/*.agent.md` | Custom agents: `planner`, `researcher`, `verifier`, `reviewer`; git worktrees | — |
| 4 Test | Feedback loop | test output pasted in chat/PR | `./scripts/verify.ps1`, browser preview | — |
| 4 Test | Continuous evals | `evals/tasks/*.json` | Manual runs per model; optional CI (`agent-evals.yml`) | Config changes gated on pass rate |
| 5 Deploy | AI in PR review | `REVIEW.md`, PR thread | `/review` (`reviewer` agent), Copilot code review on PRs | Code owner via branch protection |
| 5 Deploy | Hooks as approval gates / CI-CD | `.github/workflows/ci.yml` | CI on `windows-latest` | Agent acts up to the gate, never past it |
| 6 Maintain | Closing the loop | new `intent.md` from a finding | `/intent INC-…` from an alert/ticket | Service owner triages |

## Stage 1 · Plan — capture as intent.md
1. In Copilot Chat run `/intent FEAT-02` (or describe the problem in your own words). Copilot asks analyst questions.
2. It writes `intent/FEAT-02-withdraw-quote/intent.md` from the template (`intent/_templates/intent.md`).
3. Correct anything it misunderstood. Commit on a branch `feat/FEAT-02-withdraw-quote`.
4. **Gate:** the product owner accepts (sets `Status: accepted`, merge/approve). Example: `intent/FEAT-02-withdraw-quote/`.

*Measure:* time from first conversation to committed intent.md; share of intents accepted.

## Stage 2 · Design — requirements and design in one session
1. `/spec intent/FEAT-02-withdraw-quote` — Copilot reads the intent and the affected code, applies the policy skills
   (`insurance-domain-rules`, `secure-api-endpoint`, `ef-core-schema-change`, `vue-ui-standards`) and writes `spec.md`
   with **areas of concern flagged**.
2. Work the flagged concerns first, with the named policy owner. **Gate:** product owner accepts the spec (higher risk →
   tech lead too). Commit spec.md next to intent.md.

*Measure:* intent→spec commit time; spec commits after the first plan.md commit (requirements rework).

## Stage 3 · Build
**Plan first.** `/plan intent/FEAT-02-withdraw-quote` runs in Copilot's read-only **Plan** agent. Interrogate it: *what
could this break? which step is riskiest? what did you choose not to do?* Iterate until an engineer who never saw the
chat could implement from `plan.md` alone. Record `Approved by: <name, date>` and commit.
The guardrail `approved-plan` **blocks commits of code on `feat/<ID>-…` branches without an approved plan.md**.

**Implement (auto mode).** `/implement intent/FEAT-02-withdraw-quote` in **Agent** mode. Safe commands
(`dotnet build/test`, `npm --prefix client …`) are auto-approved in `.vscode/settings.json` so the session isn't stalled
by prompts; anything else still asks. With a solid plan the implementation is often one pass. When the work departs
from the plan, plan.md is updated in the same commit.

**AGENTS.md (= the playbook's CLAUDE.md).** Under a page: commands with healthy output, conventions, architecture,
*Things the AI gets wrong*, and *Verifying your work*. **Rule: when the AI makes the same mistake twice, the correction
goes into AGENTS.md** (in the same PR).

**Skills.** Institutional knowledge that must be applied consistently lives in `.github/skills/` with a named owner
and version. Skills are advisory; anything that must always hold is backed by a guardrail or the review pass.

**Hooks / guardrails (deterministic).** `scripts/guardrails/check.mjs` runs on every commit (git hook installed by
`setup.ps1`) and in CI, so it applies whichever agent or human wrote the change:

| Rule | Blocks |
|---|---|
| `banned-dependency` | MediatR, AutoMapper, FluentAssertions, PrimeVue ≥ 5 (commercial licences) |
| `protected-path` | Editing existing migrations / model snapshot (except snapshot alongside a new migration) |
| `time-provider` | `DateTime.Now/UtcNow` in Domain or Application |
| `secret` | Private keys, cloud keys, tokens, connection-string passwords |
| `protect-tests` | Modifying existing tests on `fix/*` branches (the failing test is the proof) |
| `approved-plan` | Code changes on `feat/<ID>-*` without `intent/<ID>-*/plan.md` "Approved by:" |

Claude Code users additionally get `PreToolUse` hooks from `.claude/settings.json` (`agent-hook.mjs` blocks edits to
generated/secret/version-pinned files before they happen). If your VS Code build supports Copilot agent hooks, point
them at the same script; the git hook and CI remain the guaranteed layer.

**Parallel sessions & subagents.** Split plan steps that touch different files into separate git worktrees
(`git worktree add ../meridian-feat-03 -b feat/FEAT-03-…`), one VS Code window each. Start with two or three — the
ceiling is how much you can review properly. Use the custom agents as scoped helpers: `researcher` (answers a code
question without flooding your chat), `verifier` (fresh-context check, report only), `reviewer`.

*Measure:* share of changes merged from the first implementation pass; rework cycles; whether the merged diff still
matches plan.md; repeat mistakes AGENTS.md should have caught.

## Stage 4 · Test
**Give the agent a feedback loop.** One command checks everything: `./scripts/verify.ps1` (build with 0 warnings,
.NET unit/integration/architecture tests, client typecheck/lint/test, guardrails) ending in `VERIFY: PASSED`.
State quantifiable targets in the plan ("integration test `Withdraw_by_adjuster_is_forbidden` passes").
For **bug fixes**: reproduce the bug as a failing test, commit it, then fix the code without touching the test — on a
`fix/*` branch the `protect-tests` guardrail enforces this. For **UI**, the agent runs the app and checks the screen
(VS Code Simple Browser / Playwright MCP if your org allows it). Finish with `/verify` (the `verifier` agent, a fresh
context window) so the verdict is not coloured by the assumptions that produced the code.

**Continuous evals.** `evals/` holds real tasks with deterministic checks. Re-run them whenever `AGENTS.md`, a skill,
a prompt or an agent definition changes, and when you switch Claude model. Every escaped defect becomes a new eval.

*Measure:* first-pass CI success for AI-written changes; review time per PR; eval pass rate over time.

## Stage 5 · Deploy
**AI in the PR review loop.** `REVIEW.md` defines three passes (Bugs, Security, Compliance vs spec.md/plan.md), what
"Important" means for an insurer, a nit cap and exclusions. Run `/review` before opening the PR; enable Copilot code
review on the repository so every PR gets the same passes. Findings inform — a code owner approves via branch
protection. Second occurrence of a mistake → AGENTS.md update.

**Approval gates & CI/CD.** `ci.yml` (Windows runners) builds, tests, checks EF pending model changes, runs guardrails
and the client pipeline. Recommended repo settings: branch protection on `main`, required checks, CODEOWNERS for
`AGENTS.md`, `REVIEW.md`, `.github/skills/**`, `src/Meridian.Domain/**`, `**/Migrations/**`. **The agent acts up to the
production gate and never past it**: it prepares commits/PRs (`/ship`) but does not push, merge or deploy.

*Measure:* time to first review; defects caught before vs after merge; DORA metrics.

## Stage 6 · Maintain — closing the loop
Production signals (CI failure-rate spikes, 5xx after deploy, escaped defects, support tickets) are written up as
`intent/INC-<date>-<slug>/intent.md` with `/intent` and flow through the same stages. When the fix ships, add an eval.
Detection stays deterministic; the agent diagnoses read-only and proposes changes only through the PR gate. Lessons go
into AGENTS.md / skills so the next session starts smarter.

## Copilot ↔ Claude Code mapping and known gaps
| Playbook (Claude Code) | This repo with Copilot | Gap / note |
|---|---|---|
| Plan mode | Copilot **Plan** agent, `/plan` prompt | Read-only by design; approval recorded in plan.md |
| Auto mode | Agent mode + `chat.tools.terminal.autoApprove` allow-list | Keep the allow-list to safe, local commands |
| CLAUDE.md | `AGENTS.md` (+ `CLAUDE.md` pointer) | One file, both tools |
| Skills (`.claude/skills`) | `.github/skills` (Agent Skills) | Requires a VS Code build with Agent Skills enabled |
| Hooks | git pre-commit + CI guardrails (+ `.claude/settings.json` for Claude Code) | Copilot-side pre-tool hooks depend on VS Code version |
| Subagents (`.claude/agents`) | `.github/agents/*.agent.md` custom agents | Tool names may vary by VS Code version |
| `claude -p` in CI / evals | Manual eval runs in Copilot; optional Claude Code CI job | Copilot has no equivalent headless eval runner here |
| Managed settings | GitHub org Copilot policies (models, MCP, content exclusion) | Configure in GitHub org/enterprise settings |

## Running the evaluation
Every feature PR records the metrics in [EVALUATION-SCORECARD.md](EVALUATION-SCORECARD.md) (they are the playbook's
leading/lagging indicators, readable from git timestamps and PR metadata) and appends a row to `evaluation-log.csv`.
