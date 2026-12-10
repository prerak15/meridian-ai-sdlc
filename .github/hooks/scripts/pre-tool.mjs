// PreToolUse runner: runs every guardrail in ONE Node process per tool call instead of one process per hook.
// On Windows each Node start (plus antivirus scanning) costs a few hundred milliseconds, and an agent session makes
// hundreds of tool calls. Each hook file still works on its own.
// The first deny wins and ends the process exactly as the hook would on its own. A guard that crashes denies the tool
// call: a guard that could not run has checked nothing (Copilot treats a crashing preToolUse hook the same way).
// Every deny and error is logged with a timestamp in .copilot-eval/logs/hook-decisions.jsonl.
import { ALLOW, allow, deny, git, isCommand, isFileEdit, readEvent, record } from './lib.mjs'

// tool-gate runs for every tool; the rest act only on file edits or commands.
const FIRST = ['tool-gate']
const HOOKS = ['protect-paths', 'no-credentials', 'protect-tests', 'approval-gate', 'question-gate', 'plan-sync', 'push-gate', 'git-gate']

const refuse = (hook, err) => {
  globalThis.__hookChain = false
  record(hook, 'error', String(err?.stack ?? err).slice(0, 1000))
  deny(hook, `This guard could not run (${String(err?.message ?? err).split('\n')[0]}), so the tool call is refused: a guard that cannot run has checked nothing. Tell the engineer; do not look for another way to do this.`)
}

let e
try {
  e = readEvent()
} catch (err) {
  refuse('pre-tool', err)
}

globalThis.__hookChain = true
async function run(name) {
  try {
    // The hook tests make a guard crash on purpose to check that a crash refuses the tool call.
    if (process.env.MERIDIAN_HOOK_TEST_CRASH === name) throw new Error('test crash')
    await import(`./${name}.mjs`)
  } catch (err) {
    if (err !== ALLOW) refuse(name, err)
  }
}
for (const name of FIRST) await run(name)
// Fast path: reads and searches skip the remaining guards and their git calls.
if (isFileEdit(e) || isCommand(e)) {
  // The guards read the branch, the last commit and the changed files from git: without git they check nothing.
  if (git('rev-parse', '--show-toplevel') === '') {
    globalThis.__hookChain = false
    deny('pre-tool', 'git is not available to the hooks, or this folder is not a git repository, so the guards cannot check this change. Stop and tell the engineer.')
  }
  for (const name of HOOKS) await run(name)
}
globalThis.__hookChain = false
allow()
