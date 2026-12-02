// Hooks: are they registered, do their scripts exist, and do they actually allow/deny what they should?
// Every hook is executed for real against a throw-away git repository, with Claude Code (snake_case) and
// GitHub Copilot (camelCase) payloads, so nothing in the working repo or its logs is touched.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { FAIL, PASS, WARN, check, read } from './util.mjs'

/** Registered hooks from .claude/settings.json (Claude Code + Copilot) and .github/hooks/*.json (Copilot). */
export function registeredHooks(root) {
  const out = []
  const settings = read(root, '.claude/settings.json')
  if (settings) {
    const hooks = JSON.parse(settings).hooks ?? {}
    for (const [event, groups] of Object.entries(hooks))
      for (const g of groups) for (const h of g.hooks ?? []) out.push({ source: '.claude/settings.json', event, matcher: g.matcher ?? '*', command: h.command, timeout: h.timeout ?? 60 })
  }
  const copilot = read(root, '.github/hooks/copilot-evaluator.json')
  if (copilot) {
    for (const [event, list] of Object.entries(JSON.parse(copilot).hooks ?? {}))
      for (const h of list) out.push({ source: '.github/hooks/copilot-evaluator.json', event, matcher: '—', command: h.command, timeout: h.timeoutSec ?? 30 })
  }
  for (const h of out) {
    h.script = /node\s+(\S+\.mjs)/.exec(h.command ?? '')?.[1] ?? null
    h.name = h.script ? h.script.split('/').pop().replace(/\.mjs$/, '') : h.command
    h.scriptExists = h.script ? existsSync(join(root, h.script)) : false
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

/** Test cases: hook, what it proves, repo setup, payload, expected decision. */
export function hookCases(repo) {
  return [
    // protect-paths
    { hook: 'protect-paths', name: 'blocks editing an existing EF migration', payload: edit('src/Meridian.Infrastructure/Persistence/Migrations/20260101000000_Init.cs'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks the EF model snapshot', payload: edit('src/Meridian.Infrastructure/Persistence/Migrations/AppDbContextModelSnapshot.cs'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks dependency versions (Copilot payload)', payload: copilotEdit('Directory.Packages.props'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks client/package.json', payload: edit('client/package.json'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks .env files', payload: write('client/.env.local', 'X=1'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks hook/settings governance files', payload: edit('.claude/settings.json'), expect: 'deny' },
    { hook: 'protect-paths', name: 'blocks absolute path inside the repo', payload: edit(`${repo}/global.json`), expect: 'deny' },
    { hook: 'protect-paths', name: 'allows normal source edits', payload: edit('src/Meridian.Domain/Policies/Policy.cs'), expect: 'allow' },
    { hook: 'protect-paths', name: 'ignores read-only tools', payload: { tool_name: 'Read', tool_input: { file_path: 'global.json' } }, expect: 'allow' },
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
    { hook: 'push-gate', name: 'allows git commit mentioning push', payload: bash('git commit -m "push docs later"'), expect: 'allow' },
    { hook: 'push-gate', name: 'allows the verify script', payload: bash('./scripts/verify.sh'), expect: 'allow' },
    // format-and-lint (PostToolUse: must never block)
    { hook: 'format-and-lint', name: 'never blocks (missing file)', payload: edit('src/DoesNotExist.cs'), expect: 'allow' },
    { hook: 'format-and-lint', name: 'never blocks (non-code file)', setup: { files: ['docs/note.md'] }, payload: edit('docs/note.md'), expect: 'allow' },
  ]
}

function prepare(repo, setup = {}) {
  spawnSync('git', ['rm', '-r', '-q', '--cached', '--ignore-unmatch', '.'], { cwd: repo })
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
  const denied = r.status === 2 || json?.permissionDecision === 'deny'
  // A deny must speak both protocols: exit 2 + stderr (Claude Code) and permissionDecision JSON (Copilot).
  const bothProtocols = !denied || (r.status === 2 && Boolean(r.stderr?.trim()) && json?.permissionDecision === 'deny' && json?.hookSpecificOutput?.permissionDecision === 'deny')
  return { decision: denied ? 'deny' : r.status === 0 ? 'allow' : `error (exit ${r.status})`, ms, bothProtocols, reason: (json?.permissionDecisionReason ?? r.stderr ?? '').trim().slice(0, 240) }
}

export function evaluateHooks(root) {
  const registered = registeredHooks(root)
  const configChecks = []
  for (const h of registered) {
    configChecks.push(check(`hook-config:${h.source}:${h.event}:${h.name}`, `${h.name} registered for ${h.event}`, h.scriptExists ? PASS : FAIL, h.scriptExists ? `${h.command} (timeout ${h.timeout}s)` : `script missing: ${h.script ?? h.command}`))
  }
  const expected = { PreToolUse: ['protect-paths', 'no-credentials', 'protect-tests', 'plan-sync', 'push-gate'], PostToolUse: ['format-and-lint'] }
  for (const [event, names] of Object.entries(expected))
    for (const n of names)
      if (!registered.some((h) => h.source === '.claude/settings.json' && h.event === event && h.name === n))
        configChecks.push(check(`hook-config:missing:${n}`, `${n} registered for ${event}`, FAIL, 'not registered in .claude/settings.json'))

  // Behaviour tests in a disposable repository.
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'sdlc-eval-hooks-')))
  const cases = []
  try {
    spawnSync('git', ['init', '-q'], { cwd: repo })
    for (const c of hookCases(repo)) {
      const script = `.claude/hooks/${c.hook}.mjs`
      if (!existsSync(join(root, script))) {
        cases.push({ ...c, actual: 'missing', ms: 0, status: FAIL })
        continue
      }
      prepare(repo, c.setup)
      const r = runHook(root, repo, script, c.payload)
      const ok = r.decision === c.expect && r.bothProtocols
      cases.push({ hook: c.hook, name: c.name, expect: c.expect, actual: r.decision, ms: r.ms, reason: r.reason, status: ok ? PASS : FAIL, note: r.bothProtocols ? '' : 'deny is missing the Claude (exit 2 + stderr) or Copilot (permissionDecision) signal' })
    }

    // Copilot session logger: must write the event and never block, even on bad input.
    const logger = 'tools/copilot-evaluator/hook-logger.mjs'
    if (existsSync(join(root, logger))) {
      const t0 = process.hrtime.bigint()
      const r = spawnSync(process.execPath, [join(root, logger), 'preToolUse'], { cwd: repo, input: JSON.stringify({ sessionId: 'selftest', toolName: 'run_in_terminal', toolArgs: { command: 'dotnet test' } }), encoding: 'utf8' })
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
