#!/usr/bin/env bash
# macOS/Linux equivalent of setup.ps1 (for testing off Windows).
set -euo pipefail
cd "$(dirname "$0")/.."
dotnet --list-sdks | grep -q '^10\.' || { echo ".NET 10 SDK required (brew install --cask dotnet-sdk)"; exit 1; }
node -e 'process.exit(+process.versions.node.split(".")[0] >= 24 ? 0 : 1)' || { echo "Node 24+ required"; exit 1; }
dotnet tool restore
dotnet restore Meridian.slnx
npm --prefix client ci
git config core.hooksPath .githooks
echo "Setup complete. Next: ./scripts/run.sh"
