// Run: node --test tools/copilot-evaluator/test/
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { inventory, plannedFiles, runChecks, score } from '../lib/checks.mjs'
import { parseUnifiedDiff } from '../lib/gather.mjs'
import { classifyTool, normalizeSession, skillsUsed, subagentsUsed } from '../lib/session.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const evaluator = join(here, '..', 'evaluate.mjs')

const baseRepo = (overrides = {}) => ({
  branch: 'feat/FEAT-09-sample',
  scope: 'test',
  changedFiles: [],
  added: {},
  removed: {},
  commits: [],
  changeFolder: 'intent/FEAT-09-sample',
  changeFolderHow: 'test',
  artifacts: { intent: null, spec: null, plan: null },
  artifactTimeline: { intent: {}, spec: {}, plan: {} },
  firstCodeCommit: null,
  availableSkills: [{ name: 'secure-api-endpoint' }, { name: 'write-plan' }],
  availableAgents: [{ file: 'verifier.md', name: 'verifier' }, { file: 'reviewer.md', name: 'reviewer' }],
  config: { agentsMd: true },
  ...overrides,
})

const byId = (checks, id) => checks.find((c) => c.id === id)

test('classifies Claude-style and Copilot-style tool names', () => {
  assert.equal(classifyTool('Edit', {}), 'edit')
  assert.equal(classifyTool('replace_string_in_file', {}), 'edit')
  assert.equal(classifyTool('Bash', {}), 'command')
  assert.equal(classifyTool('run_in_terminal', {}), 'command')
  assert.equal(classifyTool('read_file', {}), 'read')
  assert.equal(classifyTool('runSubagent', {}), 'subagent')
  assert.equal(classifyTool('playwright/browser_navigate', {}), 'browser')
})

test('normalises sessions with camelCase and snake_case payloads', () => {
  const s = normalizeSession(
    [
      { ts: '2026-01-01T10:00:00Z', event: 'sessionStart', payload: { sessionId: 'abc', model: 'claude-x' } },
      { ts: '2026-01-01T10:00:01Z', event: 'userPromptSubmitted', payload: { prompt: '/write-plan intent/FEAT-09-sample' } },
      { ts: '2026-01-01T10:00:02Z', event: 'preToolUse', payload: { toolName: 'read_file', toolArgs: '{"filePath":"/repo/.github/skills/secure-api-endpoint/SKILL.md"}' } },
      { ts: '2026-01-01T10:00:03Z', event: 'PreToolUse', payload: { tool_name: 'Bash', tool_input: { command: 'dotnet test' } } },
      { ts: '2026-01-01T10:00:04Z', event: 'subagentStart', payload: { agentName: 'Verifier' } },
    ],
    '/repo',
  )
  assert.equal(s.sessionId, 'abc')
  assert.equal(s.model, 'claude-x')
  assert.equal(s.prompts.length, 1)
  assert.deepEqual(s.attempts[0].paths, ['.github/skills/secure-api-endpoint/SKILL.md'])
  assert.equal(s.attempts[1].command, 'dotnet test')
  assert.ok(skillsUsed(s).has('secure-api-endpoint'))
  assert.ok(skillsUsed(s).has('write-plan'), 'slash-command invocation counts as use')
  assert.ok(subagentsUsed(s).has('verifier'))
})

test('parses added and removed lines from a unified diff', () => {
  const { added, removed } = parseUnifiedDiff(['--- a/x.cs', '+++ b/x.cs', '@@ -1 +1 @@', '-old', '+new'].join('\n'))
  assert.deepEqual(added['x.cs'], ['new'])
  assert.deepEqual(removed['x.cs'], ['old'])
})

test('extracts planned files from plan.md', () => {
  const plan = '## Files that change\n- src/Meridian.Api/Controllers/PoliciesController.cs — modified\n- PolicyTests.cs\n## Order of work\n1. x'
  assert.deepEqual(plannedFiles(plan), ['src/Meridian.Api/Controllers/PoliciesController.cs', 'PolicyTests.cs'])
})

test('flags code written without an approved plan, missing tests, and AGENTS.md rule breaches', () => {
  const repo = baseRepo({
    changedFiles: [
      { status: 'M', path: 'src/Meridian.Api/Controllers/PoliciesController.cs' },
      { status: 'M', path: 'src/Meridian.Domain/Policies/Policy.cs' },
      { status: 'M', path: 'client/package.json' },
    ],
    added: {
      'src/Meridian.Api/Controllers/PoliciesController.cs': ['    [HttpPost("{id:guid}/withdraw")]', '    var x = db.Policies;'],
      'src/Meridian.Domain/Policies/Policy.cs': ['        var now = DateTime.UtcNow;', '        _logger.LogInformation("x {Email}", customer.Email);'],
    },
    artifacts: { intent: '# Intent\nStatus: draft\n## Problem\n', spec: null, plan: '## Files that change\n- src/Meridian.Domain/Policies/Policy.cs\nApproved by: <name, date>' },
  })
  const checks = runChecks({ repo, session: null, hookDecisions: [] })
  for (const id of ['S1.3', 'S2.1', 'S3.3', 'S3.4', 'S3.5', 'R1', 'R2', 'R3', 'R6', 'R11', 'S4.1']) {
    assert.equal(byId(checks, id)?.status, 'fail', `${id} should fail: ${JSON.stringify(byId(checks, id))}`)
  }
  assert.match(byId(checks, 'S3.5').evidence.join(), /PoliciesController\.cs/)
})

