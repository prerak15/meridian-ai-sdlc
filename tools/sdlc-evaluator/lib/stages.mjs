// Stage evaluator: for each playbook stage (1 Plan … 5 Deploy), is every play in place and working on this machine?
// Static checks read the repo; behavioural checks reuse the hook tests, subagent checks and the timed test run.
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { FAIL, PASS, SKIP, WARN, check, git, isExecutable, isWin, parseFrontmatter, parseJsonc, read, rollup } from './util.mjs'

const headings = (text) => [...(text ?? '').matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) => m[1].trim())
const hasAll = (text, list) => list.filter((h) => !headings(text).some((x) => x.toLowerCase().startsWith(h.toLowerCase())))

function skillCheck(root, name, { policy = false } = {}) {
  const text = read(root, `.github/skills/${name}/SKILL.md`)
  if (!text) return check(`skill:${name}`, `Skill ${name}`, FAIL, 'SKILL.md not found')
  const fm = parseFrontmatter(text)
  const problems = []
  if (!fm?.name) problems.push('no name')
  else if (fm.name !== name) problems.push(`name "${fm.name}" ≠ folder`)
  if (!fm?.description || fm.description.length < 40) problems.push('description too short to trigger reliably')
  if (policy && !/Owner:/i.test(text)) problems.push('no named owner')
  if (policy && !/Version\s+\d/i.test(text)) problems.push('no version')
  return check(`skill:${name}`, `Skill ${name}`, problems.length ? (fm?.name ? WARN : FAIL) : PASS, problems.join('; ') || 'frontmatter, owner and version present')
}

function templateCheck(root, name, required) {
  const text = read(root, `intent/_templates/${name}`)
  if (!text) return check(`template:${name}`, `Template ${name}`, FAIL, 'missing')
  const missing = hasAll(text, required)
  return check(`template:${name}`, `Template ${name} has the required sections`, missing.length ? FAIL : PASS, missing.length ? `missing: ${missing.join(', ')}` : required.join(' · '))
}

const fromCases = (hooks, hook) => {
  const cases = hooks.cases.filter((c) => c.hook === hook)
  if (!cases.length) return check(`hook:${hook}`, `Hook ${hook} behaves correctly`, FAIL, 'no test cases ran')
  const failed = cases.filter((c) => c.status !== PASS)
  return check(`hook:${hook}`, `Hook ${hook} behaves correctly`, failed.length ? FAIL : PASS, failed.length ? `failed: ${failed.map((c) => c.name).join('; ')}` : `${cases.length}/${cases.length} scenarios`)
}

const fromAgent = (agents, id) => {
  const list = agents.filter((x) => x.id === id)
  const r = rollup(list.length ? list.flatMap((a) => a.checks) : [check('x', 'x', FAIL)])
  return check(`agent:${id}`, `Subagent ${id} is well-formed`, r.status, list.length ? `${r.pass}/${r.total} checks (${list.map((a) => a.host).join(' + ')})` : 'not found')
}

const fromStep = (timing, id, title) => {
  const s = timing?.results.find((r) => r.id === id)
  if (!s) return check(`run:${id}`, title, SKIP, 'test run not executed (--skip-tests)')
  return check(`run:${id}`, title, s.status === PASS ? PASS : s.status === SKIP ? SKIP : FAIL, s.status === PASS ? `passed in ${(s.ms / 1000).toFixed(1)} s` : s.tail.split('\n').slice(-3).join(' '))
}

/** Change folders under intent/ and how far each has come through the stages. */
function changes(root) {
  const dir = join(root, 'intent')
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^[A-Za-z]+-\d+/.test(d.name))
    .map((d) => {
      const f = (n) => read(root, `intent/${d.name}/${n}`)
      const status = (t) => /Status:\s*([\w-]+)/i.exec(t ?? '')?.[1] ?? null
      const plan = f('plan.md')
      return { id: d.name, intent: status(f('intent.md')), spec: status(f('spec.md')), plan: status(plan), approvedBy: /Approved by:\s*([^<\n·][^\n·]*)/i.exec(plan ?? '')?.[1]?.trim() ?? null }
    })
}

