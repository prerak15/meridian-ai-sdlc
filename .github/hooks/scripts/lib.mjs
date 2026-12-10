// Shared helpers for the playbook hooks, registered for GitHub Copilot in .github/hooks/sdlc-gates.json.
// Copilot's hook events (userPromptSubmitted, preToolUse, postToolUse, agentStop, subagentStop) pass camelCase fields
// (sessionId, toolName, toolArgs, prompt, response); the snake_case fields of the Claude-compatible events (session_id,
// tool_name, tool_input, last_assistant_message) are read too, so the same scripts work whichever format a host sends.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { join, posix, resolve } from 'node:path'

// stdin can be read once per process; pre-tool.mjs runs several hooks in one process, so keep it.
let stdin = null
// The event being handled, for the decision log.
let current = { tool: '', sessionId: '' }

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
  if (input === null || typeof input !== 'object') input = {}
  const tool = String(event.tool_name ?? event.toolName ?? '')
  const sessionId = String(event.sessionId ?? event.session_id ?? '')
  const replacements = Array.isArray(input.replacements) ? input.replacements : []
  // apply_patch (Copilot) carries its paths and text in the patch itself; "*** Move to:" names a rename's target.
  const patch = String(input.input ?? input.patch ?? '')
  const filePaths = [
    input.file_path,
    input.filePath,
    input.path,
    input.notebook_path,
    input.dirPath,
    input.oldPath,
    input.newPath,
    input.new_path,
    input.destination,
    typeof input.uri === 'string' ? input.uri : undefined,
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
    input.newCode,
    input.code,
    patch,
    ...(Array.isArray(input.edits) ? input.edits : []).map((e) => e.new_string ?? e.newString),
    ...replacements.map((r) => r.newString ?? r.new_string),
  ]
    .filter(Boolean)
    .join('\n')
  current = { tool, sessionId }
  return { event, tool, input, filePath, filePaths, command, content, sessionId }
}

/** The change folder intent/<ID>-<slug> named by the branch (feat/<ID>-…, fix/<ID>-…), or undefined. */
export function changeFolder() {
  const branch = git('branch', '--show-current')
  const id = /^(?:feat|feature|fix|bugfix|hotfix)\/([A-Za-z]+-\d+)/.exec(branch)?.[1]?.toUpperCase()
  if (!id || !existsSync('intent')) return undefined
  return readdirSync('intent').find((d) => d.toUpperCase().startsWith(`${id}-`))
}

/** Application code and its tests: what a person must approve a plan for before it changes. */
export const CODE = /^(src|client\/src|tests)(\/|$)/

/** Words in a tool's name that say it changes files. */
export const CHANGES_FILES = /edit|write|create|replace|insert|patch|rename|move|delete|remove|unlink|erase|copy|mkdir|append|truncate|overwrite/i

export const isFileEdit = ({ tool, filePath }) => /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool) || (CHANGES_FILES.test(tool) && filePath !== '')

export const isCommand = ({ tool, command }) =>
  /^Bash$/.test(tool) || (/bash|shell|terminal|execute|run_?in|command|powershell/i.test(tool) && command !== '')

