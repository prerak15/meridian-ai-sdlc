#!/usr/bin/env node
// SDLC evaluator: checks that every playbook stage, subagent and hook is in place and working, times the test run,
// and reports AI token usage, cost and time per session. Writes one self-contained HTML file (plus JSON).
//
//   node tools/sdlc-evaluator/evaluate.mjs                  # full run (includes the test suite, ~1-3 min)
//   node tools/sdlc-evaluator/evaluate.mjs --skip-tests     # config, hooks, subagents and tokens only (seconds)
//   node tools/sdlc-evaluator/evaluate.mjs --skip-client    # skip the client steps of the test run
//   node tools/sdlc-evaluator/evaluate.mjs --days 7         # token window (default 30 days)
//   node tools/sdlc-evaluator/evaluate.mjs --transcripts <dir> --out report.html
//
// Exit code 1 when any check fails, so it can gate a change. Runs on Windows PowerShell 5.1, macOS and Linux.
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateAgents } from './lib/agents.mjs'
import { evaluateHooks } from './lib/hooks.mjs'
import { renderHtml } from './lib/html.mjs'
import { evaluateStages } from './lib/stages.mjs'
import { runTimings } from './lib/timing.mjs'
import { claudeCodeUsage, copilotUsage, loadPricing, subagentUsage } from './lib/tokens.mjs'
import { FAIL, WARN, fmtMs, fmtUsd, git, isWin, rollup } from './lib/util.mjs'

const argv = process.argv.slice(2)
const flag = (n) => argv.includes(n)
const opt = (n, d) => {
  const i = argv.indexOf(n)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d
}
if (flag('--help') || flag('-h')) {
  console.log('usage: node tools/sdlc-evaluator/evaluate.mjs [--skip-tests] [--skip-client] [--days N] [--transcripts DIR] [--out FILE]')
  process.exit(0)
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const t0 = Date.now()
const log = (s) => process.stdout.write(s + '\n')

log('SDLC evaluator')
const pricing = loadPricing(root)
const days = Number(opt('--days', 30))

log('  · reading token usage')
const claude = claudeCodeUsage(root, { dir: opt('--transcripts'), days, pricing })
const copilot = copilotUsage(root)

log('  · testing hooks')
const hooks = evaluateHooks(root)

log('  · checking subagents')
const agents = evaluateAgents(root, subagentUsage(root, claude))

let timing = null
if (!flag('--skip-tests')) {
  log('  · timing the test run')
  timing = await runTimings(root, { skipClient: flag('--skip-client'), onStep: (s) => log(`      ${s.name}`) })
}

log('  · evaluating stages')
const stages = evaluateStages(root, { hooks, agents, timing })

const allChecks = [...stages.stages.flatMap((s) => s.checks), ...agents.flatMap((a) => a.checks), ...hooks.cases, ...hooks.configChecks, ...hooks.timingChecks]
const overall = allChecks.some((c) => c.status === FAIL) ? 'fail' : allChecks.some((c) => c.status === WARN) ? 'warn' : 'pass'
const dotnet = spawnSync('dotnet', ['--version'], { encoding: 'utf8', shell: isWin }).stdout?.trim()
const meta = {
  repo: root.split(/[\\/]/).pop(),
  branch: git(root, 'branch', '--show-current') || '(detached)',
  commit: git(root, 'rev-parse', '--short', 'HEAD'),
  os: `${process.platform} ${process.arch}`,
  node: process.version,
  dotnet: dotnet ? `.NET SDK ${dotnet}` : '.NET SDK not found',
  generated: new Date().toISOString(),
  days,
  pricingAsOf: pricing.asOf,
  durationMs: Date.now() - t0,
}
const report = { meta, overall, stages, agents, hooks, timing, tokens: { claude, copilot } }

const stamp = meta.generated.replace(/[:.]/g, '-').slice(0, 19)
const out = resolve(opt('--out', join(root, '.copilot-eval', 'reports', `sdlc-eval-${stamp}.html`)))
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, renderHtml(report))
writeFileSync(out.replace(/\.html?$/, '') + '.json', JSON.stringify(report, null, 2))

log('')
for (const s of stages.stages) log(`  Stage ${s.id} ${s.name.padEnd(15)} ${s.status.toUpperCase().padEnd(5)} ${s.pass}/${s.total}`)
const hp = hooks.cases.filter((c) => c.status === 'pass').length
log(`  Hooks             ${hp}/${hooks.cases.length} scenarios`)
log(`  Subagents         ${agents.filter((a) => rollup(a.checks).status !== FAIL).length}/${agents.length} well-formed`)
if (timing) log(`  Test run          ${timing.run.passed ? 'PASSED' : 'FAILED'} in ${fmtMs(timing.run.totalMs)}`)
log(`  AI usage          ${claude.sessions.length} Claude Code session(s), ${fmtUsd(claude.total.cost)} in the last ${days} days`)
log('')
log(`SDLC EVAL: ${overall.toUpperCase()}`)
log(`Report: ${out}`)
process.exit(overall === 'fail' ? 1 : 0)
