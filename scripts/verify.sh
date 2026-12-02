#!/usr/bin/env bash
# macOS/Linux equivalent of verify.ps1. Stops at the first failure; ends with "VERIFY: PASSED".
# Usage: ./scripts/verify.sh [--skip-client]
set -uo pipefail
cd "$(dirname "$0")/.."
run() {
  local name="$1"; shift
  printf '\n==> %s\n' "$name"
  "$@"
  local code=$?
  if [[ $code -ne 0 ]]; then echo "VERIFY: FAILED at '$name' (exit code $code)"; exit 1; fi
}
run 'dotnet build (warnings are errors)' dotnet build Meridian.slnx --nologo -v q
run 'dotnet test (unit, integration, architecture)' dotnet test --solution Meridian.slnx --no-build
run 'EF model has no pending changes' dotnet ef migrations has-pending-model-changes -p src/Meridian.Infrastructure -s src/Meridian.Api --no-build
if [[ "${1:-}" != "--skip-client" ]]; then
  run 'client typecheck' npm --prefix client run typecheck
  run 'client lint' npm --prefix client run lint
  run 'client format check' npm --prefix client run format:check
  run 'client tests' npm --prefix client test
fi
printf '\nVERIFY: PASSED\n'
