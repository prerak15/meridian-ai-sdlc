// Open questions in intent.md, spec.md and plan.md, for question-gate.mjs and stop-gate.mjs (not a hook itself).
// A question is a numbered item at the start of a line ("1.", "2)", "Q3:", "C4.", "**C5.", "### 6.", "⚠7", "C8 —") in a
// "## Open questions" or "## Areas of concern" section. It is answered only when a line in its block reads
//   Answer (<name>, <yyyy-mm-dd>): <the engineer's words>
// with a person's name (not an AI), a date and real text, not a placeholder. "Decision: …", "Answer: …" or an answer
// without a name or date does not count. A line ending in "?" that is not a numbered question (a bullet before the
// first numbered one, or a new unindented line after a question's answer) counts as an open question too.
import { existsSync, readFileSync } from 'node:fs'

const SECTION = /^##\s+(open questions|areas of concern)\b/i
const SECTION_END = /^#{1,2}\s/
const ITEM = /^(?:#{3,4}\s+)?(\*\*)?(?:⚠\s*\d+[.):]?|(?:[A-Z]{1,2})?\d+(?:[.):]|(?=\s+[—–-]\s)))(?:\*\*)?\s+(?:[—–-]\s+)?(\S.*)$/
const ANSWER = /^\s*(?:[-*+]\s+)?(?:\*\*|__|_)?Answer\s*\(\s*([^,()]*?)\s*,\s*(\d{4}-\d{2}-\d{2})\s*\)\s*(?:\*\*|__|_)?\s*:(.*)$/i
// Lines that try to answer, whether or not in the form that counts.
const ANSWER_LIKE = /^\s*(?:[-*+]\s+)?(?:\*\*|__|_)?(?:Answer|Decision|Decided|Resolution|Resolved)\b/i
const PLACEHOLDER = /^(?:<[^>]*>|\.\.\.|…|tbd|todo|pending|none yet|\?|-|—)?$/i
const AI = /\b(claude|copilot|gpt|openai|anthropic|assistant|ai|llm|bot)\b|self[\s-]?(approv|answer|accept)/i

/** Lowercase letters and digits only, single-spaced: "Is **that** OK?" → "is that ok". */
export const words = (s) =>
  String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const clean = (s) => s.replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim()
const clip = (s) => (s.length > 160 ? `${s.slice(0, 157)}…` : s)

/** "Answer (<name>, <yyyy-mm-dd>): <text>" lines in `text` that count as answers: { who, date, text, key }. */
export function answerLines(text) {
  const out = []
  for (const line of String(text ?? '').split('\n')) {
    const m = ANSWER.exec(line)
    if (!m) continue
    const who = m[1].trim()
    const value = clean(m[3]).replace(/^["“']|["”']$/g, '').trim()
    if (!/\p{L}/u.test(who) || who.startsWith('<') || AI.test(who) || PLACEHOLDER.test(value)) continue
    out.push({ who, date: m[2], text: value, key: words(value) })
  }
  return out
}

/**
 * The open questions in an artifact's text: { label, key, why }. The label is what to ask, the key matches it in a
 * reply, and `why` says why it counts as open: no answer, an answer not in the form that counts, or a line the gate
 * cannot read as a numbered question.
 */
export function openQuestions(text) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n')
  const items = []
  const loose = []
  let inSection = false
  const asks = (line) => /\?\s*(?:\*\*|__|_)?\s*$/.test(line) && !ANSWER_LIKE.test(line)
  for (const line of lines) {
    if (SECTION.test(line)) {
      inSection = true
      continue
    }
    if (inSection && SECTION_END.test(line)) inSection = false
    if (!inSection) continue
    const m = ITEM.exec(line)
    if (m) {
      items.push({ boldBefore: Boolean(m[1]), first: m[2], body: [], answered: false })
      continue
    }
    const item = items.at(-1)
    // A question that is not numbered: before the first numbered one, or unindented after a question's answer.
    if (!item || (item.answered && /^\S/.test(line) && asks(line))) {
      if (asks(line)) loose.push(line.trim())
      continue
    }
    item.body.push(line)
    if (answerLines(line).length > 0) item.answered = true
  }

  const open = []
  for (const item of items) {
    // The question as written: its first line plus the indented lines that continue it (not bullets or answers).
    const more = []
    for (const line of item.body) {
      if (!/^\s+\S/.test(line) || /^\s*[-*+]\s/.test(line) || ANSWER_LIKE.test(line)) break
      more.push(line.trim())
    }
    const lead = [item.first, ...more].join(' ')
    // The title: the bold part ("**C1. Title.** detail"), else up to the first "?", else the first sentence.
    const bold = item.boldBefore ? /^(.*?)\*\*/.exec(lead) : /^\*\*(.+?)\*\*/.exec(lead)
    const sentence = /^.*?(?<!\b(?:e\.g|i\.e|etc|vs))\.(?=\s|$)/.exec(lead)?.[0]
    const label = clean(bold ? bold[1] : (/^.*?\?/.exec(lead)?.[0] ?? sentence ?? lead))
    if (PLACEHOLDER.test(label) || /^none\b/i.test(label)) continue
    if (item.answered) continue
    const tried = item.body.some((l) => ANSWER_LIKE.test(l))
    open.push({
      label: clip(label),
      key: words(label).split(' ').slice(0, 8).join(' '),
      why: tried ? 'its answer is not in the form "Answer (<name>, <yyyy-mm-dd>): <their words>"' : 'no answer',
    })
  }
  for (const line of loose) {
    const label = clean(line).replace(/^[-*+]\s+/, '')
    open.push({ label: clip(label), key: words(label).split(' ').slice(0, 8).join(' '), why: 'a question that is not numbered' })
  }
  return open
}

/** Unanswered questions in intent/<folder>/<kind>.md for each kind: { path, label, key, why }. */
export function unansweredIn(folder, kinds) {
  const out = []
  for (const kind of kinds) {
    const path = `intent/${folder}/${kind}.md`
    if (!existsSync(path)) continue
    for (const q of openQuestions(readFileSync(path, 'utf8'))) out.push({ path, ...q })
  }
  return out
}

/** How to fix a question that is open, for a block message. */
export const howToAnswer =
  'Ask the engineer each one, word for word, one or two at a time, in your reply, then end your turn and wait. Under ' +
  'each question record their reply as "Answer (<their name>, <yyyy-mm-dd>): <their exact words>", and when they ' +
  'pick an option ("go with your recommendations"), add " → <that option, copied from the question>". Never answer or ' +
  'decide one yourself, even with a recommendation: put your recommendation in the question. A line the gate cannot ' +
  'read: number each question at the start of a line (1., 2. … or C1., C2. …) with its answer indented under it, or ' +
  'write "None".'

/**
 * What the engineer typed in this chat: their messages and their AskUserQuestion answers, from the transcript, when the
 * host passes one. Skill text, compaction summaries, system reminders and other tool results are not theirs.
 * null when there is no transcript this can read. On Copilot the prompt log (lib.mjs engineerPrompts) is the source.
 */
export function engineerWords(event) {
  const path = event.transcript_path ?? event.transcriptPath
  if (!path || !existsSync(path)) return null
  let lines
  try {
    lines = readFileSync(path, 'utf8').split('\n')
  } catch {
    return null
  }
  const asks = new Set()
  const said = []
  for (const line of lines) {
    let entry
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    const msg = entry?.message ?? entry
    const role = entry?.type ?? msg?.role
    const parts = Array.isArray(msg?.content) ? msg.content : [{ type: 'text', text: typeof msg?.content === 'string' ? msg.content : '' }]
    if (role === 'assistant') {
      for (const p of parts) if (p?.type === 'tool_use' && /^AskUserQuestion$/i.test(p.name ?? '')) asks.add(p.id)
      continue
    }
    if (role !== 'user' || entry.isMeta || entry.isCompactSummary || entry.isSidechain) continue
    for (const p of parts) {
      if (p?.type === 'text' && p.text) said.push(p.text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ' '))
      if (p?.type !== 'tool_result' || !asks.has(p.tool_use_id)) continue
      const result = entry.toolUseResult
      if (result?.answers && typeof result.answers === 'object') {
        said.push(...Object.values(result.answers).map(String))
        for (const a of Object.values(result.annotations ?? {})) if (a?.notes) said.push(String(a.notes))
      } else {
        const text = typeof p.content === 'string' ? p.content : (p.content ?? []).map((c) => c?.text ?? '').join('\n')
        for (const m of text.matchAll(/"((?:[^"\\]|\\.)*)"="((?:[^"\\]|\\.)*)"/g)) said.push(m[2])
      }
    }
  }
  return said.length > 0 ? said : null
}

/** True when `answer` appears, as whole words, in something the engineer said. */
export function saidBy(said, answer) {
  const key = words(answer)
  return key !== '' && said.some((s) => ` ${words(s)} `.includes(` ${key} `))
}
