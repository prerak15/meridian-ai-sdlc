// Stage 4 · Completion gate on agentStop. The agent may not end its turn
//   - with code changes of this chat that the one-command check has not passed: uncommitted changes, and code
//     committed during this chat (since its first prompt in the prompt log), unless the last verify run PASSED on
//     exactly the content there is now (the fingerprint in .copilot-eval/verify/last.json, written by verify.ps1);
//   - silently, where the host passes the final message;
//   - while an intent/spec/plan of the change has an open question its final message does not ask, where the host
//     passes the final message or a transcript this can read (question-gate holds the next stage either way).
// The verdict comes from last.json, not from the model's reading of a terminal. The gate blocks at most twice for the
// same state, then lets the turn end and logs it (Copilot itself ends a turn after 8 blocks in a row); the agent must
// then say plainly that verification is not green. If the gate itself fails, it blocks the same way (a gate that could
// not check the turn has not passed it): Copilot would otherwise let the turn end.
import { allow, block, bumpCounter, changeFolder, committedCode, git, hashOf, lastAssistantText, readEvent, record, sessionStartHead, uncommittedCode, verifyCommand, verifyState } from './lib.mjs'
import { unansweredIn, words } from './open-questions.mjs'

let sessionId = ''
try {
  check()
} catch (err) {
  record('stop-gate', 'error', String(err?.stack ?? err).slice(0, 1000))
  const reason =
    `The stop-gate could not check this turn (${String(err?.message ?? err).split('\n')[0]}). Run \`${verifyCommand()}\` in the ` +
    'foreground, read .copilot-eval/verify/last.json, and tell the engineer that the stop-gate failed and what last.json says.'
  if (bumpCounter('stop-gate-state', hashOf(`error|${sessionId}|${reason}`)) > 2) {
    record('stop-gate', 'allow-after-retries', reason)
    allow()
  }
  block('stop-gate', 'Stop', reason)
}

function check() {
  const parsed = readEvent()
  const event = parsed.event
  sessionId = parsed.sessionId
  if (process.env.MERIDIAN_HOOK_TEST_CRASH === 'stop-gate') throw new Error('test crash') // the hook tests' crash case
  const reasons = []

  // A turn that ends with only reasoning (no message) looks finished to the host but leaves the engineer waiting.
  const said = event.last_assistant_message ?? event.lastAssistantMessage
  if (typeof said === 'string' && said.trim() === '') {
    reasons.push('Your turn is ending without a message to the engineer. Either continue the work now (make the next tool call), or end with a message that says what is done, what is left and what you need from them.')
  }

  // Open questions are asked, not left in a file. The change folder is the branch's, plus any folder with an
  // uncommitted intent/spec/plan (a draft written before the branch exists).
  const folders = new Set(
    [changeFolder(), ...git('status', '--porcelain=v1', '-uall', '--', 'intent').split('\n').map((l) => /intent\/([^/]+)\/(?:intent|spec|plan)\.md/.exec(l)?.[1])]
      .filter(Boolean),
  )
  const open = [...folders].flatMap((f) => unansweredIn(f, ['intent', 'spec', 'plan'])).filter((q) => q.key !== '')
  if (open.length > 0) {
    const text = lastAssistantText(event)
    const asked = text === null ? null : ` ${words(text)} `
    const notAsked = asked === null ? [] : open.filter((q) => !asked.includes(` ${q.key} `))
    if (notAsked.length > 0) {
      reasons.push(
        `${notAsked.length} open question(s) have no answer from the engineer and your message does not ask them:\n` +
          notAsked.map((q) => `  - ${q.path}: ${q.label} (${q.why})`).join('\n') +
          '\nAsk them now, word for word, in your final message, and record each reply under its question as ' +
          '"Answer (<their name>, <yyyy-mm-dd>): <their exact words>". Do not answer them yourself and do not start the ' +
          'next stage until they are answered.',
      )
    }
  }

  // Code this chat changed: uncommitted, or committed since the chat began.
  const uncommitted = uncommittedCode()
  const committed = committedCode(sessionStartHead(sessionId))
  const pending = [...new Set([...uncommitted, ...committed])]
  const v = pending.length > 0 ? verifyState() : null
  if (v && !v.fresh) {
    const last = v.last
    const why =
      last?.result === 'RUNNING'
        ? `a verify run (pid ${last.pid}) is still running. Do not end your turn to "wait for a notification": nothing will wake you. Read .copilot-eval/verify/last.json until it shows PASSED or FAILED`
        : !last
          ? 'verify has never run in this checkout'
          : last.result !== 'PASSED'
            ? `the last verify run ${last.result}${last.failedStep ? ` at '${last.failedStep}'` : ''} (log: ${last.log})`
            : last.skipClient
              ? 'the last passing verify run skipped the client checks (-SkipClient)'
              : !last.fingerprint
                ? 'the last passing verify run did not record what it checked (no fingerprint)'
                : `the files changed after the last passing verify run (started ${last.startedAt}), so it did not check what is there now`
    reasons.push(
      `${pending.length} code file(s) changed in this chat (${uncommitted.length} uncommitted, ${committed.length} committed) and ${why}. ` +
        `Run \`${verifyCommand()}\` in the foreground (not async, not background), then read .copilot-eval/verify/last.json; ` +
        'fix the code until it says PASSED. If you are stopping on purpose (an approval gate, or a question only the ' +
        'engineer can answer), end with a message that says verification is not green and why.',
    )
  }

  if (reasons.length === 0) allow()

  // Loop guard: at most two blocks for the same state (same chat, same files, same verify run, same reasons).
  const key = hashOf(`${sessionId}|${v?.fingerprint ?? ''}|${v?.last?.startedAt ?? ''}|${reasons.join('\n')}`)
  if (bumpCounter('stop-gate-state', key) > 2) {
    record('stop-gate', 'allow-after-retries', reasons.join(' | '))
    allow()
  }
  block('stop-gate', 'Stop', reasons.join('\n'))
}
