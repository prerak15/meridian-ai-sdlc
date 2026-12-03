// PreToolUse runner: runs every guardrail in ONE Node process per tool call instead of one process per hook.
// On Windows each Node start (plus antivirus scanning) costs a few hundred milliseconds, and an agent session makes
// hundreds of tool calls. Each hook file still works on its own (the SDLC evaluator tests them one by one).
// The first deny wins and ends the process exactly as the hook would on its own; a hook that crashes is logged and
// skipped (fail open, as a crashing standalone hook would be).
import { ALLOW, allow, record } from './lib.mjs'

const HOOKS = ['protect-paths', 'no-credentials', 'protect-tests', 'approval-gate', 'plan-sync', 'push-gate']

globalThis.__hookChain = true
for (const name of HOOKS) {
  try {
    await import(`./${name}.mjs`)
  } catch (err) {
    if (err !== ALLOW) record(name, 'error', String(err?.stack ?? err).slice(0, 500))
  }
}
globalThis.__hookChain = false
allow()
