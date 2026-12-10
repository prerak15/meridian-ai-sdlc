// Stages 1–3 · Open questions are the engineer's to answer, and the next stage waits for their answers.
//   1. spec.md cannot be written while intent.md has an open question; plan.md not while intent.md or spec.md (its
//      areas of concern included) has one; code (src/, client/src/, tests/) not while any of the three has, whether it
//      changes through the edit tools or is moved, deleted or generated from the terminal. A question section the gate
//      cannot read counts as open (open-questions.mjs describes the format).
//   2. An answer the agent records ("Answer (<name>, <yyyy-mm-dd>): …") must be words the engineer typed in this chat:
//      the prompts the userPromptSubmitted hook logs (prompt-log.mjs), or the transcript where a host passes one.
//      With no record of what the engineer typed, the agent cannot record an answer at all; the engineer writes it.
//      An answer may name the option it chooses after an arrow ("go with your recommendations → show them greyed out"):
//      the words before the arrow are checked as above, the option after it must be written in the file's questions.
//   3. Answers are recorded with the file-edit tools, not from a terminal, so rule 2 can check them.
import { existsSync, readFileSync } from 'node:fs'
import { allow, changeFolder, CODE, deny, engineerPrompts, git, isCommand, isFileEdit, readEvent, relativePath, terminalWrites, withReach } from './lib.mjs'
import { answerLines, engineerWords, howToAnswer, saidBy, unansweredIn, words } from './open-questions.mjs'

const ARTIFACT = /^intent\/([^/]+)\/(intent|spec|plan)\.md$/i
const BEFORE = { spec: ['intent'], plan: ['intent', 'spec'], code: ['intent', 'spec', 'plan'] }
const GENERATES = /\bdotnet\s+(?:ef\s+migrations\s+(?:add|remove)|new)\b/i

const ask = (what, open) =>
  `${what}: ${open.length} open question(s) have no answer from the engineer yet:\n` +
  open.map((q) => `  - ${q.path}: ${q.label} (${q.why})`).join('\n') +
  `\n${howToAnswer} Then continue.`

function requireAnswered(what) {
  const folder = changeFolder()
  if (!folder) return // approval-gate already refuses code on a branch with no change folder
  const open = unansweredIn(folder, BEFORE.code)
  if (open.length > 0) deny('question-gate', ask(what, open))
}

const e = readEvent()

if (isFileEdit(e)) {
  for (const path of withReach(e.filePaths.map(relativePath))) {
    const artifact = ARTIFACT.exec(path)
    if (artifact) {
      const [, folder] = artifact
      const kind = artifact[2].toLowerCase()
      // 1. The earlier stages' questions are answered first.
      const open = BEFORE[kind] ? unansweredIn(folder, BEFORE[kind]) : []
      if (open.length > 0) deny('question-gate', ask(`${kind}.md cannot be written yet`, open))
      // 2. Every answer this edit adds is something the engineer typed. Answers already in the file or in the last
      //    commit are the engineer's or were checked when they were written.
      const existing = new Set([...answerLines(existsSync(path) ? readFileSync(path, 'utf8') : ''), ...answerLines(git('show', `HEAD:${path}`))].map((a) => a.key))
      const added = answerLines(e.content).filter((a) => !existing.has(a.key))
      if (added.length > 0) {
        const said = [...(engineerWords(e.event) ?? []), ...engineerPrompts(e.sessionId)]
        if (said.length === 0) {
          deny(
            'question-gate',
            `${path}: there is no record of what the engineer typed in this chat (.copilot-eval/logs/prompts.jsonl, which the ` +
              'userPromptSubmitted hook writes), so an answer cannot be checked against their words. Do not record it: ask the ' +
              'engineer to write the Answer line into the file themselves, and tell them the prompt log is missing.',
          )
        }
        // The questions as written (the file and this edit, without their answer lines), for the option after an arrow.
        const asked = ` ${words([existsSync(path) ? readFileSync(path, 'utf8') : '', e.content].join('\n').split('\n').filter((l) => !/^\s*(?:[-*+]\s+)?(?:\*\*|__|_)?Answer\b/i.test(l)).join('\n'))} `
        const fits = (a) => {
          const [typed, ...rest] = a.text.split(/\s*(?:→|->)\s*/)
          const chosen = rest.join(' ')
          return saidBy(said, typed) && (chosen === '' || (words(chosen) !== '' && asked.includes(` ${words(chosen)} `)))
        }
        const notSaid = added.filter((a) => !fits(a))
        if (notSaid.length > 0) {
          deny(
            'question-gate',
            `${path}: ${notSaid.map((a) => `"${a.text}"`).join(', ')} is not what the engineer typed in this chat. Record ` +
              'the engineer\'s exact words after "Answer (<name>, <yyyy-mm-dd>):", and after " → " the option they chose, ' +
              'copied word for word from the question. If they have not answered yet, ask them now and wait; never write ' +
              'an answer for them.',
          )
        }
      }
      continue
    }
    if (CODE.test(path)) requireAnswered(`${path} cannot change yet`)
  }
}

if (isCommand(e)) {
  const c = e.command
  // 3. Answers written from a terminal (Set-Content, -replace, sed -i, echo >> …) would skip rule 2.
  const touchesArtifacts = /(?:^|[\s'"(=,])(?:\.[\\/])?intent[\\/][^\s'"]*(?:intent|spec|plan)\.md/i.test(c)
  const withoutDiscards = c.replace(/[\d*]?>>?\s*(?:\/dev\/null|\$null|nul|&\d)(?![\w./\\:])/gi, ' ')
  const writes = /Set-Content|Add-Content|Out-File|Copy-Item|Move-Item|-replace|\bsed\b|\bperl\b|\bawk\b|\btee\b|>|WriteAll|\bnode\b|\bpython/i.test(withoutDiscards)
  if (!/^\s*git\s/i.test(c) && touchesArtifacts && writes && /\b(Answer|Decision)\b/i.test(c)) {
    deny('question-gate', "Record answers to open questions with the file-edit tools, not from a terminal, so the question-gate can check they are the engineer's words.")
  }
  // 1. Code moved, deleted or generated from the terminal waits for the answers too.
  const w = terminalWrites(c)
  const code = w.paths.filter((p) => CODE.test(p))
  if ((code.length > 0 && w.structural) || GENERATES.test(c)) requireAnswered(`${code.join(', ') || 'Generating code'} cannot change yet`)
}
allow()
