// Subagents: valid definitions, the right tool permissions for their role, references that resolve, and real usage.
// GitHub Copilot reads them from .github/agents/<name>.agent.md (tool aliases: read, search, edit, execute …).
// Where a branch also wires Claude Code (.claude/agents/<name>.md, Claude tool names), those are checked the same way.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FAIL, PASS, SKIP, WARN, check, parseFrontmatter } from './util.mjs'

const CLAUDE_TOOLS = new Set(['Read', 'Grep', 'Glob', 'Bash', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Task', 'Agent', 'TodoWrite'])
const COPILOT_TOOLS = new Set(['read', 'search', 'edit', 'execute', 'agent', 'web', 'todo', '*'])

/** Where each host reads subagents from, and its tool vocabulary for the role checks. */
const HOSTS = [
  {
    host: 'Copilot',
    dir: '.github/agents',
    ext: /\.agent\.md$/,
    required: true,
    known: (t) => COPILOT_TOOLS.has(t) || /^[\w.-]+\/(\*|[\w.-]+)$/.test(t), // <mcp-server>/* or <set>/<tool>
    write: ['edit', '*'],
    tool: { read: 'read', edit: 'edit', shell: 'execute' },
  },
  {
    host: 'Claude Code',
    dir: '.claude/agents',
    ext: /\.md$/,
    required: false,
    known: (t) => CLAUDE_TOOLS.has(t) || t.startsWith('mcp__'),
    write: ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'],
    tool: { read: 'Read', edit: 'Edit', shell: 'Bash' },
  },
]

/** What the playbook expects of each subagent ("shell" = may run commands). */
const ROLES = {
  researcher: { stage: '3 Build', readOnly: true, noShell: true },
  'code-simplifier': { stage: '3 Build', needs: ['edit', 'shell'] },
  verifier: { stage: '4 Test', readOnly: true, needs: ['shell'] },
  reviewer: { stage: '5 Deploy', readOnly: true, needs: ['read'] },
}

/** `tools: ['read', 'search']` (Copilot) or `tools: Read, Grep` (Claude Code). */
const parseTools = (value) =>
  String(value ?? '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((t) => t.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean)

export function evaluateAgents(root, usage = {}) {
  const agents = []
  for (const h of HOSTS) {
    const dir = join(root, h.dir)
    if (!existsSync(dir) && !h.required) continue
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => h.ext.test(f)) : []
    const found = []
    for (const file of files) {
      const text = readFileSync(join(dir, file), 'utf8')
      const fm = parseFrontmatter(text) ?? {}
      const id = file.replace(h.ext, '')
      const tools = parseTools(fm.tools)
      const body = text.replace(/^---[\s\S]*?---/, '')
      const role = ROLES[id] ?? {}
      const has = (kind) => tools.includes(h.tool[kind]) || tools.includes('*')
      const checks = []

      checks.push(check(`${id}:frontmatter`, 'Frontmatter has name, description and tools', fm.name && fm.description && tools.length ? PASS : FAIL, fm.name ? '' : 'missing or unparseable frontmatter'))
      checks.push(check(`${id}:name`, 'name matches the file name', fm.name === id ? PASS : FAIL, `name: ${fm.name ?? '—'}`))
      checks.push(check(`${id}:description`, 'description says when to use it', (fm.description ?? '').length >= 40 && /\buse\b/i.test(fm.description ?? '') ? PASS : WARN, `${(fm.description ?? '').length} chars`))
      const unknown = tools.filter((t) => !h.known(t))
      checks.push(check(`${id}:tools-known`, `Only known ${h.host} tools are granted`, unknown.length ? FAIL : PASS, unknown.length ? `unknown: ${unknown.join(', ')}` : tools.join(', ')))
      if (role.readOnly) {
        const writes = tools.filter((t) => h.write.includes(t))
        checks.push(check(`${id}:read-only`, 'Cannot edit files (read-only role)', writes.length ? FAIL : PASS, writes.length ? `has ${writes.join(', ')}` : 'no edit tools'))
      }
      if (role.noShell) checks.push(check(`${id}:no-shell`, 'Cannot run commands', has('shell') ? FAIL : PASS))
      for (const n of role.needs ?? []) checks.push(check(`${id}:needs-${n}`, `Has ${h.tool[n]} (needed for its job)`, has(n) ? PASS : FAIL))

      // Every repo path the instructions mention must exist, including the scripts they tell the agent to run.
      const refs = [...new Set([...body.matchAll(/`([\w./-]+\.(?:md|ps1|sh|mjs|json))`/g)].map((m) => m[1].replace(/^\.\//, '')))].filter((r) => !r.includes('<') && !/^(intent|spec|plan)\.md$/.test(r) && !r.startsWith('.copilot-eval/')) // per-change artifacts live in intent/<ID>-<slug>/; .copilot-eval/ is written at run time
      const scripts = [...new Set([...body.matchAll(/scripts[\\/]([\w-]+\.(?:ps1|sh))/g)].map((m) => `scripts/${m[1]}`))]
      const missing = [...refs, ...scripts].filter((r) => !existsSync(join(root, r)) && !existsSync(join(root, r.replace(/^.*\//, ''))))
      checks.push(check(`${id}:refs`, 'Referenced files and scripts exist', missing.length ? FAIL : PASS, missing.length ? `missing: ${missing.join(', ')}` : [...refs, ...scripts].join(', ') || 'none'))
      const used = usage[id] ?? 0
      checks.push(check(`${id}:used`, 'Used in recorded sessions', used > 0 ? PASS : SKIP, used > 0 ? `${used} run(s)` : 'no recorded runs yet (Copilot logs / Claude Code transcripts)'))
      found.push({ id, host: h.host, file: `${h.dir}/${file}`, stage: role.stage ?? '—', description: fm.description ?? '', tools, used, checks })
    }
    for (const id of Object.keys(ROLES))
      if (!found.some((a) => a.id === id)) {
        const file = `${h.dir}/${id}${h.host === 'Copilot' ? '.agent.md' : '.md'}`
        found.push({ id, host: h.host, file, stage: ROLES[id].stage, description: '', tools: [], used: 0, checks: [check(`${id}:exists`, 'Definition exists', FAIL, `${file} not found`)] })
      }
    agents.push(...found)
  }
  return agents
}
