#!/usr/bin/env node
// PreToolUse hook for AI agents that support Claude-Code-style hooks (.claude/settings.json).
// Reads the tool call JSON on stdin and blocks edits to protected paths. Exit 2 = block (message goes to the agent).
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const path = String(input?.tool_input?.file_path ?? input?.tool_input?.path ?? '').replaceAll('\\', '/')

const rules = [
  [/Persistence\/Migrations\/\d+_.+\.Designer\.cs$/, 'Generated migration designer files must not be edited. Create a new migration instead.'],
  [/AppDbContextModelSnapshot\.cs$/, 'The EF model snapshot is generated. Run `dotnet ef migrations add <Name>`.'],
  [/(^|\/)\.env(\..*)?$|secrets?\.json$/i, 'Secret files are off-limits to agents.'],
  [/(^|\/)(global\.json|Directory\.Packages\.props)$/, 'SDK and package versions are owned by the platform team; propose changes via an ADR.'],
]
for (const [re, reason] of rules) {
  if (re.test(path)) {
    console.error(`Blocked edit to ${path}: ${reason}`)
    process.exit(2)
  }
}
process.exit(0)
