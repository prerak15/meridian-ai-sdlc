#!/usr/bin/env bash
# macOS/Linux equivalent of app.ps1: start | stop | status, for agents and scripted checks.
# start launches the API (5080) and client (5173) detached with logs in .copilot-eval/app/, waits until both answer,
# then prints "APP: READY" (exit 0) or "APP: FAILED" (exit 1, app stopped again). Always pair start with stop.
# Usage: ./scripts/app.sh start [--reset-db] | stop | status
set -uo pipefail
cd "$(dirname "$0")/.."
dir=.copilot-eval/app
mkdir -p "$dir"
pid_file="$dir/pids"
up() { curl -sf --max-time 3 "$1" >/dev/null; }

stop_app() {
  if [[ -f "$pid_file" ]]; then
    while read -r id; do
      [[ -n "$id" ]] && { pkill -TERM -P "$id" 2>/dev/null; kill "$id" 2>/dev/null; }
    done <"$pid_file"
    rm -f "$pid_file"
  fi
  for port in 5080 5173; do
    lsof -ti "tcp:$port" -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null || true
  done
}

case "${1:-status}" in
  status)
    if up http://localhost:5080/health/ready && up http://localhost:5173; then echo "APP: RUNNING"; else echo "APP: STOPPED"; fi ;;
  stop)
    stop_app; echo "APP: STOPPED" ;;
  start)
    stop_app
    [[ "${2:-}" == "--reset-db" ]] && rm -f src/Meridian.Api/meridian-dev.db*
    stamp=$(date +%Y%m%d-%H%M%S)
    ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://localhost:5080 \
      nohup dotnet run --project src/Meridian.Api --no-launch-profile >"$dir/api-$stamp.log" 2>&1 &
    echo $! >"$pid_file"
    nohup npm --prefix client run dev >"$dir/client-$stamp.log" 2>&1 &
    echo $! >>"$pid_file"
    for _ in $(seq 1 90); do
      up http://localhost:5080/health/ready && up http://localhost:5173 && break
      sleep 2
    done
    if up http://localhost:5080/health/ready && up http://localhost:5173; then
      echo "APP: READY api=http://localhost:5080/scalar/v1 client=http://localhost:5173"
      echo "Logs: $dir/api-$stamp.log  $dir/client-$stamp.log"
      echo "Stop it when done: ./scripts/app.sh stop"
    else
      echo "APP: FAILED (see $dir/api-$stamp.log, $dir/client-$stamp.log)"
      stop_app
      exit 1
    fi ;;
  *) echo "usage: $0 start [--reset-db] | stop | status"; exit 64 ;;
esac
