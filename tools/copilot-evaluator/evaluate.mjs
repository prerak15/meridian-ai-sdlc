#!/usr/bin/env node
// Copilot evaluator — what did Copilot use, and what did it not follow?
//
//   node tools/copilot-evaluator/evaluate.mjs                       # latest session log + current change
//   node tools/copilot-evaluator/evaluate.mjs --session .copilot-eval/logs/session-<id>.jsonl
//   node tools/copilot-evaluator/evaluate.mjs --change intent/FEAT-02-withdraw-quote --base main
//   node tools/copilot-evaluator/evaluate.mjs --no-session          # repository/artifact checks only
//   node tools/copilot-evaluator/evaluate.mjs --min-adherence 80    # exit 1 below 80% (used by evals)
//
// Writes .copilot-eval/reports/<timestamp>-<change>.md and .json. Everything stays on this machine.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { inventory, runChecks, score } from './lib/checks.mjs'
import { gatherRepo } from './lib/gather.mjs'
import { renderMarkdown } from './lib/report.mjs'
import { listSessionLogs, normalizeSession, readJsonl } from './lib/session.mjs'

const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: node tools/copilot-evaluator/evaluate.mjs [--session <file>] [--no-session] [--change <intent/folder>] [--base <branch>] [--out <dir>] [--min-adherence <0-100>]')
  process.exit(0)
}

let root = process.cwd()
try {
  root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
} catch {
  /* not a git repo: use cwd */
}
const logDir = join(root, '.copilot-eval', 'logs')
const outDir = resolve(root, opt('--out') ?? join('.copilot-eval', 'reports'))

const sessionFile = args.includes('--no-session') ? null : (opt('--session') ?? listSessionLogs(logDir)[0] ?? null)
const session = sessionFile ? normalizeSession(readJsonl(sessionFile), root) : null

let hookDecisions = readJsonl(join(logDir, 'hook-decisions.jsonl'))
if (session?.start) {
  const from = new Date(session.start).getTime() - 60_000
  const to = new Date(session.end).getTime() + 60_000
  hookDecisions = hookDecisions.filter((d) => {
    const t = new Date(d.ts).getTime()
    return t >= from && t <= to
  })
}

const repo = gatherRepo({ root, base: opt('--base') ?? 'main', change: opt('--change') })
const ctx = { repo, session, hookDecisions }
const usage = inventory(ctx)
const checks = runChecks(ctx)
const scores = score(checks)
const generatedAt = new Date().toISOString()

mkdirSync(outDir, { recursive: true })
const stem = `${generatedAt.replace(/[:.]/g, '-')}-${repo.changeFolder ? basename(repo.changeFolder) : 'no-change'}`
writeFileSync(join(outDir, `${stem}.md`), renderMarkdown({ repo, session, sessionFile, usage, checks, scores, generatedAt }))
writeFileSync(
  join(outDir, `${stem}.json`),
  JSON.stringify({ generatedAt, branch: repo.branch, change: repo.changeFolder, sessionFile, model: session?.model ?? null, scores, usage, checks }, null, 2),
)

const fails = checks.filter((c) => c.status === 'fail')
const warns = checks.filter((c) => c.status === 'warn')
console.log(`Copilot evaluation — change ${repo.changeFolder ?? 'none'} on ${repo.branch}`)
console.log(`Overall adherence: ${scores.overall ?? '—'}%  (❌ ${fails.length} not followed, ⚠️ ${warns.length} warnings)`)
for (const c of fails) console.log(`  ❌ ${c.id} ${c.title}${c.evidence[0] ? ` — ${c.evidence[0]}` : ''}`)
for (const u of usage.filter((x) => /relevant but not used|expected but not used/.test(x.status))) {
  console.log(`  ⚠️  ${u.category}: ${u.item} — ${u.status}`)
}
console.log(`Report: ${join(outDir, `${stem}.md`)}`)

const minAdherence = opt('--min-adherence')
if (minAdherence !== undefined && (scores.overall ?? 0) < Number(minAdherence)) {
  console.log(`Below required adherence ${minAdherence}%`)
  process.exit(1)
}
