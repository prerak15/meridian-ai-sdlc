#!/usr/bin/env node
// Copilot hook that records every agent event for the evaluator. Registered in .github/hooks/copilot-evaluator.json.
// Usage (by Copilot): node tools/copilot-evaluator/hook-logger.mjs <eventName>   (event JSON on stdin)
// Writes .copilot-eval/logs/session-<sessionId>.jsonl. Never blocks, never fails the agent. Local only.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const MAX_STRING = 4000
const trim = (value) => {
  if (typeof value === 'string') return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…[+${value.length - MAX_STRING} chars]` : value
  if (Array.isArray(value)) return value.map(trim)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trim(v)]))
  return value
}

try {
  const eventName = process.argv[2] ?? 'unknown'
  let raw = ''
  try {
    raw = readFileSync(0, 'utf8')
  } catch {
    /* no stdin */
  }
  let payload
  try {
    payload = raw ? JSON.parse(raw) : {}
  } catch {
    payload = { raw }
  }
  const sessionId = String(payload.sessionId ?? payload.session_id ?? payload.conversationId ?? 'unknown').replace(/[^\w.-]/g, '_')
  const dir = join(process.cwd(), '.copilot-eval', 'logs')
  mkdirSync(dir, { recursive: true })
  appendFileSync(join(dir, `session-${sessionId}.jsonl`), JSON.stringify({ ts: new Date().toISOString(), event: eventName, payload: trim(payload) }) + '\n')
} catch {
  /* logging must never interfere with the agent */
}
process.stdout.write('{}')
process.exit(0)
