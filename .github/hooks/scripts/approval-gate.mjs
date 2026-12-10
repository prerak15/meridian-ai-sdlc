// Stages 1–3 · Humans stay accountable at each gate. The agent writes intent.md, spec.md and plan.md as drafts;
// only a person accepts them. This hook makes that mechanical instead of a request in a prompt:
//   1. The agent cannot write an acceptance into an artifact ("Status: accepted/approved", "Approved by: <name>",
//      "Accepted by: <name>"). Acceptance lines a person already wrote may be kept unchanged. It writes the artifacts
//      with the edit tools only, which this rule sees; a terminal command that writes one is refused.
//   2. spec.md cannot be written until a person accepted intent.md; plan.md not until a person accepted spec.md.
//   3. Code (src/, client/src/, tests/) cannot change until a person approved plan.md: not with the edit tools, and
//      not from the terminal (moving, deleting or creating files there, `dotnet ef migrations add`, `dotnet new`).
//      Code content is never written from the terminal: only the edit tools, which every guard sees.
// "A person" means neither the status nor the "Accepted by:"/"Approved by:" name is an AI (Claude, Copilot, assistant,
// "self-approved" …). Other fields on the line (an "Author: Claude" who drafted it) do not matter.
import { existsSync, readFileSync } from 'node:fs'
import { allow, changeFolder, CODE, deny, isCommand, isFileEdit, readEvent, relativePath, terminalWrites, withReach } from './lib.mjs'

const AI = /\b(claude|copilot|gpt|openai|anthropic|assistant|ai|llm|bot)\b|self[\s-]?(approv|accept)/i
const ARTIFACT = /^intent\/([^/]+)\/(intent|spec|plan)\.md$/i
const GENERATES = /\bdotnet\s+(?:ef\s+migrations\s+(?:add|remove)|new)\b/i

/** Acceptance markers in `text`, normalised: "status: accepted", "approved by: jane doe, 2026-12-03" … */
function acceptanceMarkers(text) {
  const out = new Set()
  for (const m of String(text ?? '').matchAll(/\b(Status|Approved by|Accepted by)[ \t]*:[ \t]*([^·|\n]*)/gi)) {
    const key = m[1].toLowerCase()
    const value = m[2].trim().replace(/\s+/g, ' ').toLowerCase()
    if (key === 'status' ? /^(accepted|approved)\b/.test(value) : value !== '' && !value.startsWith('<')) out.add(`${key}: ${value}`)
  }
  return out
}

/** The artifact's header (the line holding "Status:") is accepted, and not by an AI. */
function acceptedByPerson(path, needApprover) {
  if (!existsSync(path)) return { ok: false, why: `${path} does not exist` }
  const header = (readFileSync(path, 'utf8').split('\n').find((l) => /\bStatus\s*:/i.test(l)) ?? '').trim()
  const status = /\bStatus\s*:\s*([^·|\n]*)/i.exec(header)?.[1]?.trim() ?? ''
  const by = /\b(?:Accepted|Approved)\s+by\s*:\s*([^·|\n]*)/i.exec(header)?.[1]?.trim() ?? ''
  if (!/^(accepted|approved)\b/i.test(status)) return { ok: false, why: `${path} is not accepted yet (header: "${header}")` }
  if (AI.test(status) || AI.test(by)) return { ok: false, why: `${path} was accepted by an AI, not a person ("${header}")` }
  if (needApprover && (by === '' || by.startsWith('<'))) return { ok: false, why: `${path} has no "Approved by" name` }
  return { ok: true }
}

const gate = (why) =>
  `${why}. This is a human approval gate. Stop now: tell the engineer the artifact is ready for review and end your turn. ` +
  'The engineer accepts it by editing the Status / Approved by line themselves; never write the acceptance for them, even if asked, ' +
  "and never treat an earlier change's self-approval as permission."

function requireApprovedPlan(what) {
  const folder = changeFolder()
  if (!folder) deny('approval-gate', `${what} on a branch with no matching intent/<ID>-*/ folder. Work on feat/<ID>-<slug> (or fix/<ID>-<slug>) whose plan.md a person has approved.`)
  const plan = acceptedByPerson(`intent/${folder}/plan.md`, true)
  if (!plan.ok) deny('approval-gate', gate(`${what} before the plan is approved: ${plan.why}`))
}

const e = readEvent()

if (isFileEdit(e)) {
  for (const path of withReach(e.filePaths.map(relativePath))) {
    const artifact = ARTIFACT.exec(path)
    if (artifact) {
      const [, folder] = artifact
      const kind = artifact[2].toLowerCase()
      // 1. No acceptance that a person has not already written.
      const existing = acceptanceMarkers(existsSync(path) ? readFileSync(path, 'utf8') : '')
      const added = [...acceptanceMarkers(e.content)].filter((mark) => !existing.has(mark))
      if (added.length > 0) deny('approval-gate', gate(`Writing "${added.join('", "')}" into ${path} would accept it on the engineer's behalf`))
      // 2. Stage order: intent → spec → plan.
      const previous = { spec: 'intent', plan: 'spec' }[kind]
      if (previous) {
        const prev = acceptedByPerson(`intent/${folder}/${previous}.md`, false)
        if (!prev.ok) deny('approval-gate', gate(`${kind}.md cannot be written yet: ${prev.why}`))
      }
      continue
    }
    // 3. No code before a person approved plan.md.
    if (CODE.test(path)) requireApprovedPlan(`Editing ${path}`)
  }
}

if (isCommand(e)) {
  const c = e.command
  const gitCommand = /^\s*git\s/i.test(c)
  const w = terminalWrites(c)
  // 1. Artifacts are written with the edit tools only (rule 1 checks their content there).
  const artifacts = w.paths.filter((p) => ARTIFACT.test(p))
  if (artifacts.length > 0 && w.any && !gitCommand) {
    deny('approval-gate', `This command writes ${artifacts.join(', ')} from the terminal. Write intent.md, spec.md and plan.md with the file-edit tools, and never their acceptance: the engineer writes that line.`)
  }
  // 3. Code changes only through the edit tools, and only after the plan is approved.
  const code = w.paths.filter((p) => CODE.test(p))
  if (code.length > 0 && w.content && !gitCommand) {
    deny(
      'approval-gate',
      `This command writes to ${code.join(', ')} from the terminal (Set-Content, a redirect with >, Copy-Item, -replace, node -e …). ` +
        'Create and change code with the file-edit tools, which the guards and the formatter see; use the terminal only to run checks, and never redirect output with >.',
    )
  }
  if (code.length > 0 && w.structural) requireApprovedPlan(`Moving, creating or deleting ${code.join(', ')}`)
  if (GENERATES.test(c)) requireApprovedPlan('Generating code')
}
allow()
