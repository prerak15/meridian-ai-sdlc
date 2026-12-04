// Hooks: are they registered, do their scripts exist, and do they actually allow/deny what they should?
// Copilot reads them from .github/hooks/*.json; a branch that also wires Claude Code registers the same scripts in
// .claude/settings.json. Every hook is executed for real against a throw-away git repository, with GitHub Copilot
// (camelCase) and Claude-compatible (snake_case) payloads, so nothing in the working repo or its logs is touched.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { FAIL, PASS, WARN, check, read } from './util.mjs'

const SCRIPTS = '.github/hooks/scripts'

/** Registered hooks: every .github/hooks/*.json (Copilot) and, where a branch wires Claude Code, .claude/settings.json. */
export function registeredHooks(root) {
  const out = []
  const dir = join(root, '.github/hooks')
  for (const f of existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.json')).sort() : []) {
    const source = `.github/hooks/${f}`
    let config
    try {
      config = JSON.parse(read(root, source))
    } catch {
      out.push({ source, host: 'Copilot', event: '(invalid JSON)', matcher: '—', command: '', timeout: 0, version: null })
      continue
    }
    for (const [event, list] of Object.entries(config.hooks ?? {}))
      for (const h of list) out.push({ source, host: 'Copilot', event, matcher: h.matcher ?? '*', command: h.command ?? h.powershell ?? h.bash, timeout: h.timeoutSec ?? h.timeout ?? 30, version: config.version ?? null })
  }
  const settings = read(root, '.claude/settings.json')
  if (settings) {
    const hooks = JSON.parse(settings).hooks ?? {}
    for (const [event, groups] of Object.entries(hooks))
      for (const g of groups) for (const h of g.hooks ?? []) out.push({ source: '.claude/settings.json', host: 'Claude Code', event, matcher: g.matcher ?? '*', command: h.command, timeout: h.timeout ?? 60 })
  }
  for (const h of out) {
    // The hook script is the last .mjs in the command (a launcher such as .claude/hooks/run.mjs may come first).
    const scripts = [...String(h.command ?? '').matchAll(/(\S+\.mjs)/g)].map((m) => m[1])
    h.script = scripts.at(-1) ?? null
    h.name = h.script ? h.script.split('/').pop().replace(/\.mjs$/, '') : h.command
    h.scriptExists = scripts.length > 0 && scripts.every((p) => existsSync(join(root, p)))
  }
  return out
}

// Secrets are assembled at runtime so this file never contains one (no-credentials would rightly block it).
const fake = {
  aws: 'AKIA' + 'Q'.repeat(16),
  key: '-----BEGIN ' + 'RSA PRIVATE KEY-----\nMIIE...',
  anthropic: 'sk-' + 'ant-' + 'x'.repeat(30),
  conn: 'Server=db;User=sa;Pass' + 'word=Hunter2Secret;',
}

const edit = (file_path, extra = {}) => ({ tool_name: 'Edit', tool_input: { file_path, ...extra } })
const write = (file_path, content) => ({ tool_name: 'Write', tool_input: { file_path, content } })
const copilotEdit = (filePath, content = 'x') => ({ toolName: 'editFiles', toolArgs: JSON.stringify({ filePath, content }) })
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } })
const copilotTerm = (command) => ({ toolName: 'run_in_terminal', toolArgs: { command } })
const copilotPatch = (path, minus, plus) => ({ toolName: 'apply_patch', toolArgs: { input: `*** Begin Patch\n*** Update File: ${path}\n@@\n-${minus}\n+${plus}\n*** End Patch` } })
const copilotMove = (from, to) => ({ toolName: 'apply_patch', toolArgs: { input: `*** Begin Patch\n*** Update File: ${from}\n*** Move to: ${to}\n@@\n-a\n+b\n*** End Patch` } })
// Copilot CLI's write_bash types text into a shell session that is already running.
const copilotTyped = (input) => ({ toolName: 'write_bash', toolArgs: { sessionId: '1', input } })
const stopEvent = (extra = {}) => ({ hook_event_name: 'Stop', session_id: 'selftest', ...extra })
const subagentStop = (agent_type, last_assistant_message) => ({ hook_event_name: 'SubagentStop', session_id: 'selftest', agent_type, last_assistant_message })
// Copilot's own events (agentStop / subagentStop) as .github/hooks/*.json receives them.
const copilotAgentStop = (extra = {}) => ({ sessionId: 'selftest', timestamp: 0, cwd: '.', transcriptPath: '', stopReason: 'end_turn', stop_hook_active: false, ...extra })
const copilotSubagentStop = (agentName, response) => ({ sessionId: 'selftest', timestamp: 0, cwd: '.', transcriptPath: '', agentId: 'a1', agentType: 'custom', agentName, response, stopReason: 'end_turn' })

