// Stage 3 · Hooks as build-time guardrails — block changes to protected paths, with the edit tools or from a terminal.
// Protected are only what the engineer's PR review cannot catch, and what the platform team owns: the files that decide
// or record the verdict (the verify and app scripts, their results, the review and verification records), the hooks
// and their settings, git's own data, anything outside the repo; versions, project files, migrations and secrets.
// Everything else (agent instructions, skills, lint/test configuration, …) the agent may change; the PR shows it.
// Changes to protected paths are listed in plan.md under "Human applies" and made by the engineer.
import { allow, deny, holdsRepository, isCommand, isFileEdit, isOutside, reach, readEvent, relativePath, terminalWrites } from './lib.mjs'

const HUMAN = 'Changes go through human review: list the change in plan.md under "Human applies" for the engineer.'
const rules = [
  [/(^|\/)Persistence\/Migrations\/\d+_[^/]+\.cs$/i, 'Existing EF migrations are immutable. Create a new one: dotnet ef migrations add <Name> -p src/Meridian.Infrastructure -s src/Meridian.Api -o Persistence/Migrations'],
  [/AppDbContextModelSnapshot\.cs$/, 'The EF model snapshot is generated. Change the model and add a migration instead.'],
  [/(^|\/)(global\.json|Directory\.Packages\.props|Directory\.Build\.props|package-lock\.json)$/, 'SDK and dependency versions are owned by the platform team ("Do not bump dependency versions"). Ask a human to make this change.'],
  [/(^|\/)client\/package\.json$/, 'Client dependencies are owned by the platform team. Ask a human to add or change packages.'],
  [/\.csproj$/, 'Project files (package references, build settings) are owned by the platform team. Ask a human.'],
  [/(^|\/)\.env(\..+)?$|(^|\/)secrets?\.json$/i, 'Secret files are off-limits.'],
  // Every place Copilot reads hooks from: .github/hooks/*.json, .github/copilot/settings*.json and .claude/settings*.json;
  // and .vscode/settings.json, which turns the hooks and AGENTS.md on.
  [/^\.github\/(hooks\/|copilot\/settings)|^\.claude\/(settings|hooks\/)|^\.vscode\/settings\.json$/i, `Hooks and agent settings are governance controls. ${HUMAN}`],
  // What decides and records the verdict; a change here can fake a PASS that the PR diff does not show.
  [/^scripts(\/|$)/i, `scripts/ holds verify.ps1 and app.ps1, which decide whether the work passes. ${HUMAN}`],
  [/^\.copilot-eval(\/|$)/i, '.copilot-eval/ holds machine-written results and logs (verify results, hook decisions, the prompt log); only the scripts and hooks write them.'],
  [/^intent\/[^/]+\/(review|verification)\.md$/i, "The verdict-gate hook writes this record from the reviewer's and the verifier's final replies; nobody edits it."],
  [/^\.git(\/|$)/i, "Git's own data (config, hooks, refs) is off-limits."],
]
// Settings outside the repo that turn hooks off or approve commands (VS Code and Copilot user settings).
const OUTSIDE_GOVERNANCE = /(^|[\\/])\.copilot([\\/]|$)|[\\/]Code(?: - Insiders)?[\\/]User[\\/]|chat\.useHooks|disableAllHooks|managed-settings/i

const reasonFor = (path) => rules.find(([re]) => re.test(path))?.[1]
const WHOLE = 'The agent never deletes, moves or overwrites the repository as a whole; name the files to change.'

/** Denies a change to `path`, or to a protected file it reaches (a folder's contents, a wildcard's matches). */
function guard(path, what) {
  if (holdsRepository(path)) deny('protect-paths', `${what} ${path === '.' ? 'the whole repository (.)' : `${path}, which holds this repository`}. ${WHOLE}`)
  const reason = reasonFor(path)
  if (reason) deny('protect-paths', `${what} ${path}. ${reason}`)
  for (const file of reach(path)) {
    const inner = reasonFor(file)
    if (inner) deny('protect-paths', `${what} ${path}, which reaches ${file}. ${inner}`)
  }
}

const e = readEvent()

if (isFileEdit(e)) {
  for (const path of e.filePaths.map(relativePath)) {
    if (isOutside(path) && !holdsRepository(path)) deny('protect-paths', `${path} is outside this repository. The agent changes files in this repository only.`)
    guard(path, 'This changes')
  }
}

if (isCommand(e)) {
  const w = terminalWrites(e.command)
  if (w.any) {
    if (OUTSIDE_GOVERNANCE.test(e.command)) {
      deny('protect-paths', 'This command would change VS Code or Copilot settings, which decide whether the hooks run and which commands need approval. Only the engineer changes them.')
    }
    for (const path of w.named) guard(path, 'This command changes')
  }
}
allow()
