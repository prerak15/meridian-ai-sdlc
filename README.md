# Meridian Policy & Claims Platform

A sample **insurance policy administration and claims system** (fictitious carrier "Meridian Mutual") used to evaluate
**Anthropic's AI-Native SDLC Playbook** with **Claude models in GitHub Copilot (VS Code) on Windows**.

- **Backend:** .NET 10 LTS · ASP.NET Core · EF Core 10 (SQL Server / SQLite) · Clean Architecture
- **Frontend:** Vue 3.5 · TypeScript 6 · Vite 8 · Vuetify 4 · Pinia 4 · Vue Router 5
- **Quality:** 63 .NET tests (unit, integration, architecture) · 16 Vitest specs · warnings as errors · type-checked ESLint
- **AI SDLC:** the playbook's Stages 1–5 (Deploy = local review only) — see [docs/ai-sdlc/PLAYBOOK.md](docs/ai-sdlc/PLAYBOOK.md)
- **Copilot evaluator:** records what Copilot used and reports what it did not follow — see [tools/copilot-evaluator](tools/copilot-evaluator/README.md)

## What the app does
| Persona (dev sign-in) | Can do |
|---|---|
| Alex **Agent** | Manage customers, live-rated quotes (Auto/Homeowners), report claims (FNOL) |
| Uma **Underwriter** | Issue (bind) quotes, cancel policies with pro-rata refund |
| Adam / Ava **Adjuster** | Assign, approve (≤ $25k authority), deny, pay and close claims |
| Maria **Manager** | Approve settlements above the adjuster authority limit |
| Ada **Admin** | Everything + immutable audit log |

Enterprise elements: JWT auth with role policies (Entra ID-ready), API versioning, OpenAPI + Scalar, RFC 9457 problem
details, FluentValidation, domain-driven business rules, explainable rating engine, optimistic concurrency, automatic
audit trail with correlation ids, Serilog, OpenTelemetry, health checks, rate limiting, security headers, EF migrations,
seeded demo data.

## Quick start — Windows 11
Prerequisites: .NET 10 SDK, Node.js 24 LTS, Git, VS Code with GitHub Copilot. Scripts run on the built-in
Windows PowerShell 5.1 — PowerShell 7 is not needed.
```powershell
winget install Microsoft.DotNet.SDK.10 OpenJS.NodeJS.LTS Git.Git Microsoft.VisualStudioCode
```
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -DisablePush   # tools + packages; makes every git remote fetch-only on this machine
powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1                  # API http://localhost:5080 (Scalar: /scalar/v1) + UI http://localhost:5173
powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1               # build, tests, EF model check, client checks → "VERIFY: PASSED"
```
SQL Server LocalDB instead of SQLite: `powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1 -Database LocalDb`. Reset demo data: `powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1 -ResetDb`.
`-ExecutionPolicy Bypass` lets the scripts run without changing the machine's execution policy.
Do not chain commands with `&&` in Windows PowerShell 5.1; run them one at a time.

### On the work computer (nothing leaves the machine)
- Copy or clone the repo, then run `powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -DisablePush` — every remote becomes fetch-only.
- The `push-gate` hook stops Copilot from pushing, adding remotes, using the GitHub CLI, publishing or deploying.
- Evaluator logs and reports live in `.copilot-eval/` and are git-ignored.
- There is no CI workflow and no PR automation; review happens locally (Stage 5).
- In VS Code, confirm Copilot hooks are enabled (`chat.useHooks`) and that your organisation's Copilot policy allows
  Claude models, agent mode, skills, hooks and the Playwright MCP server.

### Testing on a Mac first
Everything except SQL Server LocalDB runs on macOS — this repo was built and verified there. AGENTS.md tells agents to
use the `.sh` scripts on macOS/Linux and the `.ps1` scripts on Windows.
```bash
brew install --cask dotnet-sdk
brew install node
./scripts/setup.sh        # add --disable-push on a machine where nothing may leave
./scripts/run.sh          # add --reset-db to re-seed demo data
./scripts/verify.sh       # ends with "VERIFY: PASSED"; --skip-client for .NET only
./scripts/reset-db.sh
node --test tools/copilot-evaluator/test/
node tools/sdlc-evaluator/evaluate.mjs   # stages, subagents, hooks, test timing, token cost → HTML report
```
For a full Windows check on a Mac, use a Windows 11 ARM VM (Parallels, UTM or VMware Fusion).

## Repository layout
```
AGENTS.md / CLAUDE.md        The playbook's CLAUDE.md (Copilot reads AGENTS.md; CLAUDE.md imports it)
REVIEW.md                    Local review policy: Bugs · Security · Compliance passes
intent/                      Artifact chain per change: <ID>-<slug>/intent.md → spec.md → plan.md (+ templates, FEAT-02 example)
.github/skills/              Skills: write-intent, write-spec, write-plan, brand, security, compliance, UX, domain, schema
.github/hooks/               Copilot evaluator session logging (native Copilot hooks)
.claude/agents/              Subagents: researcher, code-simplifier, verifier, reviewer
.claude/settings.json        Playbook hooks → .claude/hooks/*.mjs (guardrails, test protection, plan sync, push gate)
.mcp.json                    Playwright browser for the UI feedback loop
src/                         Domain · Application · Infrastructure · Api (.NET 10)
tests/                       UnitTests · IntegrationTests · ArchitectureTests
client/                      Vue SPA
scripts/                     setup / run / verify / reset-db (.ps1 + .sh)
evals/                       Agent eval tasks + checker (run locally)
tools/copilot-evaluator/     Session logger, evaluator, tests
tools/sdlc-evaluator/        Stage/subagent/hook checks, test timing, token cost → HTML report
docs/                        architecture.md, ai-sdlc/ (PLAYBOOK, FEATURE-BACKLOG tickets, EVALUATION-SCORECARD)
```

## Running the evaluation
**First time on the work machine:** follow [docs/ai-sdlc/FIRST-RUN-GUIDE.md](docs/ai-sdlc/FIRST-RUN-GUIDE.md).

1. Read [docs/ai-sdlc/PLAYBOOK.md](docs/ai-sdlc/PLAYBOOK.md), including **Not compatible with Copilot**.
2. Pick a ticket from [docs/ai-sdlc/FEATURE-BACKLOG.md](docs/ai-sdlc/FEATURE-BACKLOG.md); branch `feat/<ID>-<slug>`.
3. In Copilot choose a **Claude** model and work Stages 1–5: `/write-intent` → `/write-spec` → Plan agent → Agent
   mode → `verifier` → `reviewer` → local commit.
4. `node tools/copilot-evaluator/evaluate.mjs` and record the results per [EVALUATION-SCORECARD.md](docs/ai-sdlc/EVALUATION-SCORECARD.md).
