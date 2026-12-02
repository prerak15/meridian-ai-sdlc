#!/usr/bin/env bash
# macOS/Linux equivalent of setup.ps1. Usage: ./scripts/setup.sh [--disable-push]
set -euo pipefail
cd "$(dirname "$0")/.."
step() { printf '\n==> %s\n' "$1"; }
fail() { echo "SETUP FAILED: $1"; exit 1; }

step 'Checking prerequisites'
command -v dotnet >/dev/null || fail '.NET SDK not found (brew install --cask dotnet-sdk).'
dotnet --list-sdks | grep -q '^10\.' || fail '.NET 10 SDK not found (dotnet --list-sdks).'
command -v node >/dev/null || fail 'Node.js not found (brew install node).'
node -e 'process.exit(+process.versions.node.split(".")[0] >= 24 ? 0 : 1)' || fail "Node.js 24 or newer required (found $(node --version))."
command -v git >/dev/null || fail 'Git not found.'
echo ".NET SDK $(dotnet --version)  Node $(node --version)  $(git --version)"

step 'Restoring .NET local tools (dotnet-ef) and packages'
dotnet tool restore
dotnet restore Meridian.slnx

step 'Installing client packages'
npm --prefix client ci

if [[ "${1:-}" == "--disable-push" ]]; then
  step 'Disabling git push for all remotes (code and data stay on this machine)'
  for remote in $(git remote); do
    git remote set-url --push "$remote" PUSH-DISABLED
    echo "  $remote -> fetch-only"
  done
fi

printf '\nSetup complete. Next: ./scripts/run.sh\n'
