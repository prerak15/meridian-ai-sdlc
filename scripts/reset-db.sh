#!/usr/bin/env bash
# macOS/Linux equivalent of reset-db.ps1: deletes the local SQLite dev database; the next API start recreates and seeds it.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -f src/Meridian.Api/meridian-dev.db*
echo 'SQLite dev database removed. Start the API to recreate and seed it.'