/** `git commit`, also with options before the subcommand (`git -c x=y commit`, `git --no-pager commit`). */
export const GIT_COMMIT = /(?:^|[\s;&|(])git\s+(?:-\S+\s+(?:[^-\s]\S*\s+)?)*commit\b/i

/**
 * Repo-relative path as it is on disk: "src/..." even if the agent passed an absolute path, a file:// URI, a path with
 * "..", or another case. On a case-insensitive file system, as on Windows, "Scripts/verify.ps1" is "scripts/verify.ps1",
 * so the rules and git lookups see the true case. The repository itself is "."; a path that leaves it, through ".." or
 * a link, comes back absolute, for isOutside().
 */
export function relativePath(filePath) {
  const p = normalizePath(filePath)
  if (p === '') return p
  const root = repoRootOnDisk()
  // normalizePath, not posix.normalize: a repository on a network share (//server/share/…) keeps its two slashes.
  const abs = /^(?:[A-Za-z]:\/|\/)/.test(p) ? p : normalizePath(`${root}/${p}`)
  const real = onDisk(abs)
  if (real.toLowerCase().startsWith(root.toLowerCase() + '/')) return real.slice(root.length + 1)
  return real.toLowerCase() === root.toLowerCase() ? '.' : real
}

/** A path relativePath() could not place inside this repository: absolute elsewhere, or climbing out with "..". */
export const isOutside = (path) => /^(?:[A-Za-z]:\/|\/|\.\.(?:\/|$))/.test(path)

/** A relativePath() result that holds the whole repository: "." itself, or a folder above it ("..", "C:/Users"). */
export function holdsRepository(path) {
  if (path === '.') return true
  if (!isOutside(path)) return false
  const folder = path.replace(/\/+$/, '').toLowerCase()
  return repoRootOnDisk().toLowerCase().startsWith(`${folder}/`)
}

// Machine-written files that git does not track, so that reach() knows a wildcard or folder can reach them too.
const UNTRACKED = ['.copilot-eval/verify/last.json', '.copilot-eval/logs/hook-decisions.jsonl', '.copilot-eval/logs/prompts.jsonl', '.git/config', '.git/index']

/**
 * The files a change to `path` (a relativePath() result) also changes beyond the path itself: for a folder, a wildcard
 * or the repository itself, every tracked file under it, and the untracked machine-written files. `Remove-Item -Recurse
 * tests` deletes the architecture tests; `Remove-Item -Recurse -Force *` deletes the hooks. A wildcard matches across
 * folders and in any case, as git's own pathspecs do: it may reach more than the shell would, never less.
 */
export function reach(path) {
  if (holdsRepository(path)) return [...trackedFiles(), ...UNTRACKED]
  if (isOutside(path)) return []
  const glob = /[*?[]/.test(path)
  if (!glob && !isFolder(path)) return []
  const pattern = new RegExp(
    `^${path
      .split(/(\*+|\?|\[[^\]/]*\])/)
      .map((part, i) => (i % 2 === 0 ? part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : part.startsWith('*') ? '.*' : part === '?' ? '.' : part.replace(/^\[!/, '[^')))
      .join('')}(?:/|$)`,
    'i',
  )
  return [...trackedFiles(), ...UNTRACKED].filter((file) => file !== path && pattern.test(file))
}

/** The paths named plus everything they reach (see reach()). */
export const withReach = (paths) => [...new Set(paths.flatMap((path) => [path, ...reach(path)]))]

const trackedFiles = () => git('ls-files', '-z').split('\0').filter(Boolean)

function isFolder(path) {
  try {
    return statSync(join(repoRootOnDisk(), path)).isDirectory()
  } catch {
    return false
  }
}

let rootOnDisk = null
const repoRootOnDisk = () => (rootOnDisk ??= onDisk((git('rev-parse', '--show-toplevel') || process.cwd()).replaceAll('\\', '/')))

/**
 * The longest part of an absolute path that exists, through realpath (its true case, links followed), plus the rest
 * as given: "C:/Repo/SRC/New.cs" → "C:/repo/src/New.cs" when only the folder exists yet.
 */
function onDisk(abs) {
  const parts = abs.split('/')
  for (let i = parts.length; i > 0; i--) {
    let prefix = parts.slice(0, i).join('/')
    if (prefix === '') prefix = '/'
    else if (/^[A-Za-z]:$/.test(prefix)) prefix += '/'
    try {
      const real = realpathSync.native(prefix).replaceAll('\\', '/').replace(/\/$/, '')
      return [real, ...parts.slice(i)].join('/')
    } catch {
      /* not there (yet): try its parent */
    }
  }
  return abs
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
      out = execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).trim()
    } catch {
      out = ''
    }
    gitCache.set(key, out)
  }
  return gitCache.get(key)
}

/** Where this branch left main (the merge base with main, else origin/main): '' when there is neither. */
export function branchBase() {
  for (const ref of ['main', 'origin/main']) {
    const base = git('merge-base', 'HEAD', ref)
    if (base) return base
  }
  return ''
}

/** Repo root (falls back to the working directory). */
export const repoRoot = () => git('rev-parse', '--show-toplevel') || '.'