export function evaluateStages(root, { hooks, agents, timing }) {
  const agentsMd = read(root, 'AGENTS.md')
  const claudeMd = read(root, 'CLAUDE.md')
  let vscode = null
  try {
    vscode = parseJsonc(read(root, '.vscode/settings.json') ?? '{}')
  } catch {
    /* reported below */
  }
  const mcp = (() => {
    try {
      return JSON.parse(read(root, '.mcp.json') ?? '{}').mcpServers ?? {}
    } catch {
      return {}
    }
  })()
  const evalDir = join(root, 'evals/tasks')
  const evalTasks = existsSync(evalDir) ? readdirSync(evalDir).filter((f) => f.endsWith('.json')) : []
  const badEvals = evalTasks.filter((f) => {
    try {
      const t = JSON.parse(read(root, `evals/tasks/${f}`))
      return !(t.id && t.prompt && Array.isArray(t.checks) && t.checks.length && t.checks.every((c) => c.name && c.run))
    } catch {
      return true
    }
  })
  const verifyScript = isWin ? 'scripts/verify.ps1' : 'scripts/verify.sh'
  const pushUrls = git(root, 'remote', '-v').split('\n').filter((l) => / \(push\)$/.test(l))
  const openPush = pushUrls.filter((l) => !/PUSH-DISABLED/.test(l))
  const review = read(root, 'REVIEW.md')
  const changeList = changes(root)

  const stages = [
    {
      id: 1,
      name: 'Plan',
      play: 'Capture as intent.md',
      checks: [
        skillCheck(root, 'write-intent'),
        templateCheck(root, 'intent.md', ['Problem', 'Proposed outcome', 'Affected users', 'Constraints', 'Success measures', 'Out of scope', 'Open questions']),
        check('intent-home', 'Intent home documented (intent/README.md)', read(root, 'intent/README.md') ? PASS : FAIL),
        check('intent-status', 'Every change folder has an intent.md with a Status', changeList.length === 0 ? SKIP : changeList.every((c) => c.intent) ? PASS : WARN, changeList.map((c) => `${c.id}: ${c.intent ?? 'no intent.md'}`).join(' · ') || 'no changes yet'),
      ],
    },
    {
      id: 2,
      name: 'Design',
      play: 'Requirements and design (spec.md) with policy skills',
      checks: [
        skillCheck(root, 'write-spec'),
        templateCheck(root, 'spec.md', ['Requirements', 'Design', 'Answers to intent open questions', 'Areas of concern', 'Out of scope']),
        ...['brand-guidelines', 'secure-api-endpoint', 'insurance-compliance', 'vue-ui-standards', 'insurance-domain-rules', 'ef-core-schema-change'].map((s) => skillCheck(root, s, { policy: true })),
      ],
    },
    {
      id: 3,
      name: 'Build',
      play: 'Plan mode · AGENTS.md (the playbook\'s CLAUDE.md) · skills · hooks · subagents · auto mode',
      checks: [
        skillCheck(root, 'write-plan'),
        templateCheck(root, 'plan.md', ['Files that change', 'Order of work', 'Tests that prove it', 'Risks', 'Alternatives considered', 'Proof of done']),
        check('plan-approval', 'plan.md template has an "Approved by" gate', /Approved by/.test(read(root, 'intent/_templates/plan.md') ?? '') ? PASS : FAIL),
        (() => {
          const missing = hasAll(agentsMd, ['Commands', 'Conventions', 'Architecture', 'Things Claude gets wrong', 'Verifying your work'])
          const lines = (agentsMd ?? '').split('\n').length
          return check('claude-md', 'AGENTS.md (CLAUDE.md) has the five sections and stays under a page', !agentsMd ? FAIL : missing.length ? FAIL : lines > 70 ? WARN : PASS, !agentsMd ? 'missing' : missing.length ? `missing: ${missing.join(', ')}` : `${lines} lines`)
        })(),
        // Claude Code wiring is optional (a local branch may add it); where it exists it must read the same AGENTS.md.
        claudeMd || existsSync(join(root, '.claude'))
          ? check('claude-import', 'CLAUDE.md imports AGENTS.md (one source for Claude Code and Copilot)', /@AGENTS\.md/.test(claudeMd ?? '') ? PASS : FAIL)
          : check('claude-import', 'CLAUDE.md imports AGENTS.md', SKIP, 'no Claude Code wiring on this branch (Copilot reads AGENTS.md)'),
        (() => {
          // Every script family this checkout ships (.ps1 always; .sh where a branch adds it) must be in AGENTS.md.
          const families = ['ps1', 'sh'].filter((ext) => existsSync(join(root, `scripts/verify.${ext}`)))
          const missing = families.filter((ext) => !new RegExp(`\\.${ext}\\b`).test(agentsMd ?? ''))
          return check('agents-md-commands', 'AGENTS.md gives the commands for the scripts in this checkout', families.length && !missing.length ? PASS : WARN, missing.length ? `no .${missing.join(', .')} commands` : families.map((e) => `.${e}`).join(' + '))
        })(),
        check('copilot-config', 'Copilot hooks are on (chat.useHooks) and registered in .github/hooks', vscode && vscode['chat.useHooks'] && hooks.registered.some((h) => h.host === 'Copilot' && h.name === 'pre-tool') ? PASS : vscode ? FAIL : WARN, vscode ? '' : '.vscode/settings.json missing or unparseable'),
        check('auto-mode', 'Auto mode: safe inner-loop commands auto-approved, publishing not', vscode?.['chat.tools.terminal.autoApprove']?.['dotnet test'] && vscode['chat.tools.terminal.autoApprove']['/^git push\\b/'] === false ? PASS : WARN),
        fromCases(hooks, 'protect-paths'),
        fromCases(hooks, 'no-credentials'),
        fromCases(hooks, 'format-and-lint'),
        fromCases(hooks, 'plan-sync'),
        fromAgent(agents, 'researcher'),
        fromAgent(agents, 'code-simplifier'),
        fromStep(timing, 'build', 'Solution builds with warnings as errors'),
      ],
    },
    {
      id: 4,
      name: 'Test',
      play: 'Feedback loop · continuous evals · browser checks',
      checks: [
        check('verify-script', `One-command feedback loop exists for this OS (${verifyScript})`, isExecutable(join(root, verifyScript)) ? PASS : FAIL, existsSync(join(root, verifyScript)) ? (isWin ? '' : 'executable bit checked') : `${verifyScript} is not in this checkout (scripts: ${['ps1', 'sh'].filter((e) => existsSync(join(root, `scripts/verify.${e}`))).map((e) => `verify.${e}`).join(', ') || 'none'})`),
        fromStep(timing, 'dotnet-test', '.NET tests pass (unit, integration, architecture)'),
        fromStep(timing, 'ef-pending', 'EF model has no pending changes'),
        fromStep(timing, 'client-typecheck', 'Client typecheck passes'),
        fromStep(timing, 'client-lint', 'Client lint passes with zero warnings'),
        fromStep(timing, 'client-test', 'Client tests pass'),
        fromCases(hooks, 'protect-tests'),
        fromAgent(agents, 'verifier'),
        check('evals', 'Eval tasks are well-formed (id, prompt, checks)', evalTasks.length === 0 ? WARN : badEvals.length ? FAIL : evalTasks.length < 20 ? WARN : PASS, evalTasks.length === 0 ? 'no eval tasks' : badEvals.length ? `invalid: ${badEvals.join(', ')}` : `${evalTasks.length} task(s); the playbook suggests 20–50`),
        check('browser-mcp', 'Browser (Playwright MCP) configured for UI checks', mcp.playwright ? PASS : WARN, mcp.playwright ? mcp.playwright.args?.join(' ') : 'no playwright server in .mcp.json'),
      ],
    },
    {
      id: 5,
      name: 'Deploy (local)',
      play: 'AI review loop · approval gates',
      checks: [
        check('review-md', 'REVIEW.md defines the review passes', review && /Bugs/i.test(review) && /Security/i.test(review) && /Compliance/i.test(review) ? PASS : review ? WARN : FAIL),
        fromAgent(agents, 'reviewer'),
        fromCases(hooks, 'push-gate'),
        check('no-ci', 'No CI/CD workflows (local-only deploy)', existsSync(join(root, '.github/workflows')) && readdirSync(join(root, '.github/workflows')).length ? WARN : PASS),
        check('push-disabled', 'Git remotes are fetch-only on this machine', pushUrls.length === 0 ? PASS : openPush.length ? WARN : PASS, pushUrls.length === 0 ? 'no remotes' : openPush.length ? `${openPush.length} remote(s) can push — run setup with -DisablePush / --disable-push on the work machine` : 'all remotes PUSH-DISABLED'),
        check('evaluator-hooks', 'Copilot session logger is registered and works', hooks.cases.filter((c) => c.hook.startsWith('hook-logger')).every((c) => c.status === PASS) && hooks.registered.some((h) => h.name === 'hook-logger') ? PASS : FAIL),
      ],
    },
  ]
  for (const s of stages) Object.assign(s, rollup(s.checks))
  return { stages, changes: changeList }
}