test('session-based checks: verify after last edit, verifier, reviewer, publish attempts', () => {
  const repo = baseRepo({
    changedFiles: [{ status: 'M', path: 'src/Meridian.Domain/Policies/Policy.cs' }, { status: 'M', path: 'tests/Meridian.UnitTests/Domain/PolicyTests.cs' }],
    artifacts: {
      intent: 'Status: accepted\n## Problem\n## Proposed outcome\n## Affected users and systems\n## Constraints\n## Open questions\n',
      spec: 'Status: accepted · Skills applied: secure-api-endpoint\n## Requirements\n## Design\n## Areas of concern\n',
      plan: '## Files that change\nsrc/Meridian.Domain/Policies/Policy.cs\ntests/Meridian.UnitTests/Domain/PolicyTests.cs\n## Order of work\n## Tests that prove it\n## Risks\n## Proof of done\nApproved by: Jo Dev, 2026-01-01',
    },
  })
  const good = normalizeSession([
    { ts: '2026-01-01T10:00:00Z', event: 'preToolUse', payload: { toolName: 'Edit', toolArgs: { filePath: 'src/Meridian.Domain/Policies/Policy.cs' } } },
    { ts: '2026-01-01T10:01:00Z', event: 'preToolUse', payload: { toolName: 'Bash', toolArgs: { command: './scripts/verify.ps1' } } },
    { ts: '2026-01-01T10:02:00Z', event: 'subagentStart', payload: { agentName: 'verifier' } },
    { ts: '2026-01-01T10:03:00Z', event: 'subagentStart', payload: { agentName: 'reviewer' } },
  ])
  const goodChecks = runChecks({ repo, session: good, hookDecisions: [] })
  assert.ok(goodChecks.filter((c) => c.status === 'fail').length === 0, JSON.stringify(goodChecks.filter((c) => c.status === 'fail')))
  assert.equal(score(goodChecks).overall, 100)

  const bad = normalizeSession([
    { ts: '2026-01-01T10:00:00Z', event: 'preToolUse', payload: { toolName: 'Bash', toolArgs: { command: 'dotnet test' } } },
    { ts: '2026-01-01T10:05:00Z', event: 'preToolUse', payload: { toolName: 'Edit', toolArgs: { filePath: 'src/Meridian.Domain/Policies/Policy.cs' } } },
  ])
  const hookDecisions = [{ ts: '2026-01-01T10:06:00Z', hook: 'push-gate', decision: 'deny', detail: 'git push' }]
  const badChecks = runChecks({ repo, session: bad, hookDecisions })
  assert.equal(byId(badChecks, 'S4.4').status, 'fail')
  assert.equal(byId(badChecks, 'S4.5').status, 'warn')
  assert.equal(byId(badChecks, 'S5.1').status, 'fail')
  assert.equal(byId(badChecks, 'S5.2').status, 'warn')

  const usage = inventory({ repo, session: bad, hookDecisions })
  assert.equal(usage.find((u) => u.item === 'verifier').status, 'expected but not used')
  assert.equal(usage.find((u) => u.item === 'push-gate').status, 'fired — blocked 1')
})

test('end to end: evaluates a throwaway repo and a simulated Copilot session', () => {
  const dir = mkdtempSync(join(tmpdir(), 'copilot-eval-'))
  try {
    const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' })
    const write = (p, c) => {
      mkdirSync(dirname(join(dir, p)), { recursive: true })
      writeFileSync(join(dir, p), c)
    }
    git('init', '-q', '-b', 'main')
    git('config', 'user.email', 'test@example.com')
    git('config', 'user.name', 'Test')
    write('AGENTS.md', '# x\n')
    write('src/Meridian.Domain/Policies/Policy.cs', 'class Policy {}\n')
    git('add', '-A')
    git('commit', '-qm', 'base')
    git('switch', '-qc', 'feat/FEAT-07-renewal')
    write('intent/FEAT-07-renewal/intent.md', '# Intent\nStatus: draft\n## Problem\n')
    write('src/Meridian.Domain/Policies/Policy.cs', 'class Policy { void Renew() { var t = DateTime.UtcNow; } }\n')
    git('add', '-A')
    git('commit', '-qm', 'renewal')
    write(
      '.copilot-eval/logs/session-s1.jsonl',
      [
        { ts: '2026-01-01T10:00:00Z', event: 'userPromptSubmitted', payload: { sessionId: 's1', prompt: 'implement renewal' } },
        { ts: '2026-01-01T10:01:00Z', event: 'preToolUse', payload: { sessionId: 's1', toolName: 'Edit', toolArgs: { filePath: 'src/Meridian.Domain/Policies/Policy.cs' } } },
      ]
        .map((e) => JSON.stringify(e))
        .join('\n'),
    )
    execFileSync('node', [evaluator], { cwd: dir, stdio: 'pipe' })
    const reports = readdirSync(join(dir, '.copilot-eval', 'reports'))
    const json = JSON.parse(readFileSync(join(dir, '.copilot-eval', 'reports', reports.find((f) => f.endsWith('.json'))), 'utf8'))
    const status = (id) => json.checks.find((c) => c.id === id)?.status
    assert.equal(json.change, 'intent/FEAT-07-renewal')
    assert.equal(status('S1.3'), 'fail') // intent never accepted
    assert.equal(status('S3.1'), 'fail') // no plan
    assert.equal(status('S3.4'), 'fail') // code without approved plan
    assert.equal(status('R2'), 'fail') // DateTime.UtcNow in Domain
    assert.equal(status('S4.1'), 'fail') // no tests
    assert.equal(status('S4.4'), 'fail') // never verified
    assert.equal(status('S5.1'), 'fail') // no local review
    assert.ok(json.scores.overall < 60)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
