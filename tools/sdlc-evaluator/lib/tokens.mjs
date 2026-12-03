// Token usage, cost and time per AI session.
// - Claude Code: exact usage from its transcripts (~/.claude/projects/<project>/<session>.jsonl, subagents in
//   <session>/subagents/*.jsonl). Each API response appears in several entries; usage is counted once per message id.
// - GitHub Copilot: its hooks expose no token counts. The report shows events, prompts and duration from
//   .copilot-eval/logs and an estimate of prompt tokens (characters / 4), clearly labelled as an estimate.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const PER_M = 1_000_000

export function loadPricing(root) {
  return JSON.parse(readFileSync(join(root, 'tools/sdlc-evaluator/pricing.json'), 'utf8'))
}

/** Resolves a model id (possibly date-suffixed or provider-prefixed) to its price row. */
export function priceFor(pricing, model) {
  const id = String(model ?? '').replace(/^(anthropic\.|us\.anthropic\.)/, '').replace(/-\d{8}$/, '').replace(/\[.*\]$/, '')
  const row = pricing.models[id]
  if (!row) return null
  return { input: row.input, output: row.output, cacheRead: row.cacheRead ?? row.input * 0.1, cacheWrite5m: row.cacheWrite5m ?? row.input * 1.25, cacheWrite1h: row.cacheWrite1h ?? row.input * 2 }
}

export function costOf(price, u) {
  if (!price) return null
  return (u.input * price.input + u.output * price.output + u.cacheRead * price.cacheRead + u.cacheWrite5m * price.cacheWrite5m + u.cacheWrite1h * price.cacheWrite1h) / PER_M
}

export const emptyUsage = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, calls: 0, cost: 0, unpriced: 0 })

export function addUsage(a, b) {
  for (const k of ['input', 'output', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h', 'calls', 'cost', 'unpriced']) a[k] += b[k] ?? 0
  return a
}

/** Normalises an API usage object. */
export function usageFrom(raw) {
  const cc = raw.cache_creation ?? {}
  const total = raw.cache_creation_input_tokens ?? 0
  const w1h = cc.ephemeral_1h_input_tokens ?? 0
  const w5m = cc.ephemeral_5m_input_tokens ?? Math.max(0, total - w1h)
  return { input: raw.input_tokens ?? 0, output: raw.output_tokens ?? 0, cacheRead: raw.cache_read_input_tokens ?? 0, cacheWrite5m: w5m, cacheWrite1h: w1h, calls: 1 }
}

export const projectSlug = (root) => root.replace(/[^a-zA-Z0-9]/g, '-')

export function transcriptDir(root, override) {
  if (override) return override
  const base = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')
  return join(base, 'projects', projectSlug(root))
}

const readJsonl = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l)]
      } catch {
        return []
      }
    })

const isTestCommand = (c) => /verify\.(sh|ps1)|dotnet\s+test|npm\s+(--prefix\s+\S+\s+)?(run\s+)?test|vitest|node\s+--test/.test(c)

/** Parses one transcript file into per-message usage plus session facts. */
export function parseTranscript(entries, pricing) {
  const byMessage = new Map()
  const tools = {}
  const subagentCalls = {}
  let prompts = 0
  let testRuns = 0
  let first = null
  let last = null
  let title = null
  for (const e of entries) {
    if (e.timestamp) {
      const t = Date.parse(e.timestamp)
      if (!Number.isNaN(t)) {
        first = first == null ? t : Math.min(first, t)
        last = last == null ? t : Math.max(last, t)
      }
    }
    if (e.type === 'custom-title' && e.customTitle) title = e.customTitle
    if (e.type === 'user' && !e.isSidechain && !e.isMeta) {
      const c = e.message?.content
      const isToolResult = Array.isArray(c) && c.some((b) => b.type === 'tool_result')
      if (!isToolResult && (typeof c === 'string' ? c.trim() : Array.isArray(c) && c.some((b) => b.type === 'text'))) prompts++
    }
    if (e.type !== 'assistant' || !e.message) continue
    const m = e.message
    if (m.usage && m.model && m.model !== '<synthetic>') byMessage.set(m.id ?? e.uuid, { model: m.model, usage: m.usage, ts: e.timestamp })
    for (const b of m.content ?? []) {
      if (b.type !== 'tool_use') continue
      tools[b.name] = (tools[b.name] ?? 0) + 1
      if (/^(Task|Agent)$/.test(b.name) && b.input?.subagent_type) subagentCalls[b.input.subagent_type] = (subagentCalls[b.input.subagent_type] ?? 0) + 1
      if (b.name === 'Bash' && isTestCommand(String(b.input?.command ?? ''))) testRuns++
    }
  }
  const byModel = {}
  const total = emptyUsage()
  for (const { model, usage } of byMessage.values()) {
    const u = usageFrom(usage)
    const price = priceFor(pricing, model)
    u.cost = costOf(price, u) ?? 0
    u.unpriced = price ? 0 : 1
    addUsage((byModel[model] ??= emptyUsage()), u)
    addUsage(total, u)
  }
  return { total, byModel, tools, subagentCalls, prompts, testRuns, first, last, title }
}

