#!/usr/bin/env bash
# macOS/Linux equivalent of run.ps1 (SQLite only; LocalDB is Windows-only). Usage: ./scripts/run.sh [--reset-db]
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${1:-}" == "--reset-db" ]]; then rm -f src/Meridian.Api/meridian-dev.db*; fi
export ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://localhost:5080
echo "Starting API (Sqlite) on http://localhost:5080 ..."
dotnet run --project src/Meridian.Api --no-launch-profile &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT
healthy=0
for _ in $(seq 1 120); do
  kill -0 "$API_PID" 2>/dev/null || break
  if curl -sf --max-time 3 http://localhost:5080/health/ready >/dev/null; then healthy=1; break; fi
  sleep 1
done
if [[ $healthy -ne 1 ]]; then echo "API did not become healthy. Check the output above."; exit 1; fi
echo "API ready:  http://localhost:5080/scalar/v1"
echo "Client:     http://localhost:5173  (Ctrl+C stops both)"
npm --prefix client run dev
