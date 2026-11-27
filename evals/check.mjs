#!/usr/bin/env node
// Runs the deterministic checks for one eval task: node evals/check.mjs evals/tasks/<id>.json
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const file = process.argv[2]
if (!file) {
  console.error('usage: node evals/check.mjs evals/tasks/<id>.json')
  process.exit(2)
}
const task = JSON.parse(readFileSync(file, 'utf8'))
let failed = 0

for (const check of task.checks) {
  try {
    execSync(check.run, { stdio: 'pipe', encoding: 'utf8' })
    console.log(`PASS  ${check.name}`)
  } catch (err) {
    failed++
    console.log(`FAIL  ${check.name}\n      ${String(err.stdout ?? '').split('\n').slice(-5).join('\n      ')}`)
  }
}

let diff = ''
try {
  diff = execSync('git diff main', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
} catch {
  /* no main branch locally */
}
for (const pattern of task.forbidden ?? []) {
  if (new RegExp(pattern, 'm').test(diff)) {
    failed++
    console.log(`FAIL  forbidden pattern in diff: ${pattern}`)
  }
}

console.log(`\n${task.id}: ${failed === 0 ? 'PASSED' : `FAILED (${failed})`}`)
process.exit(failed === 0 ? 0 : 1)