export function claudeCodeUsage(root, { dir, days = 30, pricing } = {}) {
  const base = transcriptDir(root, dir)
  const result = { dir: base, found: existsSync(base), sessions: [], byModel: {}, bySubagent: {}, subagentRuns: {}, total: emptyUsage(), unpricedModels: new Set() }
  if (!result.found) return result
  const since = Date.now() - days * 86_400_000
  for (const f of readdirSync(base).filter((n) => n.endsWith('.jsonl'))) {
    const file = join(base, f)
    if (statSync(file).mtimeMs < since) continue
    const id = f.replace(/\.jsonl$/, '')
    const main = parseTranscript(readJsonl(file), pricing)
    let title = main.title
    try {
      title = JSON.parse(readFileSync(join(base, id, 'custom-title.json'), 'utf8')).customTitle ?? title
    } catch {
      /* untitled */
    }
    const session = { id, title, start: main.first, end: main.last, prompts: main.prompts, testRuns: main.testRuns, toolCalls: Object.values(main.tools).reduce((a, b) => a + b, 0), main: main.total, subagents: emptyUsage(), byModel: { ...main.byModel } }
    for (const [type, n] of Object.entries(main.subagentCalls)) result.subagentRuns[type] = (result.subagentRuns[type] ?? 0) + n
    const subDir = join(base, id, 'subagents')
    if (existsSync(subDir)) {
      for (const sf of readdirSync(subDir).filter((n) => n.endsWith('.jsonl'))) {
        const metaFile = join(subDir, sf.replace(/\.jsonl$/, '.meta.json'))
        let type = 'subagent'
        try {
          type = JSON.parse(readFileSync(metaFile, 'utf8')).agentType ?? type
        } catch {
          /* no meta */
        }
        const sub = parseTranscript(readJsonl(join(subDir, sf)), pricing)
        addUsage(session.subagents, sub.total)
        addUsage((result.bySubagent[type] ??= emptyUsage()), sub.total)
        for (const [model, u] of Object.entries(sub.byModel)) addUsage((session.byModel[model] ??= emptyUsage()), u)
      }
    }
    session.total = addUsage(addUsage(emptyUsage(), session.main), session.subagents)
    for (const [model, u] of Object.entries(session.byModel)) {
      addUsage((result.byModel[model] ??= emptyUsage()), u)
      if (u.unpriced) result.unpricedModels.add(model)
    }
    addUsage(result.total, session.total)
    result.sessions.push(session)
  }
  result.sessions.sort((a, b) => (b.start ?? 0) - (a.start ?? 0))
  result.unpricedModels = [...result.unpricedModels]
  return result
}

/** Copilot sessions from the evaluator's hook logs (no token data available from Copilot). */
export function copilotUsage(root) {
  const dir = join(root, '.copilot-eval', 'logs')
  const sessions = []
  if (!existsSync(dir)) return { sessions }
  for (const f of readdirSync(dir).filter((n) => /^session-.+\.jsonl$/.test(n))) {
    const events = readJsonl(join(dir, f))
    if (!events.length) continue
    const ts = events.map((e) => Date.parse(e.ts)).filter((t) => !Number.isNaN(t))
    const prompts = events.filter((e) => e.event === 'userPromptSubmitted')
    const promptChars = prompts.reduce((s, e) => s + String(e.payload?.prompt ?? e.payload?.userPrompt ?? '').length, 0)
    const toolEvents = events.filter((e) => e.event === 'preToolUse')
    const testRuns = toolEvents.filter((e) => isTestCommand(JSON.stringify(e.payload?.toolArgs ?? e.payload?.tool_input ?? ''))).length
    sessions.push({ id: f.replace(/^session-|\.jsonl$/g, ''), start: Math.min(...ts), end: Math.max(...ts), events: events.length, prompts: prompts.length, toolCalls: toolEvents.length, subagents: events.filter((e) => e.event === 'subagentStart').length, testRuns, estPromptTokens: Math.round(promptChars / 4) })
  }
  sessions.sort((a, b) => b.start - a.start)
  return { sessions }
}

/** Subagent runs by name across Claude Code transcripts and Copilot logs (for the subagent section). */
export function subagentUsage(root, claude) {
  const counts = { ...claude.subagentRuns }
  const dir = join(root, '.copilot-eval', 'logs')
  if (existsSync(dir))
    for (const f of readdirSync(dir).filter((n) => /^session-.+\.jsonl$/.test(n)))
      for (const e of readJsonl(join(dir, f)))
        if (e.event === 'subagentStart') {
          const name = e.payload?.agentName ?? e.payload?.agent_type ?? e.payload?.subagentType ?? e.payload?.subagent_type ?? e.payload?.name
          if (name) counts[name] = (counts[name] ?? 0) + 1
        }
  return counts
}
