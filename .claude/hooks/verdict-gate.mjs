// Stage 4/5 · Subagent verdict contract. A subagent's turn ending IS its return to the caller, so the verifier and
// reviewer must end with a verdict line, never "still running, I'll wait for a notification":
//   VERDICT: PASS | VERDICT: FAIL — <why> | VERDICT: BLOCKED — <why>
// A verifier PASS must also be backed by a fresh passing run in .copilot-eval/verify/last.json.
import { allow, block, lastAssistantText, readEvent, record, verifyState } from './lib.mjs'

const { event } = readEvent()
if (event.stop_hook_active === true || event.stopHookActive === true) allow()

const agent = String(event.agent_type ?? event.agentType ?? event.subagent_type ?? event.subagentType ?? event.agent_name ?? event.agentName ?? '').toLowerCase()
if (!/\b(verifier|reviewer)\b/.test(agent)) allow()

const text = lastAssistantText(event)
if (text === null) {
  record('verdict-gate', 'unknown', `${agent}: host passed no final message; the orchestrator must check the verdict`)
  allow()
}

const verdict = /^\W*VERDICT:\s*(PASS|FAIL|BLOCKED)\b/im.exec(text)?.[1]?.toUpperCase()
if (!verdict) {
  block(
    'verdict-gate',
    'SubagentStop',
    `The ${agent} must end with a verdict line: "VERDICT: PASS", "VERDICT: FAIL — <why>" or "VERDICT: BLOCKED — <why>". ` +
      'Ending your turn returns to the caller, so you cannot wait for a background command or a notification. ' +
      'Run what is left in the foreground now and finish with the verdict, or report VERDICT: BLOCKED with what stopped you.',
  )
}

if (agent.includes('verifier') && verdict === 'PASS') {
  const v = verifyState()
  if (!v.fresh) {
    block(
      'verdict-gate',
      'SubagentStop',
      `VERDICT: PASS is not backed by .copilot-eval/verify/last.json (${v.last ? `${v.last.result}, started ${v.last.startedAt}` : 'no run recorded'}` +
        `${v.changed.length ? `; ${v.changed.length} code file(s) changed since` : ''}). Run the verify script in the foreground and report what last.json says.`,
    )
  }
}
record('verdict-gate', 'allow', `${agent}: VERDICT ${verdict}`)
allow()
