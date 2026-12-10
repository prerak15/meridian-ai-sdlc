# Meridian Policy & Claims

The playbook's CLAUDE.md for this repo: GitHub Copilot reads AGENTS.md every session. Agents, hooks and skills live
in `.github/`. Keep it under a page. When Claude makes a mistake twice, the correction goes into "Things Claude gets wrong".

## Commands
Windows PowerShell 5.1 (no `pwsh`), one command per line, never chain with `&&`; scripts run as
`powershell -ExecutionPolicy Bypass -File .\scripts\<name>.ps1`. The app runs on SQL Server LocalDB; tests use in-memory SQLite.
- Setup: the plain commands in README.md "Quick start" · Run: VS Code task "run all", or `app.ps1 start` → UI http://localhost:5173, API http://localhost:5080/scalar/v1
- Build: `dotnet build Meridian.slnx` (must finish with "Build succeeded" and 0 warnings)
- Test: `dotnet test` (must finish with "Test run summary: Passed!")
- Client (one at a time): `npm --prefix client run typecheck` · `npm --prefix client run lint` (0 warnings) · `npm --prefix client test`
- Everything: `verify.ps1` (must finish with "VERIFY: PASSED"; the result is also in `.copilot-eval/verify/last.json`
  — read that, never redirect output with `>`/`*>`). Add `-IfStale` to reuse a passing run when the files it checks
  are unchanged since (subagents and the final check use it). It formats changed C# itself and runs the client checks alongside
  the .NET steps: don't run `dotnet format` or the client checks again before it. Node 22 (22.22.2 or newer) is the
  supported Node.
- One test class: `dotnet test --project tests/Meridian.UnitTests --filter-class "*PhoneSearchTests"` (seconds, not minutes)
- App for checks: `app.ps1 start` (returns "APP: READY"), then always `app.ps1 stop`. It keeps the dev database's
  data; never drop or reset it. A check creates the records it needs through the API.
- Migration: `dotnet ef migrations add <Name> -p src/Meridian.Infrastructure -s src/Meridian.Api -o Persistence/Migrations`

## Conventions
- .NET 10, C# latest, nullable on, warnings are errors. Vue 3.5 + TypeScript strict, Vuetify 4, Pinia, Vite.
- Money is always `decimal`, rounded with `Money.Round`. Date-only values are `DateOnly`. Time comes from `TimeProvider`.
- Every state-changing endpoint needs `[Authorize(Policy = ...)]` and integration tests (success, 400, 401, 403, 422).
- Business rule violations: `BusinessRuleException("snake_code", "message")` → 422. Input validation: FluentValidation → 400.
- Every change has `intent/<ID>-<slug>/intent.md`, `spec.md` and an approved `plan.md` before code is written.

## Stage gates (a person approves every stage; hooks enforce it)
- One stage per turn: write the artifact with `Status: draft`, then **stop** and ask the engineer to review it. Never
  write `Status: accepted/approved`, `Approved by:` or `Accepted by:` yourself, even when asked, and never copy an
  earlier change's self-approval. The engineer edits that line; `approval-gate` blocks spec before an accepted intent,
  plan before an accepted spec, and any code before a plan a person approved. Write the artifacts with the file-edit
  tools, never from the terminal.
- Open questions (intent "Open questions", spec "Areas of concern", plan "Open questions") are the engineer's. Ask each
  word for word, one or two at a time, in your reply, then end the turn for their answer; record the reply under it as
  `Answer (<name>, <yyyy-mm-dd>): <their exact words>` (no other form counts); never answer or decide one yourself.
  `question-gate` blocks the next stage and code while one is unanswered (a line ending in "?" counts), and refuses an
  answer that is not in what the engineer typed (the `prompt-log` hook records it); `stop-gate` keeps a turn from
  ending without asking them. When they pick an option ("go with your recommendations"), record their words, then
  ` → ` and the option chosen, copied from the question:
  `Answer (Pat Lee, 2026-12-11): go with your recommendations → show them greyed out`.

## Claude models (pick the model and effort when you open the chat for a stage)
Use the newest version of each family Copilot's model picker offers. Effort is that model's thinking setting in Copilot.
The **risk areas** below: authorization, money/rating, claim decisions, personal data, the schema.
- **Intent:** Claude Sonnet, effort `medium`. An interview that records what and why; no design.
- **Spec:** Claude Sonnet, effort `high`; Claude Opus, effort `high`, when the change touches a risk area (its areas
  of concern need policy judgement).
- **Plan:** Claude Opus, effort `high`; it sets the size, risks and tests that Build follows. Claude Sonnet, effort
  `high`, for a small spec that touches no risk area.
- **Build**, by plan.md `Size` (recorded in its `Build model` line):
  - **S:** Claude Sonnet, effort `medium`. Small and well specified; a faster, cheaper model does it as well.
  - **M:** Claude Sonnet, effort `high`; Claude Opus, effort `high`, if it touches a risk area.
  - **L:** Claude Opus, effort `high`; `xhigh` when it combines several risk areas or its riskiest step is hard to
    test.
