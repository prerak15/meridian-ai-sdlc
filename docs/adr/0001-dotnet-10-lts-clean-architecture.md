# ADR 0001 — .NET 10 LTS with Clean Architecture
Status: Accepted · 2026-11-27

**Context.** Enterprise insurance workloads need long support windows. .NET 11 (Nov 2026) is a Standard-Term Support release; .NET 10 (Nov 2025) is LTS (supported to Nov 2028).
**Decision.** Target `net10.0`, pin the SDK band in `global.json` (`rollForward: latestFeature`). Four projects: Domain, Application, Infrastructure, Api, with boundaries enforced by architecture tests.
**Consequences.** Upgrade to the next LTS (.NET 12) in its first patch. Developers may have newer SDKs installed; `global.json` keeps builds on 10.x.
