#!/usr/bin/env bash
# macOS/Linux equivalent of verify.ps1. Stops at the first failure; ends with "VERIFY: PASSED".
# Also writes .copilot-eval/verify/verify-<time>.log and .copilot-eval/verify/last.json (RUNNING|PASSED|FAILED|BLOCKED)
# so agents read the result from a file instead of capturing terminal output. One run at a time.
# --if-stale reuses the last run when it PASSED on this commit and no code changed since (prints "VERIFY: PASSED (reused …)").
# Usage: ./scripts/verify.sh [--skip-client] [--if-stale]
set -uo pipefail
cd "$(dirname "$0")/.."
skip_client=0; if_stale=0
for arg in "$@"; do
  case "$arg" in
    --skip-client) skip_client=1 ;;
    --if-stale) if_stale=1 ;;
    *) echo "usage: $0 [--skip-client] [--if-stale]"; exit 64 ;;
  esac
done
if [[ $if_stale -eq 1 && $skip_client -eq 0 ]] && node scripts/verify-fresh.mjs; then exit 0; fi
dir=.copilot-eval/verify
mkdir -p "$dir"
result_file="$dir/last.json"
log="$PWD/$dir/verify-$(date +%Y%m%d-%H%M%S).log"
started_at=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
head=$(git rev-parse HEAD 2>/dev/null || true)

save_result() { # result failedStep exitCode
  local finished=""
  [[ "$1" != RUNNING ]] && finished=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
  local skip=false; [[ $skip_client -eq 1 ]] && skip=true
  printf '{"result":"%s","failedStep":"%s","exitCode":%s,"startedAt":"%s","finishedAt":"%s","head":"%s","skipClient":%s,"pid":%s,"log":"%s"}' \
    "$1" "${2:-}" "${3:-0}" "$started_at" "$finished" "$head" "$skip" "$$" "$log" >"$result_file"
}

if [[ -f "$result_file" ]] && grep -q '"result":"RUNNING"' "$result_file"; then
  other=$(sed -E 's/.*"pid":([0-9]+).*/\1/' "$result_file")
  if [[ -n "$other" ]] && kill -0 "$other" 2>/dev/null; then
    echo "VERIFY: BLOCKED another verify run (pid $other) is still running; wait for it to finish, then read $result_file"
    exit 2
  fi
fi
save_result RUNNING
trap 'grep -q "\"result\":\"RUNNING\",.*\"pid\":$$," "$result_file" 2>/dev/null && save_result FAILED interrupted 1' EXIT
exec > >(tee -a "$log") 2>&1

run() {
  local name="$1"; shift
  printf '\n==> %s\n' "$name"
  "$@"
  local code=$?
  if [[ $code -ne 0 ]]; then
    echo "VERIFY: FAILED at '$name' (exit code $code)"
    echo "Log: $log"
    save_result FAILED "$name" "$code"
    exit 1
  fi
}
run 'dotnet build (warnings are errors)' dotnet build Meridian.slnx --nologo -v q
run 'dotnet test (unit, integration, architecture)' dotnet test --solution Meridian.slnx --no-build
run 'EF model has no pending changes' dotnet ef migrations has-pending-model-changes -p src/Meridian.Infrastructure -s src/Meridian.Api --no-build
if [[ $skip_client -eq 0 ]]; then
  run 'client typecheck' npm --prefix client run typecheck
  run 'client lint' npm --prefix client run lint
  run 'client format check' npm --prefix client run format:check
  run 'client tests' npm --prefix client test
fi
printf '\nVERIFY: PASSED\nLog: %s\n' "$log"
save_result PASSED
