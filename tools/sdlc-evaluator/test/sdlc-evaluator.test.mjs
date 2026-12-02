import assert from 'node:assert/strict'
import { dirname, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { evaluateAgents } from '../lib/agents.mjs'
import { evaluateHooks } from '../lib/hooks.mjs'
import { renderHtml } from '../lib/html.mjs'
import { parseCounts } from '../lib/timing.mjs'
import { costOf, loadPricing, parseTranscript, priceFor, projectSlug, usageFrom } from '../lib/tokens.mjs'
import { parseFrontmatter, parseJsonc, rollup } from '../lib/util.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const pricing = loadPricing(root)

test('frontmatter and JSONC parsing', () => {
  assert.deepEqual(parseFrontmatter('---\nname: a\ntools: Read, Bash\n---\nbody'), { name: 'a', tools: 'Read, Bash' })
  assert.equal(parseFrontmatter('no frontmatter'), null)
  assert.deepEqual(parseJsonc('{\n // c\n "u": "http://x//y", "a": [1,],\n}'), { u: 'http://x//y', a: [1] })
})

test('pricing resolves ids and computes cost with cache multipliers', () => {
  const p = priceFor(pricing, 'claude-opus-5-5')
  assert.equal(p.cacheWrite5m, 5)
  assert.equal(p.cacheWrite1h, 8)
  assert.ok(priceFor(pricing, 'anthropic.claude-sonnet-5-5'))
  assert.equal(priceFor(pricing, 'gpt-x'), null)
  const u = usageFrom({ input_tokens: 1_000_000, output_tokens: 1_000_000, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 2_000_000, cache_creation: { ephemeral_1h_input_tokens: 1_000_000, ephemeral_5m_input_tokens: 1_000_000 } })
  assert.equal(costOf(p, u), 4 + 20 + 0.2 + 5 + 8)
})

test('transcript usage is counted once per message id', () => {
  const usage = { input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
  const entries = [
    { type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'run the tests' } },
    { type: 'assistant', timestamp: '2026-01-01T10:00:05Z', message: { id: 'm1', model: 'claude-sonnet-5-5', usage, content: [{ type: 'tool_use', name: 'Bash', input: { command: './scripts/verify.sh' } }] } },
    { type: 'assistant', timestamp: '2026-01-01T10:00:06Z', message: { id: 'm1', model: 'claude-sonnet-5-5', usage, content: [{ type: 'tool_use', name: 'Agent', input: { subagent_type: 'reviewer' } }] } },
    { type: 'user', timestamp: '2026-01-01T10:01:00Z', message: { content: [{ type: 'tool_result', content: 'ok' }] } },
  ]
  const r = parseTranscript(entries, pricing)
  assert.equal(r.total.calls, 1)
  assert.equal(r.total.output, 100)
  assert.equal(r.prompts, 1)
  assert.equal(r.testRuns, 1)
  assert.deepEqual(r.subagentCalls, { reviewer: 1 })
  assert.equal(r.last - r.first, 60_000)
})

test('project slug matches Claude Code transcript folders', () => {
  assert.equal(projectSlug('/Users/a/My Repo'), '-Users-a-My-Repo')
})

test('test counts are parsed from each runner', () => {
  assert.deepEqual(parseCounts('Test run summary: Passed!\n  total: 63\n  failed: 0\n  succeeded: 63\n  skipped: 0'), { passed: 63, failed: 0, skipped: 0 })
  assert.deepEqual(parseCounts(' Tests  1 failed | 15 passed (16)'), { passed: 15, failed: 1, skipped: 0 })
  assert.deepEqual(parseCounts('ℹ tests 9\nℹ pass 9\nℹ fail 0\nℹ skipped 0'), { passed: 9, failed: 0, skipped: 0 })
})

test('every hook behaves as specified (live run against a throw-away repo)', () => {
  const r = evaluateHooks(root)
  const failed = r.cases.filter((c) => c.status !== 'pass')
  assert.deepEqual(failed.map((c) => `${c.hook}: ${c.name} → ${c.actual}`), [])
  assert.ok(r.cases.length >= 30)
  assert.deepEqual(r.configChecks.filter((c) => c.status !== 'pass'), [])
})

test('subagent definitions are valid', () => {
  const agents = evaluateAgents(root)
  const failing = agents.flatMap((a) => a.checks.filter((c) => c.status === 'fail').map((c) => `${a.id}: ${c.title} ${c.detail}`))
  assert.deepEqual(failing, [])
})

test('html renders and escapes', () => {
  const html = renderHtml({
    meta: { repo: '<r>', branch: 'b', commit: 'c', os: 'o', node: 'n', dotnet: 'd', generated: new Date().toISOString(), days: 30, pricingAsOf: 'x', durationMs: 1 },
    overall: 'pass',
    stages: { stages: [1, 2, 3, 4, 5].map((id) => ({ id, name: `S${id}`, play: 'p', checks: [], ...rollup([]) })), changes: [] },
    agents: [],
    hooks: { registered: [], cases: [], configChecks: [], timingChecks: [], live: {} },
    timing: null,
    tokens: { claude: { found: false, dir: '/x', sessions: [], byModel: {}, bySubagent: {}, unpricedModels: [], total: { input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, calls: 0, cost: 0 } }, copilot: { sessions: [] } },
  })
  assert.match(html, /^<!doctype html>/)
  assert.match(html, /&lt;r&gt;/)
})
