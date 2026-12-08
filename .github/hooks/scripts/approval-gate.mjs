// Stages 1–3 · Humans stay accountable at each gate. The agent writes intent.md, spec.md and plan.md as drafts;
// only a person accepts them. This hook makes that mechanical instead of a request in a prompt:
//   1. The agent cannot write an acceptance into an artifact ("Status: accepted/approved", "Approved by: <name>",
//      "Accepted by: <name>"). Acceptance lines a person already wrote may be kept unchanged.
//   2. spec.md cannot be written until a person accepted intent.md; plan.md not until a person accepted spec.md.
//   3. Code (src/, client/src/, tests/) cannot be edited until a person approved plan.md.
// "A person" means the header names no AI (Claude, Copilot, assistant, "self-approved" …).
import { existsSync, readFileSync } from 'node:fs'
import { allow, changeFolder, deny, isCommand, isFileEdit, readEvent, relativePath } from './lib.mjs'

const AI = /\b(claude|copilot|gpt|openai|anthropic|assistant|ai|llm|bot)\b|self[\s-]?approv/i
const ARTIFACT = /^intent\/([^/]+)\/(intent|spec|plan)\.md$/
const CODE = /^(src|client\/src|tests)\//

/** Acceptance markers in `text`, normalised: "status: accepted", "approved by: jane doe, 2026-12-03" … */
function acceptanceMarkers(text) {
  const out = new Set()
  for (const m of text.matchAll(/\b(Status|Approved by|Accepted by)[ \t]*:[ \t]*([^·|\n]*)/gi)) {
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
  if (!/\bStatus\s*:\s*(accepted|approved)\b/i.test(header)) return { ok: false, why: `${path} is not accepted yet (header: "${header}")` }
  if (AI.test(header)) return { ok: false, why: `${path} was accepted by an AI, not a person ("${header}")` }
  if (needApprover) {
    const by = /Approved by\s*:\s*([^·|\n]*)/i.exec(header)?.[1]?.trim() ?? ''
    if (by === '' || by.startsWith('<')) return { ok: false, why: `${path} has no "Approved by" name` }
  }
  return { ok: true }
}

const gate = (why) =>
  `${why}. This is a human approval gate. Stop now: tell the engineer the artifact is ready for review and end your turn. ` +
  'The engineer accepts it by editing the Status / Approved by line themselves; never write the acceptance for them, even if asked, ' +
  "and never treat an earlier change's self-approval as permission."

const e = readEvent()

if (isFileEdit(e)) {
  for (const raw of e.filePaths) {
    const path = relativePath(raw)
    const artifact = ARTIFACT.exec(path)
    if (artifact) {
      const [, folder, kind] = artifact
      // 1. No acceptance that the person has not already written.
      const existing = acceptanceMarkers(existsSync(path) ? readFileSync(path, 'utf8') : '')
      const added = [...acceptanceMarkers(e.content)].filter((mark) => !existing.has(mark))
      if (added.length > 0) deny('approval-gate', gate(`Writing "${added.join('", "')}" into ${path} would accept it on the engineer's behalf`))
      // 2. Stage order: intent → spec → plan. intent/_templates/ is not a change, so it has no stage order (rule 1
      //    above still applies to it: a template cannot carry an acceptance either).
      const previous = { spec: 'intent', plan: 'spec' }[kind]
      if (previous && folder !== '_templates') {
        const prev = acceptedByPerson(`intent/${folder}/${previous}.md`, false)
        if (!prev.ok) deny('approval-gate', gate(`${kind}.md cannot be written yet: ${prev.why}`))
      }
      continue
    }
    // 3. No code before a person approved plan.md.
    if (CODE.test(path)) {
      const folder = changeFolder()
      if (!folder) deny('approval-gate', `Editing ${path} on a branch with no matching intent/<ID>-*/ folder. Work on feat/<ID>-<slug> (or fix/<ID>-<slug>) whose plan.md a person has approved.`)
      const plan = acceptedByPerson(`intent/${folder}/plan.md`, true)
      if (!plan.ok) deny('approval-gate', gate(`Code cannot change before the plan is approved: ${plan.why}`))
    }
  }
}

// The same acceptance written from a terminal (Set-Content, -replace, sed -i, echo >> …).
if (isCommand(e)) {
  const c = e.command
  const touchesArtifacts = /(?:^|[\s'"(=,])(?:\.[\\/])?intent[\\/][^\s'"]*(?:intent|spec|plan)\.md/i.test(c)
  // Redirections that only discard or merge output write no file (2>/dev/null, 2>$null, 2>nul, 2>&1, *>$null), so a
  // read-only grep that silences errors is not a write. Every other '>' still is.
  const withoutDiscards = c.replace(/[\d*]?>>?\s*(?:\/dev\/null|\$null|nul|&\d)(?![\w.\/\\:])/gi, ' ')
  const writes = /Set-Content|Add-Content|Out-File|-replace|\bsed\b|\bperl\b|\bawk\b|\btee\b|>|WriteAll|\bnode\b|\bpython/i.test(withoutDiscards)
  const acceptance = /\b(accepted|approved)\b|Approved by|Accepted by/i.test(c)
  if (!/^\s*git\s/.test(c) && touchesArtifacts && writes && acceptance) {
    deny('approval-gate', gate('This command would write an acceptance into an intent/spec/plan artifact'))
  }
}
allow()
