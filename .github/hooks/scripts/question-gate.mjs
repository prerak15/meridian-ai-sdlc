// Stages 1–3 · Open questions are the engineer's to answer, and the next stage waits for their answers.
//   1. spec.md cannot be written while intent.md has an unanswered open question; plan.md not while intent.md or
//      spec.md (its areas of concern included) has one; code (src/, client/src/, tests/) not while any of the three has.
//   2. An answer the agent records ("Answer (<name>, <yyyy-mm-dd>): …") must be the engineer's own words from this chat:
//      a message they typed or their AskUserQuestion reply. Checked where the host passes a transcript (Claude Code does).
//   3. Answers are recorded with the file-edit tools, not from a terminal, so rule 2 can check them.
// The question format is described in open-questions.mjs.
import { existsSync, readFileSync } from 'node:fs'
import { allow, changeFolder, deny, isCommand, isFileEdit, readEvent, relativePath } from './lib.mjs'
import { answerLines, engineerWords, saidBy, unansweredIn } from './open-questions.mjs'

const ARTIFACT = /^intent\/([^/]+)\/(intent|spec|plan)\.md$/
const CODE = /^(src|client\/src|tests)\//
const BEFORE = { spec: ['intent'], plan: ['intent', 'spec'], code: ['intent', 'spec', 'plan'] }

const ask = (what, open) =>
  `${what}: ${open.length} open question(s) have no answer from the engineer yet:\n` +
  open.map((q) => `  - ${q.path}: ${q.label}`).join('\n') +
  '\nAsk the engineer these now, word for word, one or two at a time (Claude Code: the AskUserQuestion tool; Copilot: ' +
  'in your reply, then end your turn and wait). Under each question record their reply as ' +
  '"Answer (<their name>, <yyyy-mm-dd>): <their exact words>". Never answer or decide one yourself, even with a ' +
  'recommendation: put your recommendation in the question. If they tell you to decide, record those words. Then continue.'

const e = readEvent()

if (isFileEdit(e)) {
  for (const path of e.filePaths.map(relativePath)) {
    const artifact = ARTIFACT.exec(path)
    if (artifact && artifact[1] !== '_templates') {
      const [, folder, kind] = artifact
      // 1. The earlier stages' questions are answered first.
      const open = BEFORE[kind] ? unansweredIn(folder, BEFORE[kind]) : []
      if (open.length > 0) deny('question-gate', ask(`${kind}.md cannot be written yet`, open))
      // 2. Every answer this edit adds is something the engineer said in this chat.
      const existing = new Set(answerLines(existsSync(path) ? readFileSync(path, 'utf8') : '').map((a) => a.key))
      const added = answerLines(e.content).filter((a) => !existing.has(a.key))
      const said = added.length > 0 ? engineerWords(e.event) : null
      const notSaid = said ? added.filter((a) => !saidBy(said, a.text)) : []
      if (notSaid.length > 0) {
        deny(
          'question-gate',
          `${path}: ${notSaid.map((a) => `"${a.text}"`).join(', ')} is not what the engineer said in this chat. Record ` +
            "only the engineer's exact words (their message or their AskUserQuestion reply) after \"Answer (<name>, <date>):\". " +
            'If they have not answered yet, ask them now and wait; never write an answer for them.',
        )
      }
      continue
    }
    if (CODE.test(path)) {
      const folder = changeFolder()
      if (!folder) continue // approval-gate already refuses code on a branch with no change folder
      const open = unansweredIn(folder, BEFORE.code)
      if (open.length > 0) deny('question-gate', ask(`${path} cannot change yet`, open))
    }
  }
}

// 3. Answers written from a terminal (Set-Content, -replace, sed -i, echo >> …) would skip rule 2.
if (isCommand(e)) {
  const c = e.command
  const touchesArtifacts = /(?:^|[\s'"(=,])(?:\.[\\/])?intent[\\/][^\s'"]*(?:intent|spec|plan)\.md/i.test(c)
  const withoutDiscards = c.replace(/[\d*]?>>?\s*(?:\/dev\/null|\$null|nul|&\d)(?![\w./\\:])/gi, ' ')
  const writes = /Set-Content|Add-Content|Out-File|-replace|\bsed\b|\bperl\b|\bawk\b|\btee\b|>|WriteAll|\bnode\b|\bpython/i.test(withoutDiscards)
  if (!/^\s*git\s/.test(c) && touchesArtifacts && writes && /\b(Answer|Decision)\b/i.test(c)) {
    deny('question-gate', 'Record answers to open questions with the file-edit tools, not from a terminal, so the question-gate can check they are the engineer\'s words.')
  }
}
allow()
