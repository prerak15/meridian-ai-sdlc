// Shared helpers for the playbook hooks. Works with Claude Code and with GitHub Copilot, which reads
// .claude/settings.json and passes Claude-style events (PreToolUse/PostToolUse) with snake_case fields.
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function readEvent() {
  let raw = ''
  try {
    raw = readFileSync(0, 'utf8')
  } catch {
    /* no stdin */
  }
  const event = raw ? JSON.parse(raw) : {}
  let input = event.tool_input ?? event.toolInput ?? event.toolArgs ?? event.tool_args ?? {}
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input)
    } catch {
      input = { command: input }
    }
  }
  const tool = String(event.tool_name ?? event.toolName ?? '')
  const filePath = String(input.file_path ?? input.filePath ?? input.path ?? input.notebook_path ?? '').replaceAll('\\', '/')
  const command = String(input.command ?? input.cmd ?? '')
  const content = [input.content, input.new_string, input.newString, input.code, ...(input.edits ?? []).map((e) => e.new_string)]
    .filter(Boolean)
    .join('\n')
  return { event, tool, input, filePath, command, content }
}

export const isFileEdit = ({ tool, filePath }) =>
  /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool) || (/edit|write|create|replace|insert|patch/i.test(tool) && filePath !== '')

export const isCommand = ({ tool, command }) =>
  /^Bash$/.test(tool) || (/bash|shell|terminal|execute|run_?in|command|powershell/i.test(tool) && command !== '')

/** Repo-relative path ("src/..." even if the agent passed an absolute path). */
export function relativePath(filePath) {
  const root = git('rev-parse', '--show-toplevel').replaceAll('\\', '/')
  return root && filePath.toLowerCase().startsWith(root.toLowerCase() + '/') ? filePath.slice(root.length + 1) : filePath.replace(/^\.\//, '')
}

export function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

/** Records every gate decision so the Copilot evaluator can report which hooks fired. */
export function record(hook, decision, detail) {
  try {
    const dir = join(git('rev-parse', '--show-toplevel') || '.', '.copilot-eval', 'logs')
    mkdirSync(dir, { recursive: true })
    appendFileSync(join(dir, 'hook-decisions.jsonl'), JSON.stringify({ ts: new Date().toISOString(), hook, decision, detail }) + '\n')
  } catch {
    /* never fail the agent because logging failed */
  }
}

/** Blocks the action and explains the route to approval (playbook: "a block should explain itself"). */
export function deny(hook, reason) {
  record(hook, 'deny', reason)
  const message = `[${hook}] ${reason}`
  // Copilot reads permissionDecision from stdout; Claude Code reads exit code 2 + stderr.
  process.stdout.write(
    JSON.stringify({
      permissionDecision: 'deny',
      permissionDecisionReason: message,
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: message },
    }),
  )
  process.stderr.write(message + '\n')
  process.exit(2)
}

export function allow() {
  process.stdout.write('{}')
  process.exit(0)
}
