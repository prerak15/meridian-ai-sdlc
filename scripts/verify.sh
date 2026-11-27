#!/usr/bin/env bash
# macOS/Linux equivalent of verify.ps1.
set -euo pipefail
cd "$(dirname "$0")/.."
step() { printf '\n==> %s\n' "$1"; }
step build;      dotnet build Meridian.slnx --nologo -v q
step tests;      dotnet test --solution Meridian.slnx --no-build
step ef-pending; dotnet ef migrations has-pending-model-changes -p src/Meridian.Infrastructure -s src/Meridian.Api --no-build
step client;     npm --prefix client run typecheck && npm --prefix client run lint && npm --prefix client run format:check && npm --prefix client test
step guardrails
if [[ "$(git branch --show-current)" != "main" ]] && git rev-parse --verify --quiet main >/dev/null; then
  node scripts/guardrails/check.mjs --base main
else
  node scripts/guardrails/check.mjs --staged
fi
printf '\nVERIFY: PASSED\n'
