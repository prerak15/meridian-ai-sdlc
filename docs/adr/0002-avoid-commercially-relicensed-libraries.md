# ADR 0002 — Avoid libraries that moved to commercial licences
Status: Accepted · 2026-11-27

**Context.** MediatR, AutoMapper and FluentAssertions (v8+) moved to commercial licensing; PrimeVue 5 moved to the PrimeUI licence (free only for small organisations, licence key required).
**Decision.** Use a ~60-line in-house dispatcher (`Application/Abstractions/Dispatcher.cs`), explicit DTO mapping (`Dto.From(entity)`), Shouldly for assertions and Vuetify 4 (MIT) for UI. The guardrail `banned-dependency` blocks reintroduction.
**Consequences.** No licence exposure; slightly more hand-written mapping code, which is also easier for AI agents to follow.
