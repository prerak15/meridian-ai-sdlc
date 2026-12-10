// Stage 3 · Hooks as build-time guardrails — block edits to protected paths.
import { allow, deny, isFileEdit, readEvent, relativePath } from './lib.mjs'

const e = readEvent()
if (!isFileEdit(e)) allow()

const rules = [
  [/Persistence\/Migrations\/\d+_[^/]+\.cs$/, 'Existing EF migrations are immutable. Create a new one: dotnet ef migrations add <Name> -p src/Meridian.Infrastructure -s src/Meridian.Api -o Persistence/Migrations'],
  [/AppDbContextModelSnapshot\.cs$/, 'The EF model snapshot is generated. Change the model and add a migration instead.'],
  [/(^|\/)(global\.json|Directory\.Packages\.props|Directory\.Build\.props|package-lock\.json)$/, 'SDK and dependency versions are owned by the platform team ("Do not bump dependency versions"). Ask a human to make this change.'],
  [/(^|\/)client\/package\.json$/, 'Client dependencies are owned by the platform team. Ask a human to add or change packages.'],
  [/\.csproj$/, 'Project files (package references, build settings) are owned by the platform team. Ask a human.'],
  [/(^|\/)\.env(\..+)?$|(^|\/)secrets?\.json$/i, 'Secret files are off-limits.'],
  // Every place Copilot reads hooks from: .github/hooks/*.json, .github/copilot/settings*.json and .claude/settings*.json;
  // and .vscode/settings.json, which turns the hooks and AGENTS.md on and lists the commands that run without asking.
  [/^\.github\/(hooks\/|copilot\/settings)|^\.claude\/(settings|hooks\/)|^\.vscode\/settings\.json$/i, 'Hooks and agent settings are governance controls; changes go through human review.'],
]
for (const path of e.filePaths.map(relativePath)) {
  for (const [re, reason] of rules) if (re.test(path)) deny('protect-paths', `${path}: ${reason}`)
}
allow()
