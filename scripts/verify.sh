#!/usr/bin/env bash
# macOS/Linux equivalent of verify.ps1.
set -euo pipefail
cd "$(dirname "$0")/.."
step() { printf '\n==> %s\n' "$1"; }
step build;      dotnet build Meridian.slnx --nologo -v q
step tests;      dotnet test --solution Meridian.slnx --no-build
step ef-pending; dotnet ef migrations has-pending-model-changes -p src/Meridian.Infrastructure -s src/Meridian.Api --no-build
step client;     npm --prefix client run typecheck && npm --prefix client run lint && npm --prefix client run format:check && npm --prefix client test
printf '\nVERIFY: PASSED\n'
