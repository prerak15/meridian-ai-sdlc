// Shared helpers for the playbook hooks. Works with Claude Code and with GitHub Copilot, which reads
// .claude/settings.json and passes Claude-style events (PreToolUse/PostToolUse) with snake_case fields.
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// stdin can be read once per process; pre-tool.mjs runs several hooks in one process, so keep it.
let stdin = null

export function readEvent() {
  if (stdin === null) {
    try {
      stdin = readFileSync(0, 'utf8')
    } catch {
      stdin = ''
    }
  }
  const raw = stdin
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
  const replacements = Array.isArray(input.replacements) ? input.replacements : []
  // apply_patch (Copilot) carries its paths and text in the patch itself.
  const patch = String(input.input ?? input.patch ?? '')
  const filePaths = [
    input.file_path,
    input.filePath,
    input.path,
    input.notebook_path,
    ...replacements.map((r) => r.filePath ?? r.file_path),
    ...[...patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File:\s*(.+)$/gm)].map((m) => m[1].trim()),
  ]
    .filter(Boolean)
    .map((p) => String(p).replaceAll('\\', '/'))
  const filePath = filePaths[0] ?? ''
  const command = String(input.command ?? input.cmd ?? '')
  const content = [
    input.content,
    input.new_string,
    input.newString,
    input.code,
    patch,
    ...(input.edits ?? []).map((e) => e.new_string ?? e.newString),
    ...replacements.map((r) => r.newString ?? r.new_string),
  ]
    .filter(Boolean)
    .join('\n')
  return { event, tool, input, filePath, filePaths, command, content }
}

/** The change folder intent/<ID>-<slug> named by the branch (feat/<ID>-…, fix/<ID>-…), or undefined. */
export function changeFolder() {
  const branch = git('branch', '--show-current')
  const id = /^(?:feat|feature|fix|bugfix|hotfix)\/([A-Za-z]+-\d+)/.exec(branch)?.[1]?.toUpperCase()
  if (!id || !existsSync('intent')) return undefined
  return readdirSync('intent').find((d) => d.toUpperCase().startsWith(`${id}-`))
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

// Memoised per process: hooks in the same run ask git the same questions (branch, top level).
const gitCache = new Map()
export function git(...args) {
  const key = args.join('\0')
  if (!gitCache.has(key)) {
    let out = ''
    try {
      out = execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch {
      out = ''
    }
    gitCache.set(key, out)
  }
  return gitCache.get(key)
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

/** Thrown by allow() when pre-tool.mjs runs the hooks in one process: "this hook is done, run the next". */
export const ALLOW = Symbol('allow')

export function allow() {
  if (globalThis.__hookChain) throw ALLOW
  process.stdout.write('{}')
  process.exit(0)
}

/** Repo root (falls back to the working directory). */
export const repoRoot = () => git('rev-parse', '--show-toplevel') || '.'

/**
 * The machine-written verify result (scripts/verify.* write .copilot-eval/verify/last.json) compared with the
 * uncommitted code changes. `fresh` is true only when the last run PASSED and started after the newest code edit,
 * so the verdict never depends on a model reading terminal output.
 */
export function verifyState() {
  const root = repoRoot()
  const changed = git('status', '--porcelain=v1', '-uall')
    .split('\n')
    .filter(Boolean)
    .map((l) => l.slice(3).split(' -> ').pop().replace(/^"|"$/g, ''))
    .filter((p) => /^(src|client\/src|tests)\//.test(p) && existsSync(join(root, p)))
  const newestChange = Math.max(0, ...changed.map((p) => statSync(join(root, p)).mtimeMs))
  let last = null
  try {
    last = JSON.parse(readFileSync(join(root, '.copilot-eval', 'verify', 'last.json'), 'utf8').replace(/^﻿/, ''))
  } catch {
    /* never run */
  }
  const started = last?.startedAt ? Date.parse(last.startedAt) : 0
  // A result from an earlier commit (or an earlier day) is stale even if it says PASSED.
  // A -SkipClient run never checked the client, so it cannot certify the change either.
  const fresh = last?.result === 'PASSED' && !last.skipClient && started >= newestChange && last.head === git('rev-parse', 'HEAD')
  return { changed, newestChange, last, fresh }
}

/** Stop / SubagentStop: keep the agent working, with the reason fed back to it (Claude Code and Copilot formats). */
export function block(hook, event, reason) {
  record(hook, 'block', reason)
  process.stdout.write(JSON.stringify({ decision: 'block', reason, hookSpecificOutput: { hookEventName: event, decision: 'block', reason } }))
  process.stderr.write(`[${hook}] ${reason}\n`)
  process.exit(2)
}

/** The final assistant text of a turn, when the host passes it (directly or via a transcript); null if unknown. */
export function lastAssistantText(event) {
  const direct = event.last_assistant_message ?? event.lastAssistantMessage ?? event.last_message ?? event.response
  if (typeof direct === 'string') return direct
  const transcript = event.agent_transcript_path ?? event.transcript_path ?? event.transcriptPath
  if (!transcript || !existsSync(transcript)) return null
  try {
    const lines = readFileSync(transcript, 'utf8').trim().split('\n').reverse()
    for (const line of lines) {
      const entry = JSON.parse(line)
      const msg = entry.message ?? entry
      if ((entry.type ?? msg.role) !== 'assistant') continue
      const parts = Array.isArray(msg.content) ? msg.content : [{ type: 'text', text: String(msg.content ?? '') }]
      const text = parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n')
      if (text.trim()) return text
    }
  } catch {
    return null
  }
  return null
}
