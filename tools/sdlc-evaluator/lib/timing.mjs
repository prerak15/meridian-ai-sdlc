// Test-run timing: runs the same steps as scripts/verify.(ps1|sh), one by one, timing each and counting tests.
// Every run is appended to .copilot-eval/metrics/test-timings.jsonl so the report can show the trend.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FAIL, PASS, SKIP, runTimed } from './util.mjs'

export function verifySteps({ skipClient = false } = {}) {
  const steps = [
    { id: 'build', name: 'dotnet build (warnings are errors)', cmd: 'dotnet', args: ['build', 'Meridian.slnx', '--nologo', '-v', 'q'], gate: true },
    { id: 'dotnet-test', name: 'dotnet test (unit, integration, architecture)', cmd: 'dotnet', args: ['test', '--solution', 'Meridian.slnx', '--no-build'], needs: 'build' },
    { id: 'ef-pending', name: 'EF model has no pending changes', cmd: 'dotnet', args: ['ef', 'migrations', 'has-pending-model-changes', '-p', 'src/Meridian.Infrastructure', '-s', 'src/Meridian.Api', '--no-build'], needs: 'build' },
  ]
  if (!skipClient)
    steps.push(
      { id: 'client-typecheck', name: 'client typecheck', cmd: 'npm', args: ['--prefix', 'client', 'run', 'typecheck'] },
      { id: 'client-lint', name: 'client lint', cmd: 'npm', args: ['--prefix', 'client', 'run', 'lint'] },
      { id: 'client-format', name: 'client format check', cmd: 'npm', args: ['--prefix', 'client', 'run', 'format:check'] },
      { id: 'client-test', name: 'client tests (vitest)', cmd: 'npm', args: ['--prefix', 'client', 'test'] },
    )
  steps.push({ id: 'tooling-test', name: 'evaluator tooling tests (node --test)', cmd: process.execPath, args: ['--test', 'tools/copilot-evaluator/test/', 'tools/sdlc-evaluator/test/'] })
  return steps
}

/** Pulls test counts out of the runners' summaries (MTP, vitest, node:test). */
export function parseCounts(output) {
  const strip = output.replace(/\x1b\[[0-9;]*m/g, '')
  const last = (re) => {
    const all = [...strip.matchAll(re)]
    return all.length ? Number(all.at(-1)[1]) : null
  }
  // Microsoft.Testing.Platform summary
  const mtpPassed = last(/succeeded:\s*(\d+)/g)
  if (mtpPassed != null) return { passed: mtpPassed, failed: last(/failed:\s*(\d+)/g) ?? 0, skipped: last(/skipped:\s*(\d+)/g) ?? 0 }
  // vitest: "Tests  16 passed (16)" or "Tests  1 failed | 15 passed (16)"
  const vt = /Tests\s+(?:(\d+) failed\s*\|\s*)?(\d+) passed/.exec(strip)
  if (vt) return { passed: Number(vt[2]), failed: Number(vt[1] ?? 0), skipped: 0 }
  // node --test
  const np = last(/^[#ℹ]\s*pass\s+(\d+)/gm)
  if (np != null) return { passed: np, failed: last(/^[#ℹ]\s*fail\s+(\d+)/gm) ?? 0, skipped: last(/^[#ℹ]\s*skipped\s+(\d+)/gm) ?? 0 }
  return null
}

export async function runTimings(root, opts = {}) {
  const results = []
  const started = Date.now()
  for (const step of verifySteps(opts)) {
    const dep = step.needs && results.find((r) => r.id === step.needs)
    if (dep && dep.status !== PASS) {
      results.push({ ...step, status: SKIP, ms: null, counts: null, tail: `skipped: ${step.needs} failed` })
      continue
    }
    opts.onStep?.(step)
    const r = await runTimed(step.cmd, step.args, { cwd: root })
    const tail = r.output.replace(/\x1b\[[0-9;]*m/g, '').trim().split('\n').slice(-12).join('\n')
    results.push({ id: step.id, name: step.name, command: [step.cmd === process.execPath ? 'node' : step.cmd, ...step.args].join(' '), status: r.code === 0 ? PASS : FAIL, ms: r.ms, counts: parseCounts(r.output), tail })
  }
  const run = { ts: new Date(started).toISOString(), totalMs: results.reduce((s, r) => s + (r.ms ?? 0), 0), passed: results.every((r) => r.status === PASS), steps: results.map(({ id, ms, status, counts }) => ({ id, ms, status, counts })) }
  try {
    const dir = join(root, '.copilot-eval', 'metrics')
    mkdirSync(dir, { recursive: true })
    appendFileSync(join(dir, 'test-timings.jsonl'), JSON.stringify(run) + '\n')
  } catch {
    /* history is best effort */
  }
  return { results, run, history: readHistory(root) }
}

export function readHistory(root, limit = 20) {
  const file = join(root, '.copilot-eval', 'metrics', 'test-timings.jsonl')
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l)]
      } catch {
        return []
      }
    })
    .slice(-limit)
}