// Decisions that are always logged; everything else only with MERIDIAN_HOOK_LOG=1 (for debugging a hook).
const ALWAYS = new Set(['deny', 'block', 'error', 'allow-after-retries', 'verdict'])

/**
 * Appends a gate decision, with a timestamp, to .copilot-eval/logs/hook-decisions.jsonl (local, git-ignored): every
 * deny, block, error and verdict, so a refused or forced action can be traced afterwards.
 */
export function record(hook, decision, detail) {
  if (!ALWAYS.has(decision) && process.env.MERIDIAN_HOOK_LOG !== '1') return
  try {
    const dir = join(repoRoot(), '.copilot-eval', 'logs')
    mkdirSync(dir, { recursive: true })
    const entry = { ts: new Date().toISOString(), hook, decision, tool: current.tool || undefined, session: current.sessionId || undefined, detail }
    appendFileSync(join(dir, 'hook-decisions.jsonl'), JSON.stringify(entry) + '\n')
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

/** The one-command check as the agent runs it. */
export const verifyCommand = () => 'powershell -ExecutionPolicy Bypass -File .\\scripts\\verify.ps1'

// What a verify run vouches for: everything git sees except the stage documents, docs, agent and editor settings and
// Markdown. Build and lint configuration (client/package.json, Vite/ESLint/TypeScript config, Directory.*.props,
// .editorconfig, Meridian.slnx) and scripts/ count: changing them after a PASS can change the result.
const NOT_VERIFIED = /^(intent|docs|\.github|\.vscode|\.claude|\.copilot-eval)\/|\.md$/i

/**
 * Uncommitted changes to verified paths, deletions and both sides of a move included. Read with -z and untrimmed:
 * git() trims its output, which cut the leading space off the first porcelain line (" M src/a.cs" was read as
 * "rc/a.cs"), so the first edited file was never counted.
 */
export function uncommittedCode(root = repoRoot()) {
  let out = ''
  try {
    out = execFileSync('git', ['status', '--porcelain=v1', '-z', '-uall'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })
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

/** Verified paths that differ between commit `from` and HEAD (deletions and both sides of a move included). */
export function committedCode(from) {
  if (!from) return []
  const out = git('diff', '--name-only', '--no-renames', from, 'HEAD')
  return out ? out.split('\n').filter((p) => p && !NOT_VERIFIED.test(p)) : []
}

/**
 * A fingerprint of the content verify checks: sha256 over "<mode> <blob> <path>" of every file git would commit right
 * now (tracked or new, not ignored) outside the NOT_VERIFIED paths. It is computed with a copy of the index, so git
 * hashes only the files whose size or time changed, and the real index is never touched. A commit, a touched file or
 * a change outside the verified paths leaves it unchanged; any change of content, a new file or a deleted one changes
 * it. '' when git cannot compute it, which counts as "not verified".
 */
export function fingerprint() {
  const root = repoRoot()
  const dir = join(root, '.copilot-eval', 'verify')
  const tmp = join(dir, `fingerprint-${process.pid}.index`)
  try {
    mkdirSync(dir, { recursive: true })
    // --git-path answers relative to the working directory, where git() runs.
    const index = resolve(git('rev-parse', '--git-path', 'index') || join(root, '.git', 'index'))
    if (existsSync(index)) {
      // The copy keeps the index's own time. git rereads a file whose size and time look unchanged only when its time
      // is not older than the index's ("racily clean"); a copy with a new time would trust such a file and miss an
      // edit of the same size made in the same second.
      const st = statSync(index)
      copyFileSync(index, tmp)
      utimesSync(tmp, st.atime, st.mtime)
    }
    const opts = { cwd: root, env: { ...process.env, GIT_INDEX_FILE: tmp }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
    execFileSync('git', ['add', '-A', '--', '.'], { ...opts, stdio: ['ignore', 'ignore', 'ignore'] })
    const listing = execFileSync('git', ['ls-files', '-s', '-z'], { ...opts, stdio: ['ignore', 'pipe', 'ignore'] })
    const entries = listing.split('\0').filter((l) => l && !NOT_VERIFIED.test(l.slice(l.indexOf('\t') + 1)))
    return createHash('sha256').update(entries.sort().join('\n')).digest('hex')
  } catch {
    return ''
  } finally {
    rmSync(tmp, { force: true })
    rmSync(`${tmp}.lock`, { force: true })
  }
}

/**
 * The machine-written verify result (scripts/verify.ps1 writes .copilot-eval/verify/last.json) compared with the files
 * now. `fresh` is true only when the last run PASSED, checked the client too, and checked exactly the content there is
 * now (its fingerprint), so the verdict never depends on a model reading terminal output or on file times.
 */
export function verifyState() {
  const root = repoRoot()
  let last = null
  try {
    last = JSON.parse(readFileSync(join(root, '.copilot-eval', 'verify', 'last.json'), 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    /* never run */
  }
  const now = fingerprint()
  const fresh = last?.result === 'PASSED' && !last.skipClient && typeof last.fingerprint === 'string' && last.fingerprint !== '' && last.fingerprint === now
  return { changed: uncommittedCode(root), last, fingerprint: now, fresh }
}

// ---- What the engineer typed (prompt-log.mjs writes it on userPromptSubmitted) ----
const DAY = 24 * 60 * 60 * 1000
const promptLog = () => join(repoRoot(), '.copilot-eval', 'logs', 'prompts.jsonl')

/** Every logged prompt: { ts, sessionId, head, prompt }, oldest first. */
export function readPrompts() {
  try {
    return readFileSync(promptLog(), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line)
        } catch {
          return null
        }
      })
      .filter((p) => p && typeof p.prompt === 'string')
  } catch {
    return []
  }
}

/** Adds a prompt, with the session and the HEAD it was typed at, and drops entries older than seven days. */
export function logPrompt(sessionId, prompt) {
  const file = promptLog()
  mkdirSync(join(file, '..'), { recursive: true })
  const kept = readPrompts().filter((p) => Date.now() - Date.parse(p.ts) < 7 * DAY)
  kept.push({ ts: new Date().toISOString(), sessionId, head: git('rev-parse', 'HEAD'), prompt })
  writeFileSync(file, kept.map((p) => JSON.stringify(p)).join('\n') + '\n')
}

/** What the engineer typed: this chat's prompts when the log has any for `sessionId`, else those of the last 24 hours. */
export function engineerPrompts(sessionId) {
  const all = readPrompts()
  const mine = sessionId ? all.filter((p) => p.sessionId === sessionId) : []
  if (mine.length > 0) return mine.map((p) => p.prompt)
  return all.filter((p) => Date.now() - Date.parse(p.ts) < DAY).map((p) => p.prompt)
}

/** HEAD when this chat began (its first logged prompt), else when the last prompt was typed; '' when unknown. */
export function sessionStartHead(sessionId) {
  const all = readPrompts()
  const first = sessionId ? all.find((p) => p.sessionId === sessionId) : undefined
  return first?.head ?? all.at(-1)?.head ?? ''
}

// ---- What a terminal command does to files, as far as its text shows ----
// Best effort by design: a script can still change files unseen (tool-gate runs a script only as committed, and the
// engineer's PR review is the backstop). The aim is that every ordinary way of
// writing a file from PowerShell or cmd is seen.
const DISCARD = /[\d*]?>>?\s*(?:\/dev\/null|\$null|nul|&\d)(?![\w./\\:])/gi
const QUOTED = /'[^']*'|"(?:[^"`]|`.)*"/g
// Commands that run a string as code: their quoted text is the command, so it is read too.
const OPAQUE = /\bcmd(?:\.exe)?\s+\/[cks]\b|\b(?:powershell|pwsh)(?:\.exe)?\b[^|;&\n]*\s-c(?:ommand)?\b|\b(?:bash|sh|zsh)\s+-c\b|\bStart-Process\b|\bStart-Job\b|\bInvoke-Command\b/i
const SEGMENT = String.raw`(?:^|[;|&({\n])\s*`
const CONTENT_WRITE = new RegExp(
  [
    String.raw`\b(?:Set-Content|Add-Content|Out-File|Clear-Content|Copy-Item|Tee-Object|Export-\w+|Expand-Archive|xcopy|robocopy|tee)\b`,
    String.raw`\bNew-Item\b[^|;&\n]*\s-Value\b`,
    String.raw`-replace\b`,
    String.raw`\b(?:WriteAll\w*|AppendAll\w*)\b|::(?:Create|Copy|Move|Replace|Write\w*|Open\w*)\s*\(`,
    String.raw`\s-OutFile\b|\bcurl(?:\.exe)?\b[^|;&\n]*\s(?:-o|--output)\b|\bwget\b`,
    String.raw`\bsed\b[^|;&\n]*\s-(?:i|-in-place)\b|\bperl\b[^|;&\n]*\s-\w*i|\bawk\b[^|;&\n]*-i\s*inplace`,
    String.raw`\b(?:node|python3?|py|ruby|php)(?:\.exe)?\s+(?:-\S+\s+)*-(?:e|p|c)\b|--eval\b`,
    `${SEGMENT}(?:sc|ac|clc|cpi|cp|copy)\\s`,
  ].join('|'),
  'i',
)
const STRUCTURE_WRITE = new RegExp(
  [
    String.raw`\b(?:Remove-Item|Move-Item|Rename-Item|New-Item|mkdir|rmdir|erase)\b`,
    `${SEGMENT}(?:rm|ri|del|rd|mv|mi|move|ren|rni|ni|md)\\s`,
    String.raw`\bgit\s+(?:-\S+\s+(?:[^-\s]\S*\s+)?)*(?:rm|mv)\b`,
  ].join('|'),
  'i',
)

/** Path-like words in a command, repo-relative where possible ("scripts\\verify.ps1" → "scripts/verify.ps1"). */
export function commandPaths(command) {
  const out = new Set()
  for (const raw of String(command).split(/[\s'"`,;|&()<>{}=]+/)) {
    const t = raw.replace(/^@/, '').replace(/^-\w+:/, '')
    if (!t || t.startsWith('-') || t.startsWith('$') || (/^[a-z][\w+.-]*:\/\//i.test(t) && !/^file:/i.test(t))) continue
    if (!/[\\/*?]|\.\w+$|^\.[\w-]*$|^\.\.$|^(src|tests|scripts|evals|intent|client|docs)$/i.test(t)) continue
    out.add(relativePath(t))
  }
  return [...out]
}

/**
 * { content, structural, any, named, paths } for a terminal command: whether it writes file content (Set-Content,
 * Out-File, redirection, Copy-Item, -replace, node -e …) or changes the file tree (Remove-Item, Move-Item, New-Item,
 * git rm …), the paths it names, and those with everything they reach (folders, wildcards: see reach()).
 */
export function terminalWrites(command) {
  const c = String(command)
  const skeleton = (OPAQUE.test(c) ? c : c.replace(QUOTED, ' ')).replace(DISCARD, ' ')
  const content = CONTENT_WRITE.test(skeleton) || />/.test(skeleton)
  const structural = STRUCTURE_WRITE.test(skeleton)
  const any = content || structural
  const named = commandPaths(c)
  return { content, structural, any, named, paths: any ? withReach(named) : named }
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

/**
 * Counts, per key, how often a stop hook has blocked (the loop guards), in .copilot-eval/logs/<name>.json. Keys are
 * kept for a day, so a verifier and a reviewer running at the same time each keep their own count.
 */
export function bumpCounter(name, key) {
  const file = join(repoRoot(), '.copilot-eval', 'logs', `${name}.json`)
  let state = {}
  try {
    state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  } catch {
    state = {}
  }
  if (state === null || typeof state !== 'object' || Array.isArray(state)) state = {}
  const now = Date.now()
  const kept = Object.fromEntries(Object.entries(state).filter(([, v]) => v && now - Number(v.ts) < DAY))
  const count = (kept[key]?.count ?? 0) + 1
  kept[key] = { count, ts: now }
  try {
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, JSON.stringify(kept))
  } catch {
    /* logging must never fail the agent */
  }
  return count
}

/** Short stable hash for loop-guard keys. */
export const hashOf = (s) => createHash('sha256').update(String(s)).digest('hex').slice(0, 16)