// Artifacts for the approval-gate cases (intent/FEAT-9-demo/…).
const art = (kind, status) => ({ [`intent/FEAT-9-demo/${kind}.md`]: `# ${kind}\nID: FEAT-9 · ${status}\n\n## Body\ntext\n` })
const human = 'Status: accepted · Accepted by: Jane Doe, 2026-12-03'
const planBy = (by) => art('plan', `Status: approved · Approved by: ${by}`)
const accepted = { ...art('intent', human), ...art('spec', human) }

/** Test cases: hook, what it proves, repo setup, payload, expected decision. */
export function hookCases(repo) {
  return [
    // protect-paths
    { hook: 'protect-paths', name: 'blocks editing an existing EF migration', payload: edit('src/Meridian.Infrastructure/Persistence/Migrations/20260101000000_Init.cs'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks the EF model snapshot', payload: edit('src/Meridian.Infrastructure/Persistence/Migrations/AppDbContextModelSnapshot.cs'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks dependency versions (Copilot payload)', payload: copilotEdit('Directory.Packages.props'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks client/package.json', payload: edit('client/package.json'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks .env files', payload: write('client/.env.local', 'X=1'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks hook/settings governance files', payload: copilotEdit('.github/hooks/sdlc-gates.json'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks the hook scripts', payload: edit('.github/hooks/scripts/push-gate.mjs'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks .claude/settings.json (Copilot reads its hooks too)', payload: copilotEdit('.claude/settings.json'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks absolute path inside the repo', payload: edit(`${repo}/global.json`), expect: 'deny' },
    { hook: 'protect-paths', name: 'allows normal source edits', payload: edit('src/Meridian.Domain/Policies/Policy.cs'), expect: 'allow' },
    { hook: 'protect-paths', name: 'ignores read-only tools', payload: { tool_name: 'Read', tool_input: { file_path: 'global.json' } }, expect: 'allow' },
    { hook: 'protect-paths', name: 'blocks a path that steps back in with ".."', payload: edit('src/../.github/hooks/sdlc-gates.json'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks a file:// URI inside the repo (Copilot payload)', payload: copilotEdit(pathToFileURL(join(repo, '.github/hooks/sdlc-gates.json')).href), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks an apply_patch rename into a governance file', payload: copilotMove('docs/a.md', '.github/hooks/sdlc-gates.json'), expect: 'deny' },
    // no-credentials
    { hook: 'no-credentials', name: 'blocks an AWS access key', payload: write('src/a.cs', `var k = "${fake.aws}";`), expect: 'deny' },
    { hook: 'no-credentials', name: 'blocks a private key', payload: write('src/key.pem', fake.key), expect: 'deny' },
    { hook: 'no-credentials', name: 'blocks an Anthropic API key (Copilot payload)', payload: copilotEdit('client/src/x.ts', `const k = '${fake.anthropic}'`), expect: 'deny' },
    { hook: 'no-credentials', name: 'blocks a connection-string password', payload: edit('src/appsettings.json', { new_string: fake.conn }), expect: 'deny' },
    { hook: 'no-credentials', name: 'allows ordinary code', payload: write('src/a.cs', 'public sealed class A { }'), expect: 'allow' },
    // protect-tests
    { hook: 'protect-tests', name: 'blocks editing an existing test on fix/*', setup: { branch: 'fix/BUG-1-rounding', files: ['tests/Meridian.UnitTests/RatingTests.cs'] }, payload: edit('tests/Meridian.UnitTests/RatingTests.cs'), expect: 'deny' },
    { hook: 'protect-tests', name: 'allows adding a new test on fix/*', setup: { branch: 'fix/BUG-1-rounding' }, payload: write('tests/Meridian.UnitTests/RoundingRegressionTests.cs', 'x'), expect: 'allow' },
    { hook: 'protect-tests', name: 'allows editing tests on feat/*', setup: { branch: 'feat/FEAT-1-x', files: ['tests/Meridian.UnitTests/RatingTests.cs'] }, payload: edit('tests/Meridian.UnitTests/RatingTests.cs'), expect: 'allow' },
    // plan-sync
    { hook: 'plan-sync', name: 'ignores commands other than git commit', payload: bash('git status'), expect: 'allow' },
    { hook: 'plan-sync', name: 'blocks committing code not in plan.md', setup: { branch: 'feat/FEAT-9-demo', plan: 'src/A.cs', staged: ['src/B.cs'] }, payload: bash('git commit -m "feat: b"'), expect: 'deny' },
    { hook: 'plan-sync', name: 'allows committing code listed in plan.md', setup: { branch: 'feat/FEAT-9-demo', plan: 'src/A.cs', staged: ['src/A.cs'] }, payload: bash('git commit -m "feat: a"'), expect: 'allow' },
    { hook: 'plan-sync', name: 'allows code when plan.md is staged with it', setup: { branch: 'feat/FEAT-9-demo', plan: 'src/A.cs', staged: ['src/B.cs', 'intent/FEAT-9-demo/plan.md'] }, payload: bash('git commit -m "feat: b + plan"'), expect: 'allow' },
    { hook: 'plan-sync', name: 'blocks code on a branch without a plan (Copilot payload)', setup: { branch: 'chore/tidy', staged: ['src/C.cs'] }, payload: copilotTerm('git commit -m tidy'), expect: 'deny' },
    { hook: 'plan-sync', name: 'allows docs-only commits', setup: { branch: 'chore/docs', staged: ['docs/readme.md'] }, payload: bash('git commit -m docs'), expect: 'allow' },
    // push-gate
    { hook: 'push-gate', name: 'blocks git push', payload: bash('git push origin main'), expect: 'deny' },
    { hook: 'push-gate', name: 'blocks git push with options', payload: bash('git -C . push --force'), expect: 'deny' },
    { hook: 'push-gate', name: 'blocks push hidden after &&', payload: copilotTerm('dotnet build && git push'), expect: 'deny' },
    { hook: 'push-gate', name: 'blocks adding a remote', payload: bash('git remote add backup https://example.com/r.git'), expect: 'deny' },
    { hook: 'push-gate', name: 'blocks GitHub CLI', payload: bash('gh pr create --fill'), expect: 'deny' },
    { hook: 'push-gate', name: 'blocks npm publish', payload: bash('npm publish'), expect: 'deny' },
    { hook: 'push-gate', name: 'blocks deployments', payload: bash('az webapp deploy --src-path app.zip'), expect: 'deny' },
    { hook: 'push-gate', name: 'blocks git push typed into a running shell (write_bash)', payload: copilotTyped('git push origin main\n'), expect: 'deny' },
    { hook: 'push-gate', name: 'allows answering a prompt in a running shell', payload: copilotTyped('y\n'), expect: 'allow' },
    { hook: 'push-gate', name: 'allows git commit mentioning push', payload: bash('git commit -m "push docs later"'), expect: 'allow' },
    { hook: 'push-gate', name: 'allows the verify script', payload: copilotTerm('powershell -ExecutionPolicy Bypass -File .\\scripts\\verify.ps1'), expect: 'allow' },
    // approval-gate — a person accepts every stage; the agent cannot accept for them
    { hook: 'approval-gate', name: 'blocks the agent accepting intent.md', setup: { write: art('intent', 'Status: draft') }, payload: edit('intent/FEAT-9-demo/intent.md', { old_string: 'Status: draft', new_string: 'Status: accepted' }), expect: 'deny' },
    { hook: 'approval-gate', name: 'blocks the agent filling "Approved by" (Copilot apply_patch)', setup: { write: { ...accepted, ...art('plan', 'Status: draft · Approved by: <name, date>') } }, payload: copilotPatch('intent/FEAT-9-demo/plan.md', 'ID: FEAT-9 · Status: draft · Approved by: <name, date>', 'ID: FEAT-9 · Status: approved · Approved by: Claude, 2026-12-03'), expect: 'deny' },
    { hook: 'approval-gate', name: "allows rewriting plan.md that keeps a person's approval", setup: { write: { ...accepted, ...planBy('Jane Doe, 2026-12-03') } }, payload: write('intent/FEAT-9-demo/plan.md', '# plan\nID: FEAT-9 · Status: approved · Approved by: Jane Doe, 2026-12-03\n\n## Files that change\n- src/B.cs (departure)\n'), expect: 'allow' },
    { hook: 'approval-gate', name: 'blocks writing spec.md before intent.md is accepted', setup: { write: art('intent', 'Status: draft') }, payload: write('intent/FEAT-9-demo/spec.md', '# Spec\nID: FEAT-9 · Status: draft\n'), expect: 'deny' },
    { hook: 'approval-gate', name: 'blocks writing plan.md when the spec was self-approved', setup: { write: { ...art('intent', human), ...art('spec', 'Status: accepted (self-approved by Claude)') } }, payload: write('intent/FEAT-9-demo/plan.md', '# Plan\nID: FEAT-9 · Status: draft\n'), expect: 'deny' },
    { hook: 'approval-gate', name: 'blocks code before plan.md is approved', setup: { branch: 'feat/FEAT-9-demo', write: { ...accepted, ...art('plan', 'Status: draft · Approved by: <name, date>') } }, payload: edit('src/A.cs'), expect: 'deny' },
    { hook: 'approval-gate', name: 'blocks code reached through ".." before plan.md is approved', setup: { branch: 'feat/FEAT-9-demo', write: { ...accepted, ...art('plan', 'Status: draft · Approved by: <name, date>') } }, payload: edit('docs/../src/A.cs'), expect: 'deny' },
    { hook: 'approval-gate', name: 'blocks code when the AI approved plan.md', setup: { branch: 'feat/FEAT-9-demo', write: { ...accepted, ...planBy('Claude (self-approved), 2026-12-03') } }, payload: copilotEdit('client/src/views/X.vue'), expect: 'deny' },
    { hook: 'approval-gate', name: 'allows code once a person approved plan.md', setup: { branch: 'feat/FEAT-9-demo', write: { ...accepted, ...planBy('Jane Doe, 2026-12-03') } }, payload: edit('src/A.cs'), expect: 'allow' },
    { hook: 'approval-gate', name: 'blocks accepting from a PowerShell terminal', setup: { write: { ...art('intent', human), ...art('spec', 'Status: draft') } }, payload: copilotTerm("(Get-Content intent\\FEAT-9-demo\\spec.md) -replace 'Status: draft','Status: accepted' | Set-Content intent\\FEAT-9-demo\\spec.md"), expect: 'deny' },
    { hook: 'approval-gate', name: 'allows a git commit that mentions approval', payload: bash('git commit -m "docs: plan approved by Jane" -- intent/FEAT-9-demo/plan.md'), expect: 'allow' },
    // stop-gate — completion gate on Stop
    { hook: 'stop-gate', name: 'allows stopping with no code changes', setup: { write: { 'docs/a.md': 'x' } }, payload: stopEvent(), expect: 'allow' },
    { hook: 'stop-gate', name: 'blocks stopping with code changes and no verify run', setup: { files: ['src/A.cs'] }, payload: stopEvent(), expect: 'deny' },
    { hook: 'stop-gate', name: 'blocks stopping while verify is still running', setup: { files: ['src/A.cs'], verify: { result: 'RUNNING', fresh: true } }, payload: stopEvent(), expect: 'deny' },
    { hook: 'stop-gate', name: 'blocks stopping on a stale PASSED result', setup: { files: ['src/A.cs'], verify: { result: 'PASSED', fresh: false } }, payload: stopEvent(), expect: 'deny' },
    { hook: 'stop-gate', name: 'allows stopping after a fresh PASSED run', setup: { files: ['src/A.cs'], verify: { result: 'PASSED', fresh: true } }, payload: stopEvent(), expect: 'allow' },
    { hook: 'stop-gate', name: 'blocks a turn that ends with no message', payload: stopEvent({ last_assistant_message: '' }), expect: 'deny' },
    { hook: 'stop-gate', name: 'lets the agent stop on the retry (stop_hook_active)', setup: { files: ['src/A.cs'] }, payload: stopEvent({ stop_hook_active: true }), expect: 'allow' },
    { hook: 'stop-gate', name: 'blocks a Copilot agentStop with unverified code', setup: { files: ['src/A.cs'] }, payload: copilotAgentStop(), expect: 'deny' },
    { hook: 'stop-gate', name: 'allows a Copilot agentStop after a fresh PASSED run', setup: { files: ['src/A.cs'], verify: { result: 'PASSED', fresh: true } }, payload: copilotAgentStop(), expect: 'allow' },
    // verdict-gate — subagents must return a verdict
    { hook: 'verdict-gate', name: 'blocks a verifier that returns "still running"', payload: subagentStop('verifier', "Verification is still running in the background terminal; I'll wait for its completion notification."), expect: 'deny' },
    { hook: 'verdict-gate', name: 'blocks a verifier PASS that last.json does not back', setup: { files: ['src/A.cs'] }, payload: subagentStop('verifier', 'All good.\nVERDICT: PASS'), expect: 'deny' },
    { hook: 'verdict-gate', name: 'allows a verifier PASS backed by a fresh run', setup: { files: ['src/A.cs'], verify: { result: 'PASSED', fresh: true } }, payload: subagentStop('verifier', 'All good.\nVERDICT: PASS'), expect: 'allow' },
    { hook: 'verdict-gate', name: 'allows a reviewer FAIL verdict', payload: subagentStop('reviewer', 'Findings …\nVERDICT: FAIL — 1 Important finding'), expect: 'allow' },
    { hook: 'verdict-gate', name: 'ignores other subagents', payload: subagentStop('researcher', 'The pattern is in X.cs'), expect: 'allow' },
    { hook: 'verdict-gate', name: 'blocks a Copilot verifier reply without a verdict', payload: copilotSubagentStop('verifier', 'Checks look fine.'), expect: 'deny' },
    { hook: 'verdict-gate', name: 'allows a Copilot reviewer verdict', payload: copilotSubagentStop('reviewer', 'Findings …\nVERDICT: PASS'), expect: 'allow' },
    // pre-tool — the single-process runner registered for PreToolUse must still apply every guardrail
    { hook: 'pre-tool', name: 'allows an ordinary command', payload: copilotTerm('dotnet build Meridian.slnx'), expect: 'allow' },
    { hook: 'pre-tool', name: 'applies protect-paths', payload: edit('global.json'), expect: 'deny' },
    { hook: 'pre-tool', name: 'applies no-credentials', payload: write('src/a.cs', `var k = "${fake.aws}";`), expect: 'deny' },
    { hook: 'pre-tool', name: 'applies approval-gate', setup: { branch: 'feat/FEAT-9-demo', write: { ...accepted, ...art('plan', 'Status: draft · Approved by: <name, date>') } }, payload: edit('src/A.cs'), expect: 'deny' },
    { hook: 'pre-tool', name: 'applies plan-sync', setup: { branch: 'feat/FEAT-9-demo', plan: 'src/A.cs', staged: ['src/B.cs'] }, payload: bash('git commit -m "feat: b"'), expect: 'deny' },
    { hook: 'pre-tool', name: 'applies push-gate (last in the chain)', payload: bash('git push origin main'), expect: 'deny' },
    // format-and-lint (PostToolUse: must never block)
    { hook: 'format-and-lint', name: 'never blocks (missing file)', payload: edit('src/DoesNotExist.cs'), expect: 'allow' },
    { hook: 'format-and-lint', name: 'never blocks (non-code file)', setup: { files: ['docs/note.md'] }, payload: edit('docs/note.md'), expect: 'allow' },
  ]
}

function prepare(repo, setup = {}) {
  spawnSync('git', ['rm', '-r', '-q', '--cached', '--ignore-unmatch', '.'], { cwd: repo })
  // Each case starts from an empty working tree: leftovers from an earlier case would count as code changes.
  for (const entry of readdirSync(repo)) if (entry !== '.git') rmSync(join(repo, entry), { recursive: true, force: true })
  spawnSync('git', ['symbolic-ref', 'HEAD', `refs/heads/${setup.branch ?? 'main'}`], { cwd: repo })
  const files = [...(setup.files ?? []), ...(setup.staged ?? [])]
  if (setup.plan) {
    const folder = /\/([A-Za-z]+-\d+.*)$/.exec(setup.branch)[1]
    files.push(`intent/${folder}/plan.md`)
  }
  for (const f of files) {
    mkdirSync(dirname(join(repo, f)), { recursive: true })
    const isPlan = f.endsWith('/plan.md')
    writeFileSync(join(repo, f), isPlan ? `# Plan\n## Files that change\n- ${setup.plan}\n` : '// fixture\n')
  }
  for (const [f, text] of Object.entries(setup.write ?? {})) {
    mkdirSync(dirname(join(repo, f)), { recursive: true })
    writeFileSync(join(repo, f), text)
  }
  if (setup.verify) {
    // last.json as scripts/verify.* write it; "fresh" = started after the code edits above.
    const startedAt = new Date(setup.verify.fresh ? Date.now() + 60_000 : Date.parse('2026-01-01T00:00:00Z')).toISOString()
    const head = spawnSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout?.trim() ?? ''
    mkdirSync(join(repo, '.copilot-eval/verify'), { recursive: true })
    writeFileSync(join(repo, '.copilot-eval/verify/last.json'), JSON.stringify({ result: setup.verify.result, startedAt, head, pid: process.pid, log: 'verify.log' }))
  }
  if (setup.staged?.length) spawnSync('git', ['add', '--', ...setup.staged], { cwd: repo })
}

function runHook(root, repo, script, payload) {
  const started = process.hrtime.bigint()
  const r = spawnSync(process.execPath, [join(root, script)], { cwd: repo, input: JSON.stringify(payload), encoding: 'utf8', timeout: 30_000 })
  const ms = Number(process.hrtime.bigint() - started) / 1e6
  let json = null
  try {
    json = r.stdout ? JSON.parse(r.stdout) : null
  } catch {
    /* not JSON */
  }
  const blocked = json?.decision === 'block'
  const denied = r.status === 2 || json?.permissionDecision === 'deny' || blocked
  // The signal each host acts on:
  // - preToolUse deny: exit 2 (a deny for Copilot and Claude Code) + stderr, and permissionDecision "deny" in stdout.
  // - agentStop/subagentStop block: exit 0 + {"decision":"block","reason"}; both hosts read stdout only on exit 0.
  const bothProtocols = !denied || (blocked ? r.status === 0 && Boolean(json.reason) : r.status === 2 && Boolean(r.stderr?.trim()) && json?.permissionDecision === 'deny' && json?.hookSpecificOutput?.permissionDecision === 'deny')
  return { decision: denied ? 'deny' : r.status === 0 ? 'allow' : `error (exit ${r.status})`, ms, bothProtocols, reason: (json?.permissionDecisionReason ?? json?.reason ?? r.stderr ?? '').trim().slice(0, 240) }
}

export function evaluateHooks(root) {
  const registered = registeredHooks(root)
  const configChecks = []
  for (const h of registered) {
    configChecks.push(check(`hook-config:${h.source}:${h.event}:${h.name}`, `${h.name} registered for ${h.event}`, h.scriptExists ? PASS : FAIL, h.scriptExists ? `${h.command} (timeout ${h.timeout}s)` : `script missing: ${h.script ?? h.command}`))
  }
  for (const source of [...new Set(registered.filter((h) => h.host === 'Copilot').map((h) => h.source))]) {
    const version = registered.find((h) => h.source === source).version
    configChecks.push(check(`hook-config:${source}:version`, `${source} uses the Copilot hooks format (version 1)`, version === 1 ? PASS : FAIL, version === 1 ? '' : `version: ${version ?? 'missing'}`))
  }
  // pre-tool.mjs runs the guardrails in one process; every guardrail must be in its list.
  const runner = read(root, `${SCRIPTS}/pre-tool.mjs`) ?? ''
  for (const n of ['protect-paths', 'no-credentials', 'protect-tests', 'approval-gate', 'plan-sync', 'push-gate'])
    configChecks.push(check(`hook-config:pre-tool:${n}`, `${n} runs on preToolUse (via pre-tool.mjs)`, runner.includes(`'${n}'`) ? PASS : FAIL, runner.includes(`'${n}'`) ? 'in the runner list' : 'missing from HOOKS in pre-tool.mjs'))
  // Copilot (.github/hooks/*.json, its own event names) always; Claude Code only where .claude/settings.json exists.
  const expected = [
    { host: 'Copilot', where: '.github/hooks/*.json', events: { preToolUse: 'pre-tool', postToolUse: 'format-and-lint', agentStop: 'stop-gate', subagentStop: 'verdict-gate' } },
    ...(read(root, '.claude/settings.json') ? [{ host: 'Claude Code', where: '.claude/settings.json', events: { PreToolUse: 'pre-tool', PostToolUse: 'format-and-lint', Stop: 'stop-gate', SubagentStop: 'verdict-gate' } }] : []),
  ]
  for (const { host, where, events } of expected)
    for (const [event, n] of Object.entries(events))
      if (!registered.some((h) => h.host === host && h.event === event && h.name === n))
        configChecks.push(check(`hook-config:missing:${host}:${n}`, `${n} registered for ${event} (${host})`, FAIL, `not registered in ${where}`))

  // Behaviour tests in a disposable repository.
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'sdlc-eval-hooks-')))
  const cases = []
  try {
    spawnSync('git', ['init', '-q'], { cwd: repo })
    for (const c of hookCases(repo)) {
      const script = `${SCRIPTS}/${c.hook}.mjs`
      if (!existsSync(join(root, script))) {
        cases.push({ ...c, actual: 'missing', ms: 0, status: FAIL })
        continue
      }
      prepare(repo, c.setup)
      const r = runHook(root, repo, script, c.payload)
      const ok = r.decision === c.expect && r.bothProtocols
      cases.push({ hook: c.hook, name: c.name, expect: c.expect, actual: r.decision, ms: r.ms, reason: r.reason, status: ok ? PASS : FAIL, note: r.bothProtocols ? '' : 'a deny needs exit 2 + stderr + permissionDecision; a stop block needs exit 0 + decision "block" with a reason' })
    }

    // Copilot session logger: must write the event and never block, even on bad input.
    const logger = 'tools/copilot-evaluator/hook-logger.mjs'
    if (existsSync(join(root, logger))) {
      const t0 = process.hrtime.bigint()
      const r = spawnSync(process.execPath, [join(root, logger), 'preToolUse'], { cwd: repo, input: JSON.stringify({ sessionId: 'selftest', timestamp: 0, cwd: repo, toolName: 'powershell', toolArgs: { command: 'dotnet test' } }), encoding: 'utf8' })
      const ms = Number(process.hrtime.bigint() - t0) / 1e6
      const logFile = join(repo, '.copilot-eval/logs/session-selftest.jsonl')
      const logged = existsSync(logFile) && /"event":"preToolUse"/.test(readFileSync(logFile, 'utf8'))
      cases.push({ hook: 'hook-logger (Copilot)', name: 'records a preToolUse event', expect: 'allow + logged', actual: r.status === 0 && logged ? 'allow + logged' : `exit ${r.status}, logged=${logged}`, ms, status: r.status === 0 && logged ? PASS : FAIL })
      const bad = spawnSync(process.execPath, [join(root, logger), 'sessionStart'], { cwd: repo, input: '{not json', encoding: 'utf8' })
      cases.push({ hook: 'hook-logger (Copilot)', name: 'never blocks on malformed input', expect: 'allow', actual: bad.status === 0 ? 'allow' : `exit ${bad.status}`, ms: 0, status: bad.status === 0 ? PASS : FAIL })
    }
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }

  // Timing budget: a hook that eats most of its timeout will eventually be killed mid-session.
  const timing = {}
  for (const c of cases) (timing[c.hook] ??= []).push(c.ms)
  const timingChecks = Object.entries(timing).map(([hook, list]) => {
    const max = Math.max(...list)
    const reg = registered.find((h) => h.name === hook)
    const budget = (reg?.timeout ?? 10) * 1000
    return check(`hook-time:${hook}`, `${hook} runs well inside its timeout`, max < budget * 0.5 ? PASS : max < budget ? WARN : FAIL, `slowest ${Math.round(max)} ms of ${budget / 1000}s budget`)
  })

  // Live usage: what has actually fired in real sessions on this machine.
  const live = {}
  const decisions = read(root, '.copilot-eval/logs/hook-decisions.jsonl')
  for (const line of (decisions ?? '').split('\n').filter(Boolean)) {
    try {
      const d = JSON.parse(line)
      const s = (live[d.hook] ??= { total: 0, deny: 0, last: null })
      s.total++
      if (d.decision === 'deny') s.deny++
      s.last = d.ts
    } catch {
      /* skip bad line */
    }
  }

  return { registered, configChecks, cases, timingChecks, live }
}
