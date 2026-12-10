# Meridian Policy & Claims Platform

A sample **insurance policy administration and claims system** (fictitious carrier "Meridian Mutual") used to evaluate
**Anthropic's AI-Native SDLC Playbook** with **Claude models in GitHub Copilot (VS Code) on Windows**.

- **Backend:** .NET 10 LTS · ASP.NET Core · EF Core 10 (SQL Server LocalDB for dev · in-memory SQLite for tests) · Clean Architecture
- **Frontend:** Vue 3.5 · TypeScript 6 · Vite 8 · Vuetify 4 · Pinia 4 · Vue Router 5
- **Quality:** 106 .NET test methods (unit, integration, architecture) · 25 Vitest tests · warnings as errors · type-checked ESLint
- **AI SDLC:** the playbook's Stages 1–5 (Deploy = local review only) — see [docs/ai-sdlc/PLAYBOOK.md](docs/ai-sdlc/PLAYBOOK.md)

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
Prerequisites: .NET 10 SDK, Node.js 22 (22.22.2 or newer), Git, SQL Server Express LocalDB, VS Code with GitHub Copilot.
Scripts run on the built-in Windows PowerShell 5.1 — PowerShell 7 is not needed. A Node 22 already installed for all
users is fine; update it to the latest 22.x if `node --version` shows anything older than v22.22.2 (npm only warns).
No Node yet: install the latest v22 from https://nodejs.org/en/download.
```powershell
winget install Microsoft.DotNet.SDK.10 Git.Git Microsoft.VisualStudioCode
```
Setup, once per machine (one command at a time):
```powershell
node --version                    # must be v22.22.2 or newer
dotnet tool restore               # local tools (dotnet-ef)
dotnet restore Meridian.slnx
npm --prefix client ci
sqllocaldb info MSSQLLocalDB      # if the instance does not exist yet: sqllocaldb create MSSQLLocalDB -s
dotnet dev-certs https --trust    # only for the API's https launch profile (port 7080)
```
Agents' terminals read PATH from the registry: if `dotnet`, `git`, `node` or `npm` works only in the window you
installed it from, add its folder to the User PATH and restart VS Code, or agents will report it "not recognized".

Run and check:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\app.ps1 start            # API http://localhost:5080 (Scalar: /scalar/v1) + UI http://localhost:5173; 'app.ps1 stop' stops it
powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1               # build, tests, EF model check, client checks → "VERIFY: PASSED"
```
The app uses SQL Server LocalDB (`(localdb)\MSSQLLocalDB`, database `MeridianInsurance`): migrations run on start, demo data is seeded once into an empty database, and data is kept between runs. No script deletes it.
To work on the code, run the VS Code task **run all** instead (API with `dotnet watch`, UI with Vite, both reloading on save).
After a fresh clone, run the [VDI checklist](docs/ai-sdlc/VDI-CHECKLIST.md) before any AI work. New to the workflow?
Start with [GETTING-STARTED.md](docs/ai-sdlc/GETTING-STARTED.md): setup and your first feature, in three pages.
`-ExecutionPolicy Bypass` lets the scripts run without changing the machine's execution policy.
Do not chain commands with `&&` in Windows PowerShell 5.1; run them one at a time.

### On the work computer (nothing leaves the machine)
- Copy or clone the repo, run the setup commands above, then make every remote fetch-only:
  `git remote | ForEach-Object { git remote set-url --push $_ PUSH-DISABLED }` (`git remote -v` then shows
  `PUSH-DISABLED` as each push URL).
- The `push-gate` hook stops Copilot from pushing, adding remotes, using the GitHub CLI, publishing or deploying;
  `git-gate` stops it rewriting history or git settings. `node .github/hooks/tests/run.mjs` tests every hook.
- Verify and app logs live in `.copilot-eval/` and are git-ignored.
- There is no CI workflow and no PR automation; review happens locally (Stage 5).
- In VS Code, turn Copilot hooks on (`chat.useHooks`) in your **User** settings
  ([VDI-CHECKLIST.md](docs/ai-sdlc/VDI-CHECKLIST.md) E), and confirm your organisation's Copilot policy allows Claude
  models, agent mode, skills, hooks and the Playwright MCP server.

## Repository layout
Everything Copilot reads is in its native location: `AGENTS.md`, `.mcp.json` and `.github/`.
```
AGENTS.md                    The playbook's CLAUDE.md — Copilot reads AGENTS.md every session
REVIEW.md                    Local review policy: Bugs · Security · Compliance passes
.github/agents/              Subagents (*.agent.md): researcher, code-simplifier, verifier, reviewer
.github/hooks/               sdlc-gates.json (guardrails, approval/stop/verdict gates)
.github/hooks/scripts/       The hook scripts (*.mjs) sdlc-gates.json runs
.github/hooks/tests/         run.mjs: the hook tests (node .github/hooks/tests/run.mjs)
.github/skills/              Skills: write-intent, write-spec, write-plan, brand, security, compliance, UX, domain, schema
.mcp.json                    Playwright browser for the UI feedback loop (Copilot's workspace MCP file)
.vscode/                     Workspace settings, tasks, launch configs (Copilot's hook and approval settings are User settings)
intent/                      Artifact chain per change: <ID>-<slug>/intent.md → spec.md → plan.md (+ FEAT-02 example)
src/                         Domain · Application · Infrastructure · Api (.NET 10)
tests/                       UnitTests · IntegrationTests · ArchitectureTests
client/                      Vue SPA
scripts/                     verify / app (Windows PowerShell 5.1), verify-fresh.mjs
evals/                       Agent eval tasks + checker (run locally)
docs/                        architecture.md, ai-sdlc/ (VDI-CHECKLIST, STAGE-PROMPTS, PLAYBOOK, FEATURE-BACKLOG, EVALUATION-SCORECARD)
```
`main` is the only branch: GitHub Copilot in VS Code on Windows (the VDI).

## Running the evaluation
**First time on the VDI:** run [docs/ai-sdlc/VDI-CHECKLIST.md](docs/ai-sdlc/VDI-CHECKLIST.md). It ends with one full
change (FEAT-02) through every stage.

1. Read [docs/ai-sdlc/PLAYBOOK.md](docs/ai-sdlc/PLAYBOOK.md), including **Not compatible with Copilot**.
2. Pick a ticket from [docs/ai-sdlc/FEATURE-BACKLOG.md](docs/ai-sdlc/FEATURE-BACKLOG.md); branch `feat/<ID>-<slug>`.
3. In Copilot, in Agent mode with a **Claude** model, work Stages 1–5: `/write-intent` → `/write-spec` →
   `/write-plan` → Build → `verifier` → `reviewer` → local commit. One new chat per stage: the model, effort, prompt
   and acceptance line for each are in [docs/ai-sdlc/STAGE-PROMPTS.md](docs/ai-sdlc/STAGE-PROMPTS.md).
4. Record the results per [EVALUATION-SCORECARD.md](docs/ai-sdlc/EVALUATION-SCORECARD.md). A run is judged by its tests (`verify.ps1`), the `verifier` and the `reviewer`.
