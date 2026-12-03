// Parses Copilot hook logs (.copilot-eval/logs/session-*.jsonl) into a normalised timeline.
// Copilot's payload field names are only partly documented, so every accessor tries the known variants
// (camelCase Copilot fields, snake_case Claude-compatible fields) and falls back to scanning the payload.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export function listSessionLogs(logDir) {
  if (!existsSync(logDir)) return []
  return readdirSync(logDir)
    .filter((f) => /^session-.+\.jsonl$/.test(f))
    .map((f) => join(logDir, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
}

export function readJsonl(file) {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => {
      try {
        return JSON.parse(l)
      } catch {
        return null
      }
    })
    .filter(Boolean)
}

const first = (...values) => values.find((v) => v !== undefined && v !== null && v !== '')

function parseArgs(value) {
  if (typeof value !== 'string') return value ?? {}
  try {
    return JSON.parse(value)
  } catch {
    return { command: value }
  }
}

const toPath = (p) => (typeof p === 'string' ? p.replaceAll('\\', '/').replace(/^file:\/\//, '') : '')

export function classifyTool(name, args) {
  const n = String(name)
  if (/playwright|browser/i.test(n)) return 'browser'
  if (/skill/i.test(n)) return 'skill'
  if (/^(task|agent|runSubagent|subagent)$|subagent|runsubagent/i.test(n)) return 'subagent'
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(n) || /edit|write|create|replace|insert|patch|apply/i.test(n)) return 'edit'
  if (/^Bash$/.test(n) || /bash|shell|terminal|execute|run_?in|powershell|command/i.test(n)) return 'command'
  if (/^(Read|Grep|Glob|LS)$/.test(n) || /read|view|open|grep|search|glob|list|find|fetch/i.test(n)) return 'read'
  if (args?.command) return 'command'
  return 'other'
}

function extractPaths(args) {
  const paths = [args.filePath, args.file_path, args.path, args.uri, args.target_file, args.notebook_path, args.file]
  for (const key of ['filePaths', 'paths', 'files']) if (Array.isArray(args[key])) paths.push(...args[key])
  return paths.map(toPath).filter(Boolean)
}

export function normalizeSession(entries, workspaceRoot = '') {
  const root = toPath(workspaceRoot).replace(/\/$/, '')
  const rel = (p) => (root && p.toLowerCase().startsWith(root.toLowerCase() + '/') ? p.slice(root.length + 1) : p.replace(/^\.\//, ''))

  const session = { sessionId: null, model: null, start: null, end: null, prompts: [], tools: [], subagents: [], stops: 0, compactions: 0 }

  for (const { ts, event, payload = {} } of entries) {
    const name = String(event).replace(/^./, (c) => c.toLowerCase())
    session.start ??= ts
    session.end = ts
    session.sessionId ??= first(payload.sessionId, payload.session_id) ?? null
    session.model ??= first(payload.model, payload.modelId, payload.model_id, payload.request?.model) ?? null

    if (name === 'userPromptSubmitted' || name === 'userPromptSubmit') {
      session.prompts.push({ ts, text: String(first(payload.prompt, payload.userPrompt, payload.message, payload.text) ?? '') })
    } else if (name === 'preToolUse' || name === 'postToolUse') {
      const toolName = String(first(payload.toolName, payload.tool_name, payload.tool?.name, payload.name) ?? 'unknown')
      const args = parseArgs(first(payload.toolArgs, payload.tool_input, payload.toolInput, payload.arguments, payload.input))
      const kind = classifyTool(toolName, args)
      session.tools.push({
        ts,
        phase: name === 'preToolUse' ? 'pre' : 'post',
        name: toolName,
        kind,
        paths: extractPaths(args).map(rel),
        command: String(first(args.command, args.cmd, args.script) ?? ''),
        subagent: kind === 'subagent' ? String(first(args.agentName, args.agent_name, args.subagent_type, args.agent, args.name) ?? '') : '',
        skill: kind === 'skill' ? String(first(args.name, args.skill, args.skillName) ?? '') : '',
        args,
      })
    } else if (name === 'subagentStart' || name === 'subagentStop') {
      session.subagents.push({
        ts,
        phase: name === 'subagentStart' ? 'start' : 'stop',
        name: String(first(payload.agentName, payload.agent_name, payload.agent_type, payload.subagentName, payload.subagent_type, payload.agent, payload.name) ?? 'unknown'),
      })
    } else if (name === 'agentStop' || name === 'stop') {
      session.stops++
    } else if (name === 'preCompact') {
      session.compactions++
    }
  }

  // Use pre-tool events as the canonical record of what the agent attempted (post events confirm execution).
  session.attempts = session.tools.filter((t) => t.phase === 'pre')
  if (session.attempts.length === 0) session.attempts = session.tools
  return session
}

/** Skill usage: explicit skill tool, reading SKILL.md, or invoking it as a /slash command in a prompt. */
export function skillsUsed(session) {
  const used = new Map()
  const add = (name, evidence) => {
    if (name && !used.has(name)) used.set(name, evidence)
  }
  for (const t of session.attempts) {
    if (t.kind === 'skill') add(t.skill, `skill tool at ${t.ts}`)
    for (const p of t.paths) {
      const m = /(?:^|\/)\.(?:github|claude)\/skills\/([^/]+)\/SKILL\.md$/i.exec(p)
      if (m) add(m[1], `read ${p} at ${t.ts}`)
    }
  }
  for (const p of session.prompts) {
    for (const m of p.text.matchAll(/(?:^|\s)\/([a-z0-9-]+)/g)) add(m[1], `slash command in prompt at ${p.ts}`)
  }
  return used
}

/** Subagent usage from subagent events or delegation tool calls. */
export function subagentsUsed(session) {
  const used = new Map()
  for (const s of session.subagents) if (s.phase === 'start' || !used.has(s.name)) used.set(s.name.toLowerCase(), `subagent ${s.phase} at ${s.ts}`)
  for (const t of session.attempts) if (t.kind === 'subagent' && t.subagent) used.set(t.subagent.toLowerCase(), `delegated via ${t.name} at ${t.ts}`)
  return used
}

export const isCodePath = (p) => /^(src|client\/src|tests)\//.test(p)
export const isVerifyCommand = (c) => /verify\.(ps1|sh)|dotnet\s+test|npm\s+(--prefix\s+client\s+)?(run\s+)?test/.test(c)
