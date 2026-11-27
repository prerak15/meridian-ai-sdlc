# Meridian Policy & Claims

Fictitious insurer's policy administration + claims platform. Quote (rating engine) → issue → cancel;
claims FNOL → assign → approve/deny → pay → close. Role-based auth, full audit trail.
Read by GitHub Copilot (and Claude Code via `CLAUDE.md`). **Keep this file under one page** — detailed policy lives in
skills (`.github/skills/`). When the AI makes the same mistake twice, add the correction to "Things the AI gets wrong".

## Commands (Windows PowerShell; same commands work on macOS)
- Setup: `./scripts/setup.ps1` · Run: `./scripts/run.ps1` → API http://localhost:5080/scalar/v1, UI http://localhost:5173
- Build: `dotnet build Meridian.slnx` → must end `Build succeeded. 0 Warning(s) 0 Error(s)`
- Test (.NET): `dotnet test` → `Test run summary: Passed!`
- Client: `npm --prefix client run typecheck` · `npm --prefix client run lint` (0 warnings) · `npm --prefix client test` (all passed)
- Everything + guardrails: `./scripts/verify.ps1` → ends `VERIFY: PASSED`
- Migration: `dotnet ef migrations add <Name> -p src/Meridian.Infrastructure -s src/Meridian.Api -o Persistence/Migrations`

## Conventions
- .NET 10 LTS, C# latest, nullable, warnings are errors. Vue 3.5 + TS 6 strict, Vuetify 4, Pinia, Vite 8.
- Money is `decimal`, rounded with `Money.Round`. Date-only values are `DateOnly`. Time comes from injected `TimeProvider`.
- Every mutating endpoint has `[Authorize(Policy = ...)]` and an integration test (happy, 400, 422, 403).
- Domain errors: `BusinessRuleException("snake_code", "message")` → 422. Validation: FluentValidation → 400.

## Architecture (enforced by `tests/Meridian.ArchitectureTests`)
- `src/Meridian.Domain` — entities + business rules + rating engine. No dependencies. State changes only via methods.
- `src/Meridian.Application/Features/<Area>/<UseCase>.cs` — request record + validator + `internal sealed` handler.
- `src/Meridian.Infrastructure` — EF Core (SQL Server; SQLite for dev/tests), migrations, audit interceptor, seed.
- `src/Meridian.Api` — thin controllers → `Dispatcher.Send(...)`. `client/` — Vue SPA, API calls only via `src/api/index.ts`.
- Change artifacts: `intent/<ID>-<slug>/intent.md → spec.md → plan.md` (see `docs/ai-sdlc/PLAYBOOK.md`).

## Things the AI gets wrong
- Do not add or upgrade packages (platform-owned). Banned: MediatR, AutoMapper, FluentAssertions, PrimeVue ≥ 5.
- No logic or DbContext in controllers. No `DateTime.Now`/`UtcNow` in Domain/Application.
- Queries must run on SQLite too: no raw SQL, no `Sum` over decimals in SQL — project, then aggregate in memory.
- Call `IDocumentNumberGenerator.NextAsync` **before** adding the new entity (it saves the context).
- Vuetify 4: MD3 type classes (`text-headline-small`, `text-body-medium`), not `text-h5`/`text-caption`; slot `item` has no `.raw`.
- New API policy ⇒ mirror it in `client/src/auth/permissions.ts`; new DTO field ⇒ update `client/src/types/api.ts`.
- Never log PII (names, emails, DOB, VIN).

## Verifying your work
Run `./scripts/verify.ps1` (or the individual commands above) before reporting any task complete, and paste the summary
lines. If a test fails, fix the code, not the test. Never skip, delete or loosen an assertion. For UI changes, run the
app and check the screen as the relevant persona (`agent`, `underwriter`, `adjuster`, `manager`, `admin`).
