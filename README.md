# Meridian Policy & Claims Platform

An enterprise-grade sample **insurance policy administration and claims system** (fictitious carrier "Meridian Mutual")
built to evaluate **Anthropic's AI-Native SDLC Playbook** with **Claude models in GitHub Copilot (VS Code) on Windows**.

- **Backend:** .NET 10 LTS · ASP.NET Core · EF Core 10 (SQL Server / SQLite) · Clean Architecture
- **Frontend:** Vue 3.5 · TypeScript 6 · Vite 8 · Vuetify 4 · Pinia 4 · Vue Router 5
- **Quality:** 63 .NET tests (unit, integration, architecture) · 16 Vitest specs · warnings-as-errors · type-checked ESLint
- **AI SDLC:** intent → spec → plan artifacts, AGENTS.md, skills, guardrail hooks, verifier/reviewer agents, REVIEW.md, evals

## What the app does
| Persona (dev sign-in) | Can do |
|---|---|
| Alex **Agent** | Manage customers, live-rated quotes (Auto/Homeowners), report claims (FNOL) |
| Uma **Underwriter** | Issue (bind) quotes, cancel policies with pro-rata refund |
| Adam / Ava **Adjuster** | Assign, approve (≤ $25k authority), deny, pay and close claims |
| Maria **Manager** | Claims manager — approve settlements above the adjuster authority limit |
| Ada **Admin** | Everything + immutable audit log |

Enterprise elements: JWT auth with role policies (Entra ID-ready), API versioning, OpenAPI + Scalar, RFC 9457 problem
details, FluentValidation, domain-driven business rules, explainable rating engine, optimistic concurrency, automatic
audit trail with correlation ids, Serilog structured logging, OpenTelemetry (OTLP), health checks, rate limiting,
security headers, EF migrations, seeded demo book of business, CI on Windows runners, CODEOWNERS.

## Quick start — Windows 11 (target platform)
Prerequisites: [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0), Node.js 24 LTS, Git, PowerShell 7, VS Code.
```powershell
winget install Microsoft.DotNet.SDK.10 OpenJS.NodeJS.LTS Git.Git Microsoft.PowerShell Microsoft.VisualStudioCode
```
```powershell
./scripts/setup.ps1          # tools, packages, git guardrail hook, dev HTTPS cert
./scripts/run.ps1            # API http://localhost:5080 (Scalar: /scalar/v1) + UI http://localhost:5173
./scripts/verify.ps1         # everything: build, tests, EF check, client checks, guardrails → VERIFY: PASSED
```
Use SQL Server LocalDB instead of SQLite: `./scripts/run.ps1 -Database LocalDb` (applies EF migrations, seeds data).
Reset demo data: `./scripts/run.ps1 -ResetDb`. Open the folder in VS Code and accept the recommended extensions.

> If you see "running scripts is disabled", run once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

## Testing on a Mac (before moving to Windows)
Everything except SQL Server LocalDB runs natively on macOS — that is how this repo was built and verified.
```bash
brew install --cask dotnet-sdk   # .NET 10 SDK (or the installer from dot.net)
brew install node                # Node 24+
./scripts/setup.sh && ./scripts/run.sh     # or install PowerShell 7 (brew install powershell) and use the .ps1 scripts
./scripts/verify.sh
```
Options for the Windows-specific parts:
- **SQL Server on a Mac:** run SQL Server in Docker/Podman (`mcr.microsoft.com/mssql/server:2022-latest`, Rosetta on Apple
  Silicon) and set `Database__Provider=SqlServer` + `ConnectionStrings__Meridian=Server=localhost,1433;...`.
- **Real Windows on a Mac:** Windows 11 ARM in Parallels/UTM/VMware Fusion runs VS Code, .NET 10 and LocalDB.
- **Windows in the cloud:** GitHub Codespaces is Linux, but the CI workflow runs every check on `windows-latest`
  — push a branch to get a Windows build/test signal.

## Repository layout
```
AGENTS.md / CLAUDE.md        Agent memory: commands, conventions, architecture, things the AI gets wrong, verification
REVIEW.md                    AI + human PR review policy (Bugs · Security · Compliance)
intent/                      Change artifacts: <ID>-<slug>/intent.md → spec.md → plan.md (+ templates, FEAT-02 example)
.github/
  copilot-instructions.md    Always-on Copilot rules → points to AGENTS.md
  instructions/              Path-scoped rules (backend, frontend, tests)
  skills/                    Policy-as-skills: write-intent/spec/plan, domain rules, API security, schema, UI
  prompts/                   /intent /spec /plan /implement /verify /review /ship
  agents/                    planner, researcher, verifier, reviewer
  workflows/                 ci.yml (Windows), agent-evals.yml (optional)
src/Meridian.Domain          Entities, business rules, rating engine (no dependencies)
src/Meridian.Application     Use cases (request + validator + handler), dispatcher, DTOs
src/Meridian.Infrastructure  EF Core, migrations, audit interceptor, number sequences, seed data
src/Meridian.Api             Controllers, auth, OpenAPI, middleware, composition root
tests/                       UnitTests · IntegrationTests (WebApplicationFactory + SQLite) · ArchitectureTests
client/                      Vue SPA (src/api, stores, views, components, composables)
scripts/                     setup/run/verify (.ps1 + .sh), guardrails/ (deterministic hooks)
evals/                       Agent eval tasks + checker
docs/                        architecture.md, adr/, ai-sdlc/ (PLAYBOOK, FEATURE-BACKLOG, EVALUATION-SCORECARD)
```

## Running the AI-SDLC evaluation
1. Read [docs/ai-sdlc/PLAYBOOK.md](docs/ai-sdlc/PLAYBOOK.md) — the six stages of Anthropic's playbook mapped to Copilot.
2. Pick an item from [docs/ai-sdlc/FEATURE-BACKLOG.md](docs/ai-sdlc/FEATURE-BACKLOG.md) (S → XL), branch `feat/<ID>-<slug>`.
3. In Copilot Chat choose a **Claude** model and run `/intent`, `/spec`, `/plan`, `/implement`, `/verify`, `/review`, `/ship`,
   accepting each artifact at its gate.
4. Record metrics per [docs/ai-sdlc/EVALUATION-SCORECARD.md](docs/ai-sdlc/EVALUATION-SCORECARD.md) in `evaluation-log.csv`.

## Useful URLs (Development)
| What | URL |
|---|---|
| UI | http://localhost:5173 |
| API reference (Scalar) | http://localhost:5080/scalar/v1 |
| OpenAPI document | http://localhost:5080/openapi/v1.json |
| Health | http://localhost:5080/health/live · /health/ready |
