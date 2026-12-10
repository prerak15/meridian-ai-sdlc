// Every tool call · The other guards check file edits (by path and content) and terminal commands (by their text).
// This guard closes the routes past them that matter:
//   - Playwright's run-code tools (browser_run_code_unsafe, browser_evaluate): code run in the MCP server or the page,
//     which no guard can read. .mcp.json leaves them out; this holds if VS Code ignores that list. The verifier's
//     other browser tools (navigate, click, type, snapshot, screenshot) stay open.
//   - GitHub write tools: nothing leaves this machine (push-gate covers the terminal). Re-review this rule when the
//     workflow moves to the work repository: if `main` there has branch protection and required reviews, the team may
//     let the agent push its branch and open a PR (never merge).
//   - a terminal command the guards cannot read (powershell -EncodedCommand, Invoke-Expression, base64 decoding);
//   - running a script that is not committed as it is (.\\x.ps1, powershell -File x.ps1, node x.mjs, bash x.sh, …):
//     the agent may write scripts, which show in the PR, but the guards cannot see what a script does, so it runs one
//     only after the engineer has reviewed and committed it.
// Runs first in pre-tool.mjs, for every tool, before the fast path for reads.
import { allow, deny, git, isCommand, isOutside, readEvent, relativePath } from './lib.mjs'

const RUN_CODE = /run_?code|browser_?evaluate$/i
const GITHUB_WRITE = /(?:^|[^a-z])(?:push_files|create_or_update_file|delete_file|create_pull_request|update_pull_request|merge_pull_request|create_issue|update_issue|add_issue_comment|create_branch|create_repository|fork_repository|create_release|create_gist|update_gist|create_pending_pull_request_review|submit_pending_pull_request_review)$/i
const UNREADABLE = /\b(?:powershell|pwsh)(?:\.exe)?\b[^|;&\n]*\s-(?:e|ec|en|enc|enco\w*)\s+[^\s-]\S{7,}|\bInvoke-Expression\b|(?:^|[;|&({\n])\s*iex\b|FromBase64String|\bbase64\s+(?:-d|--decode)\b/i

const e = readEvent()
if (RUN_CODE.test(e.tool)) deny('tool-gate', `${e.tool} runs code that no guard can read. Use the browser tools (navigate, snapshot, click, type, screenshot) instead.`)
if (GITHUB_WRITE.test(e.tool)) deny('tool-gate', `${e.tool} writes to GitHub: nothing leaves this machine. Stop and report to the engineer.`)
if (isCommand(e) && UNREADABLE.test(e.command)) {
  deny('tool-gate', 'The guards cannot read this command (an encoded command, Invoke-Expression or decoded text). Run the plain command instead.')
}
if (isCommand(e)) {
  for (const script of scriptsRun(e.command)) {
    const path = /[$%]/.test(script) ? '' : relativePath(script)
    if (path === '' || isOutside(path)) {
      deny('tool-gate', `This command runs ${script}, a script the guards cannot place in this repository. Run only scripts in this repository, named by their path.`)
    }
    if (git('ls-tree', '--name-only', 'HEAD', '--', path) === '' || git('diff', '--name-only', 'HEAD', '--', path) !== '') {
      deny('tool-gate', `This command runs ${path}, which is new or changed since the last commit. The guards cannot see what a script does, so a script runs only as committed: ask the engineer to review and commit it, or run its commands one at a time.`)
    }
  }
}
allow()

/**
 * Script files a command runs: a segment that starts with a script path (.\\x.ps1, & 'x.ps1', . .\\x.ps1, x.bat), or
 * with a program that runs one (powershell -File x.ps1, node x.mjs, bash x.sh, python x.py, cmd /c x.bat, npx tsx x.ts),
 * whose script paths all count, quoted ones included. A path with $ or % in it cannot be read and is returned as is.
 */
function scriptsRun(command) {
  const SCRIPT = /\.(?:ps1|psm1|bat|cmd|sh|bash|zsh|py|m?js|cjs|m?ts|cts)$/i
  const RUNNER = /^(?:node|bash|sh|zsh|python3?|py|powershell|pwsh|cmd|tsx|ts-node|deno|bun|start-process|saps|start|import-module|ipmo|invoke-command|icm|start-job)(?:\.exe)?$/i
  const out = new Set()
  for (const segment of String(command).split(/[;|&(){}\n]/)) {
    const words = (segment.match(/'[^']*'|"[^"]*"|\S+/g) ?? []).map((w) => w.replace(/^['"]|['"]$/g, ''))
    while (words.length && /^(?:\.|call|npx|pnpx)$/i.test(words[0])) words.shift()
    while (words.length && words[0].startsWith('-')) words.shift() // npx's own options
    if (words.length === 0) continue
    const name = words[0].split(/[\\/]/).pop()
    if (SCRIPT.test(words[0]) && !RUNNER.test(name)) out.add(words[0])
    else if (RUNNER.test(name)) {
      for (const w of segment.split(/[\s'"=,]+/)) {
        const path = w.replace(/^-\w+:/, '')
        if (SCRIPT.test(path) && !path.startsWith('-')) out.add(path)
      }
    }
  }
  return [...out]
}
