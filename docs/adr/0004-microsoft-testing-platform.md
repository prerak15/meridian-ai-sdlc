# ADR 0004 — xUnit v3 on Microsoft.Testing.Platform
Status: Accepted · 2026-11-27

**Context.** The .NET 10 SDK's `dotnet test` defaults to Microsoft.Testing.Platform (MTP); VSTest mode is no longer supported by current xUnit v3 releases with it.
**Decision.** `global.json` sets `"test": { "runner": "Microsoft.Testing.Platform" }`; test projects use xUnit v3 + MTP code coverage and TRX extensions. Run with `dotnet test` (or `dotnet test --project <path>`).
**Consequences.** Works in VS 2026 Test Explorer and C# Dev Kit. Command-line flags differ from VSTest (`--report-trx`, `--coverage`).
