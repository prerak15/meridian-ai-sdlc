// Stage 4 · Completion gate on agentStop (Stop). The agent may not end its turn with uncommitted code changes that the
// one-command check has not passed since the last edit, may not end a turn silently, and may not end it while an
// intent/spec/plan of the change has an open question that its final message does not ask (Stages 1–3). The verdict comes from
// .copilot-eval/verify/last.json (written by scripts/verify.*), not from the model's reading of a terminal.
// To avoid trapping the agent, the gate blocks at most twice for the same state; after that it lets the turn end
// (the agent must then say plainly that verification is not green).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { allow, block, changeFolder, git, lastAssistantText, readEvent, record, repoRoot, verifyCommand, verifyState } from './lib.mjs'
import { unansweredIn, words } from './open-questions.mjs'

const { event } = readEvent()
if (event.stop_hook_active === true || event.stopHookActive === true) allow()

const reasons = []

// A turn that ends with only reasoning (no message) looks finished to the host but leaves the engineer waiting.
const said = event.last_assistant_message ?? event.lastAssistantMessage
if (typeof said === 'string' && said.trim() === '') {
  reasons.push('Your turn is ending without a message to the engineer. Either continue the work now (make the next tool call), or end with a message that says what is done, what is left and what you need from them.')
}

// Open questions are asked, not left in a file. The change folder is the branch's, plus any folder with an
// uncommitted intent/spec/plan (a draft written before the branch exists). question-gate holds the next stage until
// they are answered; this makes sure the engineer is asked.
const folders = new Set(
  [changeFolder(), ...git('status', '--porcelain=v1', '-uall', '--', 'intent').split('\n').map((l) => /intent\/([^/]+)\/(?:intent|spec|plan)\.md/.exec(l)?.[1])]
    .filter((f) => f && f !== '_templates'),
)
const open = [...folders].flatMap((f) => unansweredIn(f, ['intent', 'spec', 'plan'])).filter((q) => q.key !== '')
if (open.length > 0) {
  const text = lastAssistantText(event)
  const asked = text === null ? null : ` ${words(text)} `
  const notAsked = asked === null ? [] : open.filter((q) => !asked.includes(` ${q.key} `))
  if (notAsked.length > 0) {
    reasons.push(
      `${notAsked.length} open question(s) have no answer from the engineer and your message does not ask them:\n` +
        notAsked.map((q) => `  - ${q.path}: ${q.label}`).join('\n') +
        '\nAsk them now, word for word (AskUserQuestion in Claude Code, or in your final message), and record each reply ' +
        'under its question as "Answer (<their name>, <yyyy-mm-dd>): <their exact words>". Do not answer them yourself and ' +
        'do not start the next stage until they are answered.',
    )
  }
}

const v = verifyState()
if (v.changed.length > 0 && !v.fresh) {
  const verify = verifyCommand()
  const why =
    v.last?.result === 'RUNNING'
      ? `a verify run (pid ${v.last.pid}) is still running. Do not end your turn to "wait for a notification": nothing will wake you. Read .copilot-eval/verify/last.json until it shows PASSED or FAILED`
      : !v.last
        ? 'verify has never run in this checkout'
        : v.last.result !== 'PASSED'
          ? `the last verify run ${v.last.result}${v.last.failedStep ? ` at '${v.last.failedStep}'` : ''} (log: ${v.last.log})`
          : `code changed after the last passing verify run (${v.last.startedAt})`
  reasons.push(
    `${v.changed.length} uncommitted code file(s) changed and ${why}. Run \`${verify}\` in the foreground (not async, not background), ` +
      'then read .copilot-eval/verify/last.json; fix the code until it says PASSED. If you are stopping on purpose (an approval gate, ' +
      'or a question only the engineer can answer), end with a message that says verification is not green and why.',
  )
}

if (reasons.length === 0) allow()

// Loop guard: hosts that do not send stop_hook_active still get at most two blocks for the same state.
const dir = join(repoRoot(), '.copilot-eval', 'logs')
const stateFile = join(dir, 'stop-gate-state.json')
const key = `${event.session_id ?? event.sessionId ?? 'session'}|${v.newestChange}|${v.last?.startedAt ?? ''}|${reasons.length}|${open.length}`
let state = {}
try {
  state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {}
} catch {
  state = {}
}
const count = state.key === key ? state.count : 0
if (count >= 2) {
  record('stop-gate', 'allow-after-retries', reasons.join(' | '))
  allow()
}
try {
  mkdirSync(dir, { recursive: true })
  writeFileSync(stateFile, JSON.stringify({ key, count: count + 1 }))
} catch {
  /* logging must never fail the agent */
}
block('stop-gate', 'Stop', reasons.join('\n'))
