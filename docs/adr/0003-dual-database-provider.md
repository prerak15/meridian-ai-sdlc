# ADR 0003 — SQL Server in shared environments, SQLite for dev and tests
Status: Accepted · 2026-11-27

**Context.** Developers run on Windows (LocalDB available) and occasionally macOS (no LocalDB, Docker not guaranteed). Integration tests must be fast and isolated.
**Decision.** `Database:Provider` selects `SqlServer` (EF migrations) or `Sqlite` (EnsureCreated). SQLite gets value converters for `decimal` and `DateTimeOffset`. Queries must translate on both (skill `ef-core-schema-change`).
**Consequences.** Zero-setup local runs and tests. A small class of SQL Server-only behaviours (e.g. column types, collation) is not covered by tests — run the LocalDB profile before releases.
