// userPromptSubmitted · Logs what the engineer types into the chat, so the hooks can tell the engineer's words from
// the agent's: question-gate accepts a recorded "Answer (<name>, <date>): …" only if the engineer typed those words,
// and stop-gate finds code the agent committed in this chat (each entry keeps the HEAD it was typed at).
// The log, .copilot-eval/logs/prompts.jsonl, stays on this machine (git-ignored) and keeps seven days of
// { ts, sessionId, head, prompt }. It never blocks a prompt (Copilot drops this hook's output anyway).
import { logPrompt, readEvent } from './lib.mjs'

try {
  const { event, sessionId } = readEvent()
  const prompt = event.prompt ?? event.userPrompt ?? event.user_prompt
  if (typeof prompt === 'string' && prompt.trim() !== '') logPrompt(sessionId, prompt)
} catch {
  /* never fail the engineer's prompt */
}
process.stdout.write('{}')
process.exit(0)
