// Shared helpers for the playbook hooks, registered for GitHub Copilot in .github/hooks/sdlc-gates.json.
// Copilot's hook events (preToolUse, postToolUse, agentStop, subagentStop) pass camelCase fields (toolName, toolArgs);
// the snake_case fields of the Claude-compatible events (tool_name, tool_input) are read too, so the same scripts work
// whichever event format a host sends.
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'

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
  // Windows PowerShell 5.1 puts a UTF-8 byte-order mark in front of text it pipes to node when the console code page
  // is 65001 (and a second one when $OutputEncoding is UTF-8, as a UTF-8 PowerShell profile sets it); JSON.parse rejects it.
  const raw = stdin.replace(/^\uFEFF+/, '')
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
  // apply_patch (Copilot) carries its paths and text in the patch itself; "*** Move to:" names a rename's target.
  const patch = String(input.input ?? input.patch ?? '')
  const filePaths = [
    input.file_path,
    input.filePath,
    input.path,
    input.notebook_path,
    ...replacements.map((r) => r.filePath ?? r.file_path),
    ...[...patch.matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to):\s*(.+)$/gm)].map((m) => m[1].trim()),
  ]
    .filter(Boolean)
    .map((p) => String(p).replaceAll('\\', '/'))
  const filePath = filePaths[0] ?? ''
  // write_bash / write_powershell (Copilot CLI) type text into a shell that is already running: check it as a command.
  const typed = /^write_(bash|powershell)$/i.test(tool) ? input.input : undefined
  const command = String(input.command ?? input.cmd ?? typed ?? '')
  const content = [
    input.content,
    input.file_text,
    input.new_string,
    input.new_str,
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

/** Repo-relative path ("src/..." even if the agent passed an absolute path, a file:// URI or a path with ".."). */
export function relativePath(filePath) {
  const root = git('rev-parse', '--show-toplevel').replaceAll('\\', '/')
  const p = normalizePath(filePath)
  return root && p.toLowerCase().startsWith(root.toLowerCase() + '/') ? p.slice(root.length + 1) : p.replace(/^\.\//, '')
}

/**
 * Forward slashes, file:// URIs decoded (file:///c%3A/repo/x → c:/repo/x) and "." / ".." resolved, so that
 * "src/../.github/hooks/x" cannot step around a rule anchored on ".github/" or "src/". A UNC "//server/share" prefix is kept.
 */
function normalizePath(filePath) {
  let p = String(filePath).replaceAll('\\', '/')
  if (/^file:\/\//i.test(p)) {
    try {
      p = decodeURIComponent(new URL(p).pathname).replace(/^\/(?=[A-Za-z]:)/, '')
    } catch {
      return p // not a valid URI: keep it as given
    }
  }
  if (p === '') return p
  return (p.startsWith('//') ? '/' : '') + posix.normalize(p)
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

/**
 * Records every gate decision to .copilot-eval/logs/hook-decisions.jsonl, only when MERIDIAN_HOOK_LOG=1 is set
 * (for debugging a hook). Off by default: nothing reads the log.
 */
export function record(hook, decision, detail) {
  if (process.env.MERIDIAN_HOOK_LOG !== '1') return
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
  // preToolUse: exit 2 is a deny for Copilot and Claude Code alike; Copilot also reads permissionDecision(Reason) from
  // stdout and Claude Code the reason from stderr.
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

/** The one-command check as the agent should run it on this machine (verify.ps1 on Windows). */
export const verifyCommand = () =>
  process.platform !== 'win32' && existsSync(join(repoRoot(), 'scripts', 'verify.sh')) ? './scripts/verify.sh' : 'powershell -ExecutionPolicy Bypass -File .\\scripts\\verify.ps1'

// What a verify run vouches for: everything git sees except the stage documents, docs, agent and editor settings and
// Markdown. Build and lint configuration (client/package.json, Vite/ESLint/TypeScript config, Directory.*.props,
// .editorconfig, Meridian.slnx) and scripts/ count: changing them after a PASS can change the result.
const NOT_VERIFIED = /^(intent|docs|\.github|\.vscode|\.claude|\.copilot-eval)\/|\.md$/i

/**
 * Uncommitted changes to verified paths, deletions and both sides of a move included. Read with -z and untrimmed:
 * git() trims its output, which cut the leading space off the first porcelain line (" M src/a.cs" was read as
 * "rc/a.cs"), so the first edited file was never counted.
 */
function changedPaths(root) {
  let out = ''
  try {
    out = execFileSync('git', ['status', '--porcelain=v1', '-z', '-uall'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return []
  }
  const entries = out.split('\0')
  const paths = []
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].length < 4) continue
    paths.push(entries[i].slice(3))
    // With -z a rename or copy ("R"/"C") is followed by its other path as a separate entry.
    if (/[RC]/.test(entries[i].slice(0, 2))) paths.push(entries[++i])
  }
  return paths.filter((p) => p && !NOT_VERIFIED.test(p))
}

/**
 * When a path last changed: the later of its mtime and ctime (a move or copy that keeps the mtime still sets the
 * ctime). A deleted path has no times of its own; the nearest folder that still exists changed when it was removed.
 */
function changedAt(root, path) {
  for (let p = path; ; p = posix.dirname(p)) {
    try {
      const s = statSync(join(root, p))
      return Math.max(s.mtimeMs, s.ctimeMs)
    } catch {
      if (p === '.' || p === '/') return Date.now()
    }
  }
}

/**
 * The machine-written verify result (scripts/verify.* write .copilot-eval/verify/last.json) compared with the
 * uncommitted changes. `fresh` is true only when the last run PASSED on this commit and started after the newest
 * change (an edit, a deletion or a move), so the verdict never depends on a model reading terminal output.
 */
export function verifyState() {
  const root = repoRoot()
  const changed = changedPaths(root)
  const newestChange = Math.max(0, ...changed.map((p) => changedAt(root, p)))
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

/**
 * agentStop / subagentStop (Stop / SubagentStop): keep the agent working, with the reason fed back to it.
 * Both Copilot and Claude Code read {"decision":"block","reason"} from stdout only when the hook exits 0
 * (for these events Copilot treats exit 2 as a warning), so this exits 0.
 */
export function block(hook, event, reason) {
  record(hook, 'block', reason)
  process.stdout.write(JSON.stringify({ decision: 'block', reason }))
  process.stderr.write(`[${hook}] ${event}: ${reason}\n`)
  process.exit(0)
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
