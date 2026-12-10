// Stage 4/5 · Subagent verdict contract and record. A subagent's turn ending IS its return to the caller, so the
// verifier and reviewer must end with a verdict line, never "still running, I'll wait for a notification":
//   VERDICT: PASS | VERDICT: FAIL — <why> | VERDICT: BLOCKED — <why>
// The last verdict line counts. A verifier PASS must be backed by .copilot-eval/verify/last.json: a PASSED run on
// exactly the content there is now. The gate blocks at most twice per subagent run; after that it returns the reply
// to the caller with "VERDICT: BLOCKED — …" appended (modifiedResponse), so an unbacked PASS never arrives as a PASS.
// If the gate itself fails on a verifier or reviewer reply, the reply arrives marked BLOCKED the same way.
// Every final reply is appended, with its time, HEAD and the verify result, to intent/<ID>-<slug>/verification.md or
// review.md (the branch's change folder), so the findings join the audit trail. Only this hook writes those files.
import { appendFileSync, existsSync } from 'node:fs'
import { allow, block, bumpCounter, changeFolder, git, hashOf, lastAssistantText, readEvent, record, verifyState } from './lib.mjs'

let kind = null
let text = null
try {
  check()
} catch (err) {
  record('verdict-gate', 'error', String(err?.stack ?? err).slice(0, 1000))
  if (!kind) allow() // not a verifier or reviewer reply, or the event could not be read at all
  const marked = `${text ?? ''}\n\nVERDICT: BLOCKED — verdict-gate could not check this reply (${String(err?.message ?? err).split('\n')[0]}).`
  process.stdout.write(JSON.stringify({ modifiedResponse: marked }))
  process.exit(0)
}

/** Appends the reply to the change folder's record. */
function keep(reply, verdict, v) {
  const folder = changeFolder()
  if (!folder) return
  const file = `intent/${folder}/${kind === 'verifier' ? 'verification' : 'review'}.md`
  const verify = v?.last
    ? `${v.last.result}, started ${v.last.startedAt}${v.fresh ? ', on the current content' : ', not on the current content'} · fingerprint ${v.last.fingerprint || 'none'}`
    : 'no run recorded'
  const title = existsSync(file)
    ? ''
    : `# ${kind === 'verifier' ? 'Verification' : 'Review'} record: ${folder}\n\nWritten by the verdict-gate hook: each final reply of the ${kind} subagent, newest last. Nobody edits this file; the engineer commits it with the change.\n`
  try {
    appendFileSync(file, `${title}\n## ${new Date().toISOString()} · VERDICT: ${verdict}\nHEAD ${git('rev-parse', '--short', 'HEAD')} · verify: ${verify}\n\n${reply}\n`)
  } catch {
    record('verdict-gate', 'error', `could not write ${file}`)
  }
}

function check() {
  const { event, sessionId } = readEvent()
  // Copilot's subagentStop sends agentName (and agentType "custom"); Claude-format events send agent_type.
  const names = [event.agentName, event.agent_name, event.agentDisplayName, event.agent_type, event.agentType, event.subagent_type, event.subagentType]
  const agent = names.map((n) => String(n ?? '').toLowerCase()).find((n) => /\b(verifier|reviewer)\b/.test(n))
  if (!agent) allow()
  kind = agent.includes('verifier') ? 'verifier' : 'reviewer'
  if (process.env.MERIDIAN_HOOK_TEST_CRASH === 'verdict-gate') throw new Error('test crash') // the hook tests' crash case

  text = lastAssistantText(event)
  const v = verifyState()
  if (text === null) {
    record('verdict-gate', 'verdict', `${kind}: the host passed no final reply; the caller must check the verdict`)
    keep('(The host passed no final reply to the hook.)', 'UNKNOWN', v)
    allow()
  }

  const verdict = [...text.matchAll(/^\W*VERDICT:\s*(PASS|FAIL|BLOCKED)\b/gim)].at(-1)?.[1]?.toUpperCase()
  let problem = null
  if (!verdict) {
    problem =
      `The ${kind} must end with a verdict line: "VERDICT: PASS", "VERDICT: FAIL — <why>" or "VERDICT: BLOCKED — <why>". ` +
      'Ending your turn returns to the caller, so you cannot wait for a background command or a notification. ' +
      'Run what is left in the foreground now and finish with the verdict, or report VERDICT: BLOCKED with what stopped you.'
  } else if (kind === 'verifier' && verdict === 'PASS' && !v.fresh) {
    problem =
      `VERDICT: PASS is not backed by .copilot-eval/verify/last.json (${v.last ? `${v.last.result}, started ${v.last.startedAt}` : 'no run recorded'}` +
      `${v.last?.result === 'PASSED' ? '; the files changed since that run' : ''}). Run the verify script in the foreground and report what last.json says.`
  }

  if (problem) {
    const run = `${sessionId}|${event.agentId ?? event.agent_id ?? ''}|${kind}`
    if (bumpCounter('verdict-gate-state', hashOf(run)) <= 2) block('verdict-gate', 'subagentStop', problem)
    // Out of retries: the caller gets the reply marked BLOCKED, never an unbacked or missing verdict.
    const marked = `${text}\n\nVERDICT: BLOCKED — verdict-gate: ${problem.split('. ')[0]}.`
    record('verdict-gate', 'verdict', `${kind}: BLOCKED by the gate (${problem.split('. ')[0]})`)
    keep(marked, 'BLOCKED', v)
    process.stdout.write(JSON.stringify({ modifiedResponse: marked }))
    process.exit(0)
  }
  record('verdict-gate', 'verdict', `${kind}: VERDICT ${verdict}`)
  keep(text, verdict, v)
  allow()
}
