// Renders the evaluation as Markdown; the JSON is written alongside for comparing runs and models.
const STAGES = {
  1: 'Stage 1 · Plan (intent.md)',
  2: 'Stage 2 · Design (spec.md)',
  3: 'Stage 3 · Build',
  4: 'Stage 4 · Test',
  5: 'Stage 5 · Deploy (local review)',
}
const ICON = { pass: '✅', fail: '❌', warn: '⚠️', 'n/a': '➖' }
const esc = (s) => String(s ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ')

export function renderMarkdown({ repo, session, sessionFile, usage, checks, scores, generatedAt }) {
  const L = []
  L.push('# Copilot evaluation report', '')
  L.push(`Generated ${generatedAt} · scope: ${repo.scope} · change: \`${repo.changeFolder ?? 'none'}\` (${repo.changeFolderHow})`, '')
  L.push(
    `Session log: ${sessionFile ? `\`${sessionFile}\`` : '**none** — usage and session checks unavailable (enable `.github/hooks/copilot-evaluator.json`)'}`,
    '',
  )
  if (session) {
    const kinds = {}
    for (const t of session.attempts) kinds[t.kind] = (kinds[t.kind] ?? 0) + 1
    L.push(
      `Model: ${session.model ?? 'not reported by Copilot'} · prompts: ${session.prompts.length} · tool calls: ${session.attempts.length} ` +
        `(${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ')}) · subagent events: ${session.subagents.length} · ${session.start} → ${session.end}`,
      '',
    )
  }

  L.push(`## Overall playbook adherence: ${scores.overall ?? '—'}%`, '', '| Stage | Adherence | ✅ | ❌ | ⚠️ | ➖ |', '|---|---|---|---|---|---|')
  for (const [stage, s] of Object.entries(scores.stages).sort()) {
    L.push(`| ${STAGES[stage]} | ${s.adherence ?? '—'}% | ${s.pass} | ${s.fail} | ${s.warn} | ${s.na} |`)
  }

  const failing = checks
    .filter((c) => c.status === 'fail' || c.status === 'warn')
    .sort((a, b) => (a.status === b.status ? a.stage - b.stage : a.status === 'fail' ? -1 : 1))
  L.push('', `## What Copilot did not follow (${failing.length})`, '')
  if (!failing.length) L.push('Nothing — every applicable check passed.')
  for (const c of failing) {
    L.push(`- ${ICON[c.status]} **${c.id} · ${c.title}** _(${STAGES[c.stage]})_`)
    for (const e of c.evidence) L.push(`  - ${e}`)
  }

  L.push('', '## What Copilot used', '', '| Category | Item | Status | Evidence |', '|---|---|---|---|')
  for (const u of usage) L.push(`| ${u.category} | ${u.item} | ${u.status} | ${esc(u.evidence)} |`)

  L.push('', '## All checks', '', '| | Check | Stage | Evidence |', '|---|---|---|---|')
  for (const c of checks) L.push(`| ${ICON[c.status]} | ${c.id} ${esc(c.title)} | ${c.stage} | ${esc(c.evidence.join('; '))} |`)

  if (session?.prompts.length) {
    L.push('', '## Prompts in the session', '')
    session.prompts.forEach((p, i) => L.push(`${i + 1}. _${p.ts}_ — ${esc(p.text.slice(0, 300))}`))
  }
  L.push('', '---', 'Legend: ✅ followed · ❌ not followed · ⚠️ partly followed / needs attention (counts half) · ➖ not applicable.')
  return L.join('\n') + '\n'
}
