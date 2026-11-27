#!/usr/bin/env bash
# macOS/Linux equivalent of run.ps1 (SQLite only). Usage: ./scripts/run.sh [--reset-db]
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "${1:-}" == "--reset-db" ]] && rm -f src/Meridian.Api/meridian-dev.db*
export ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://localhost:5080
dotnet run --project src/Meridian.Api --no-launch-profile &
API_PID=$!
trap 'kill $API_PID 2>/dev/null' EXIT
for _ in $(seq 1 90); do curl -sf http://localhost:5080/health/ready >/dev/null && break; sleep 1; done
echo "API ready → http://localhost:5080/scalar/v1 ; client → http://localhost:5173"
npm --prefix client run dev