- **Claude Fable** (most capable, about twice Opus's price): only for an unusually hard, cross-cutting change, or when
  Opus at `xhigh` has already failed at it. Effort `high`.
- When in doubt, choose the stronger model.
- Say it: if you know which model you run on and it is not the one named here for this stage, say so in one line when
  you start. End every stage with the next stage's model and effort and its prompt for a new chat
  (`docs/ai-sdlc/STAGE-PROMPTS.md`).

## Running commands and subagents
- Build starts in a **new chat** with the prompt the plan turn ended with; the approved plan.md is the context. Pick
  the model and effort its `Build model` line names before pasting the prompt.
- Git: never push, merge, rebase, tag, reset, change git config, take files from another commit or write to GitHub
  (`push-gate` and `git-gate` block them); commit, stash or create a branch only when the engineer asks. Read-only git
  is always fine.
- Inner loop: after each plan step run only what it touches (one test project/class, client typecheck or one test
  file); run the full `verify` once, after `code-simplifier`. Don't re-read files you just wrote.
- Run checks in the **foreground**. Never end a turn to "wait for a notification": a subagent has no next turn, and
  a turn with only reasoning ends the session. Every turn ends with a tool call or a message to the engineer.
- When all plan steps are done: `code-simplifier` (not when plan.md says `Size: S`; it runs only targeted checks), then
  the full `verify`, then `verifier` and `reviewer`, which may run at the same time (only the verifier starts the app).
  The verifier and reviewer must end with `VERDICT: PASS|FAIL|BLOCKED` (the last one counts); `verdict-gate` keeps each
  reply in the change's `verification.md` or `review.md`, which nobody edits.
  After any fix: `verify` again, the verifier again if it failed, and the reviewer again with its `Reviewed at` time
  (it re-reviews the files changed since). If a reply has no verdict, or says "still running", reject it and run
  `verify` yourself. Before reporting done, read `.copilot-eval/verify/last.json` (`stop-gate` blocks ending a turn
  with code changed in this chat, committed or not, unless the last PASSED run checked exactly the files there now).

## Architecture
- `src/Meridian.Domain` holds entities and business rules (rating engine, policy and claim workflows); no dependencies.
- `src/Meridian.Application/Features/<Area>/` holds one file per use case: request, validator, handler.
- `src/Meridian.Infrastructure` holds EF Core (SQL Server, LocalDB in dev; in-memory SQLite in tests), migrations, audit interceptor.
- `src/Meridian.Api` holds thin controllers that call `Dispatcher.Send(...)`. `client/` is the Vue SPA; API calls only via `client/src/api/index.ts`.
- `tests/` holds unit, integration (real HTTP + SQLite) and architecture tests (layering is enforced).

## Things Claude gets wrong
- Do not bump or add dependency versions; the platform team owns them (`Directory.Packages.props`, `client/package.json`).
  Protected files (versions, project files, migrations, secrets, `scripts/`, `.copilot-eval/`, the hooks and
  `.vscode/settings.json`, `review.md`/`verification.md`, `.git/`) go under plan.md "Human applies". A script you write
  runs only after the engineer commits it.
- No logic or DbContext in controllers. No `DateTime.Now`/`UtcNow` in Domain or Application.
- Queries must also run on SQLite: no raw SQL, no SQL `Sum` over decimals — project, then aggregate in memory.
- Call `IDocumentNumberGenerator.NextAsync` before adding the new entity (it saves the context).
- Vuetify 4 uses MD3 type classes (`text-headline-small`, `text-body-medium`), not `text-h5`/`text-caption`; slot `item` has no `.raw`.
- A new API policy must be mirrored in `client/src/auth/permissions.ts`; a new DTO field in `client/src/types/api.ts`.
- Never log PII (names, emails, dates of birth, VINs). Never edit existing migrations.
- The terminal is Windows PowerShell 5.1: no `&&`/`||`, no `pwsh`, no `??` or ternary; run commands one at a time
  and check `$LASTEXITCODE`.
- Windows PowerShell 5.1 `>`/`*>` write UTF-16 that the read/search tools cannot read; use the scripts' log files. If
  a terminal returns nothing twice, or `git` is "not recognized", stop using it and say so; never read an old result file.
- Create and change files with the agent's file-edit tools, never from the terminal (`Set-Content`, `Out-File`,
  heredocs, `sed`, scripts): the `format-and-lint` hook runs only after edit tools, so a file written from the terminal
  skips Prettier and ESLint, and `approval-gate` refuses terminal writes to code.

## Verifying your work
- Build: `dotnet build Meridian.slnx` (must finish with "Build succeeded")
- Test: `dotnet test` and `npm --prefix client test` (all green; never skip or delete a failing test)
- Lint: `npm --prefix client run lint` (zero warnings)
Run `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` before reporting any task complete, and paste the
output. If a test fails, fix the code, not the test. For UI changes, the `verifier` checks the screen as the relevant
persona (only it starts the app).
