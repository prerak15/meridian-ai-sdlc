// Subagents: valid definitions, the right tool permissions for their role, references that resolve, and real usage.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FAIL, PASS, SKIP, WARN, check, parseFrontmatter } from './util.mjs'

const KNOWN_TOOLS = new Set(['Read', 'Grep', 'Glob', 'Bash', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Task', 'Agent', 'TodoWrite'])
const WRITE_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']

/** What the playbook expects of each subagent. */
const ROLES = {
  researcher: { stage: '3 Build', readOnly: true, noBash: true },
  'code-simplifier': { stage: '3 Build', needs: ['Edit', 'Bash'] },
  verifier: { stage: '4 Test', readOnly: true, needs: ['Bash'] },
  reviewer: { stage: '5 Deploy', readOnly: true, needs: ['Read'] },
}

export function evaluateAgents(root, usage = {}) {
  const dir = join(root, '.claude/agents')
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')) : []
  const agents = []
  for (const file of files) {
    const text = readFileSync(join(dir, file), 'utf8')
    const fm = parseFrontmatter(text) ?? {}
    const id = file.replace(/\.md$/, '')
    const tools = (fm.tools ?? '').split(',').map((t) => t.trim()).filter(Boolean)
    const body = text.replace(/^---[\s\S]*?---/, '')
    const role = ROLES[id] ?? {}
    const checks = []

    checks.push(check(`${id}:frontmatter`, 'Frontmatter has name, description and tools', fm.name && fm.description && tools.length ? PASS : FAIL, fm.name ? '' : 'missing or unparseable frontmatter'))
    checks.push(check(`${id}:name`, 'name matches the file name', fm.name === id ? PASS : FAIL, `name: ${fm.name ?? '—'}`))
    checks.push(check(`${id}:description`, 'description says when to use it', (fm.description ?? '').length >= 40 && /\buse\b/i.test(fm.description ?? '') ? PASS : WARN, `${(fm.description ?? '').length} chars`))
    const unknown = tools.filter((t) => !KNOWN_TOOLS.has(t) && !t.startsWith('mcp__'))
    checks.push(check(`${id}:tools-known`, 'Only known tools are granted', unknown.length ? FAIL : PASS, unknown.length ? `unknown: ${unknown.join(', ')}` : tools.join(', ')))
    if (role.readOnly) {
      const writes = tools.filter((t) => WRITE_TOOLS.includes(t))
      checks.push(check(`${id}:read-only`, 'Cannot edit files (read-only role)', writes.length ? FAIL : PASS, writes.length ? `has ${writes.join(', ')}` : 'no edit tools'))
    }
    if (role.noBash) checks.push(check(`${id}:no-bash`, 'Cannot run commands', tools.includes('Bash') ? FAIL : PASS))
    for (const n of role.needs ?? []) checks.push(check(`${id}:needs-${n}`, `Has ${n} (needed for its job)`, tools.includes(n) ? PASS : FAIL))

    // Every repo path the instructions mention must exist.
    const refs = [...new Set([...body.matchAll(/`([\w./-]+\.(?:md|ps1|sh|mjs|json))`/g)].map((m) => m[1].replace(/^\.\//, '')))].filter((r) => !r.includes('<') && !/^(intent|spec|plan)\.md$/.test(r) && !r.startsWith('.copilot-eval/')) // per-change artifacts live in intent/<ID>-<slug>/; .copilot-eval/ is written at run time
    const missing = refs.filter((r) => !existsSync(join(root, r)) && !existsSync(join(root, r.replace(/^.*\//, ''))))
    checks.push(check(`${id}:refs`, 'Referenced files exist', missing.length ? FAIL : PASS, missing.length ? `missing: ${missing.join(', ')}` : refs.join(', ') || 'none'))
    if (/verify\.(ps1|sh)/.test(body)) {
      const both = /verify\.ps1/.test(body) && /verify\.sh/.test(body)
      checks.push(check(`${id}:cross-platform`, 'Gives the verify command for Windows and macOS/Linux', both ? PASS : WARN))
    }
    const used = usage[id] ?? 0
    checks.push(check(`${id}:used`, 'Used in recorded sessions', used > 0 ? PASS : SKIP, used > 0 ? `${used} run(s)` : 'no recorded runs yet (Claude Code transcripts / Copilot logs)'))
    agents.push({ id, stage: role.stage ?? '—', description: fm.description ?? '', tools, used, checks })
  }
  for (const id of Object.keys(ROLES))
    if (!agents.some((a) => a.id === id))
      agents.push({ id, stage: ROLES[id].stage, description: '', tools: [], used: 0, checks: [check(`${id}:exists`, 'Definition exists', FAIL, `.claude/agents/${id}.md not found`)] })
  return agents
}
