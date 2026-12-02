---
name: ef-core-schema-change
description: Database schema change standard for Meridian (EF Core 10, SQL Server + SQLite). Use whenever adding or changing an entity, property, relationship, index, or EF configuration, or writing a migration or LINQ query.
---
# EF Core schema change standard

Owner: Data platform team (fictitious). Version 1.0.

- Configuration in `Infrastructure/Persistence/Configurations/<Entity>Configuration.cs` (Fluent API, no data
  annotations on domain types). Set max lengths for every string; index foreign keys and filter columns.
- Enums persist as strings (global convention); decimals `decimal(18,2)` on SQL Server.
- Every schema change ships a migration, named for the change (`AddClaimReserves`), generated with:
  `dotnet ef migrations add <Name> -p src/Meridian.Infrastructure -s src/Meridian.Api -o Persistence/Migrations`.
  Never edit `*.Designer.cs` or `AppDbContextModelSnapshot.cs` by hand. Never edit a migration that has been merged.
- Migrations must be backwards compatible with the running version (expand → migrate data → contract in a later release).
- Queries must translate on **both** SQL Server and SQLite (tests run on SQLite): no raw SQL, no provider functions, no
  SQL aggregates over `decimal`/`DateTimeOffset` — project then aggregate in memory, or justify in the spec.
- Read queries use `AsNoTracking()` and project to DTOs with `Select`. Load aggregates with explicit `Include`s.
- `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` (macOS/Linux: `./scripts/verify.sh`) checks `dotnet ef migrations has-pending-model-changes`; it must report no pending changes.
