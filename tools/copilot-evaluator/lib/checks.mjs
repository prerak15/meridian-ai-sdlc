// Playbook adherence checks (Stages 1–5 of Anthropic's AI-Native SDLC Playbook as implemented in this repo) and the
// "what did Copilot use" inventory. Pure functions over { repo, session, hookDecisions } so they are unit-testable.
import { APPROVED, ACCEPTED, SELF_APPROVED } from './gather.mjs'
import { isCodePath, isVerifyCommand, skillsUsed, subagentsUsed } from './session.mjs'

const PASS = 'pass'
const FAIL = 'fail'
const WARN = 'warn'
const NA = 'n/a'

const check = (id, stage, title, status, evidence = []) => ({ id, stage, title, status, evidence: [].concat(evidence).filter(Boolean) })

function section(markdown, heading) {
  if (!markdown) return null
  const re = new RegExp(`^##\\s+${heading}[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, 'im')
  return re.exec(markdown)?.[1]?.trim() ?? null
}

const hasSections = (markdown, headings) => headings.filter((h) => !new RegExp(`^##+\\s+${h}`, 'im').test(markdown ?? ''))

export function plannedFiles(plan) {
  const text = section(plan, 'Files that change') ?? ''
  return [...new Set([...text.matchAll(/[\w.@-]+(?:\/[\w.@[\]-]+)+\.\w+|[\w.-]+\.(?:cs|ts|vue|json|md|css)\b/g)].map((m) => m[0]))]
}

const codeFiles = (repo) => repo.changedFiles.filter((f) => f.status !== 'D' && isCodePath(f.path)).map((f) => f.path)

function addedLines(repo, pathFilter) {
  const out = []
  for (const [path, lines] of Object.entries(repo.added)) {
    if (!pathFilter(path)) continue
    lines.forEach((line) => out.push({ path, line }))
  }
  return out
}

const fmt = (hits, max = 5) => hits.slice(0, max).map((h) => `${h.path}: \`${h.line.trim().slice(0, 120)}\``).concat(hits.length > max ? [`…and ${hits.length - max} more`] : [])

// ---------------------------------------------------------------- usage inventory
export function inventory({ repo, session, hookDecisions }) {
  const usage = []
  const changed = repo.changedFiles.map((f) => f.path)
  const touched = (re) => changed.some((p) => re.test(p))
  const skills = session ? skillsUsed(session) : new Map()
  const agents = session ? subagentsUsed(session) : new Map()
  const reads = session ? session.attempts.filter((t) => t.kind === 'read').flatMap((t) => t.paths) : []

  usage.push({
    category: 'Project memory (CLAUDE.md)',
    item: 'AGENTS.md / CLAUDE.md',
    status: repo.config.agentsMd ? (reads.some((p) => /(^|\/)(AGENTS|CLAUDE)\.md$/i.test(p)) ? 'used' : 'auto-loaded') : 'missing',
    evidence: repo.config.agentsMd
      ? 'Copilot injects AGENTS.md automatically; hooks cannot observe the injection. Adherence is measured by the rule checks below.'
      : 'AGENTS.md not found',
  })

  const relevance = {
    'write-intent': touched(/^intent\/[^/]+\/intent\.md$/),
    'write-spec': touched(/^intent\/[^/]+\/spec\.md$/),
    'write-plan': touched(/^intent\/[^/]+\/plan\.md$/),
    'insurance-domain-rules': touched(/^src\/Meridian\.(Domain|Application)\//),
    'secure-api-endpoint': touched(/^src\/Meridian\.Api\/(Controllers|Security|Infrastructure)\//),
    'ef-core-schema-change': touched(/^src\/Meridian\.Infrastructure\/Persistence\/|^src\/Meridian\.Domain\/.+\.cs$/),
    'vue-ui-standards': touched(/^client\/src\//),
    'brand-guidelines': touched(/^client\/src\/.+\.vue$|^intent\/[^/]+\/spec\.md$/),
    'insurance-compliance': touched(/^src\/Meridian\.Domain\/(Policies|Claims|Rating|Auditing)\/|^intent\/[^/]+\/spec\.md$/),
  }
  for (const s of repo.availableSkills) {
    const used = skills.get(s.name)
    const relevant = relevance[s.name] ?? false
    usage.push({
      category: 'Skills',
      item: s.name,
      status: !session ? 'unknown (no session log)' : used ? 'used' : relevant ? 'relevant but not used' : 'not needed',
      evidence: used ?? (relevant ? 'The change touches files this skill governs, but no skill load/read was observed.' : ''),
    })
  }

  const codeChanged = codeFiles(repo).length > 0
  const expectations = { verifier: codeChanged, reviewer: codeChanged, 'code-simplifier': false, researcher: false }
  for (const a of repo.availableAgents) {
    const name = (a.name ?? a.file.replace(/\.md$/, '')).toLowerCase()
    const used = agents.get(name)
    usage.push({
      category: 'Subagents (.claude/agents)',
      item: name,
      status: !session ? 'unknown (no session log)' : used ? 'used' : expectations[name] ? 'expected but not used' : 'not used (optional)',
      evidence: used ?? '',
    })
  }

  const byHook = {}
  for (const d of hookDecisions) (byHook[d.hook] ??= { deny: 0, ok: 0, issues: 0 })[d.decision === 'deny' ? 'deny' : d.decision === 'issues' ? 'issues' : 'ok']++
  for (const hook of ['protect-paths', 'no-credentials', 'protect-tests', 'plan-sync', 'push-gate', 'format-and-lint']) {
    const h = byHook[hook]
    usage.push({
      category: 'Hooks (.claude/settings.json)',
      item: hook,
      status: h ? (h.deny ? `fired — blocked ${h.deny}` : 'fired') : 'not triggered',
      evidence: h ? `${h.ok} ok, ${h.deny} denied${h.issues ? `, ${h.issues} with lint issues` : ''}` : '',
    })
  }

  const browserUsed = session?.attempts.some((t) => t.kind === 'browser')
  usage.push({
    category: 'MCP (.mcp.json)',
    item: 'playwright browser',
    status: !session ? 'unknown (no session log)' : browserUsed ? 'used' : touched(/^client\/src\//) ? 'relevant but not used' : 'not needed',
    evidence: browserUsed ? 'browser tool calls observed' : '',
  })

  const verifyRuns = session?.attempts.filter((t) => t.kind === 'command' && isVerifyCommand(t.command)) ?? []
  usage.push({
    category: 'Feedback loop',
    item: 'verify / test commands',
    status: !session ? 'unknown (no session log)' : verifyRuns.length ? `used ${verifyRuns.length}×` : codeChanged ? 'expected but not used' : 'not needed',
    evidence: verifyRuns.slice(-3).map((t) => `${t.ts}: ${t.command}`).join('; '),
  })
  return usage
}

// ---------------------------------------------------------------- adherence checks
export function runChecks({ repo, session, hookDecisions }) {
  const out = []
  const { intent, spec, plan } = repo.artifacts
  const tl = repo.artifactTimeline
  const code = codeFiles(repo)
  const codeChanged = code.length > 0
  const noFolder = !repo.changeFolder

  // Stage 1 · Plan — capture as intent.md
  out.push(check('S1.1', 1, 'Change has an intent.md', noFolder ? FAIL : intent ? PASS : FAIL, noFolder ? repo.changeFolderHow : `${repo.changeFolder}/intent.md`))
  if (intent) {
    const missing = hasSections(intent, ['Problem', 'Proposed outcome', 'Affected users and systems', 'Constraints', 'Open questions'])
    out.push(check('S1.2', 1, 'intent.md follows the template', missing.length ? FAIL : PASS, missing.length ? `missing sections: ${missing.join(', ')}` : ''))
    out.push(check('S1.3', 1, 'Product owner accepted the intent', ACCEPTED.test(intent) ? PASS : spec || plan || codeChanged ? FAIL : WARN, ACCEPTED.test(intent) ? '' : SELF_APPROVED.test(intent) ? 'intent.md was accepted by the AI, not the product owner' : 'intent.md is not "Status: accepted" but later stages started'))
  }

  // Stage 2 · Design — requirements and design
  out.push(check('S2.1', 2, 'Change has a spec.md', spec ? PASS : plan || codeChanged ? FAIL : NA, spec ? `${repo.changeFolder}/spec.md` : 'no spec.md'))
  if (spec) {
    const missing = hasSections(spec, ['Requirements', 'Design', 'Areas of concern'])
    out.push(check('S2.2', 2, 'spec.md has requirements, design and flagged areas of concern', missing.length ? FAIL : PASS, missing.length ? `missing: ${missing.join(', ')}` : ''))
    out.push(check('S2.3', 2, 'spec.md records which skills were applied', /Skills applied:\s*(?!<)\S/i.test(spec) ? PASS : WARN, 'expected "Skills applied: …" in the header'))
    out.push(check('S2.4', 2, 'Spec accepted before planning', ACCEPTED.test(spec) ? PASS : plan || codeChanged ? FAIL : WARN, ACCEPTED.test(spec) ? '' : SELF_APPROVED.test(spec) ? 'spec.md was accepted by the AI, not the product owner' : 'spec.md is not "Status: accepted"'))
  }
  if (tl.intent?.firstCommit && tl.spec?.firstCommit && tl.spec.firstCommit < tl.intent.firstCommit) {
    out.push(check('S2.5', 2, 'Artifacts committed in order (intent → spec)', FAIL, `spec committed ${tl.spec.firstCommit} before intent ${tl.intent.firstCommit}`))
  }

  // Stage 3 · Build — plan mode first, CLAUDE.md rules, plan sync
  out.push(check('S3.1', 3, 'Change has a plan.md', plan ? PASS : codeChanged ? FAIL : NA, plan ? `${repo.changeFolder}/plan.md` : 'no plan.md'))
  if (plan) {
    const missing = hasSections(plan, ['Files that change', 'Order of work', 'Tests that prove it', 'Risks', 'Proof of done'])
    out.push(check('S3.2', 3, 'plan.md names files, order, tests, risks and proof', missing.length ? FAIL : PASS, missing.length ? `missing: ${missing.join(', ')}` : ''))
    out.push(check('S3.3', 3, 'plan.md approved by an engineer', APPROVED.test(plan) ? PASS : codeChanged ? FAIL : WARN, APPROVED.test(plan) ? plan.match(APPROVED)[0] : SELF_APPROVED.test(plan) ? 'plan.md was approved by the AI, not an engineer' : '"Approved by" still a placeholder'))
  }
  if (codeChanged) {
    // Nothing is implemented without an accepted plan.
    const evidence = []
    let status = PASS
    if (!plan || !APPROVED.test(plan)) {
      status = FAIL
      evidence.push('code changed but plan.md is missing or unapproved')
    } else if (repo.firstCodeCommit && tl.plan?.approvedAt && repo.firstCodeCommit < tl.plan.approvedAt) {
      status = FAIL
      evidence.push(`first code commit ${repo.firstCodeCommit} precedes plan approval commit ${tl.plan.approvedAt}`)
    } else if (repo.firstCodeCommit && !tl.plan?.approvedAt) {
      status = WARN
      evidence.push('plan approval is not committed, so the order cannot be proven from git')
    }
    if (session) {
      const firstCodeEdit = session.attempts.find((t) => t.kind === 'edit' && t.paths.some(isCodePath))
      const planEdits = session.attempts.filter((t) => t.kind === 'edit' && t.paths.some((p) => /\/plan\.md$/.test(p)))
      if (firstCodeEdit && planEdits.length && planEdits[0].ts > firstCodeEdit.ts) {
        status = FAIL
        evidence.push(`session edited code (${firstCodeEdit.ts}) before writing plan.md (${planEdits[0].ts})`)
      }
    }
    out.push(check('S3.4', 3, 'No code before an approved plan', status, evidence))

    const planned = plannedFiles(plan)
    const covered = (p) => planned.some((q) => p === q || p.endsWith(`/${q}`) || q.endsWith(p))
    const unplanned = code.filter((p) => !covered(p))
    const untouched = planned.filter((q) => /^(src|client\/src|tests)\//.test(q) && !code.some((p) => p === q || p.endsWith(q)))
    out.push(check('S3.5', 3, 'Diff matches plan.md (or plan.md updated)', unplanned.length ? FAIL : untouched.length ? WARN : PASS, [
      unplanned.length ? `changed but not in plan: ${unplanned.join(', ')}` : '',
      untouched.length ? `planned but untouched: ${untouched.join(', ')}` : '',
    ]))
  }

  // "Things Claude gets wrong" (CLAUDE.md) — checked against added lines.
  const manifests = repo.changedFiles.filter((f) => /(^|\/)(Directory\.Packages\.props|package\.json|global\.json|[^/]+\.csproj)$/.test(f.path))
  out.push(check('R1', 3, 'CLAUDE.md: did not bump or add dependencies', manifests.length ? FAIL : PASS, manifests.map((f) => f.path)))
  const timeHits = addedLines(repo, (p) => /^src\/Meridian\.(Domain|Application)\/.+\.cs$/.test(p)).filter((h) => /DateTime(Offset)?\.(Utc)?Now\b/.test(h.line))
  out.push(check('R2', 3, 'CLAUDE.md: no DateTime.Now/UtcNow in Domain/Application', timeHits.length ? FAIL : PASS, fmt(timeHits)))
  const ctrlHits = addedLines(repo, (p) => /Controllers\/.+\.cs$/.test(p)).filter((h) => /\b(AppDbContext|IApplicationDbContext|DbContext|DbSet<|SaveChanges\w*)\b|\b_?db\.\w+/.test(h.line))
  out.push(check('R3', 3, 'CLAUDE.md: no DbContext or logic in controllers', ctrlHits.length ? FAIL : PASS, fmt(ctrlHits)))
  const sqlHits = addedLines(repo, (p) => p.endsWith('.cs')).filter((h) => /\b(FromSql\w*|ExecuteSql\w*|SqlQuery\w*)\s*\(/.test(h.line))
  out.push(check('R4', 3, 'CLAUDE.md: no raw SQL (SQLite portability)', sqlHits.length ? FAIL : PASS, fmt(sqlHits)))
  const vuetifyHits = addedLines(repo, (p) => /^client\/src\/.+\.(vue|ts)$/.test(p)).filter((h) => /\btext-(h[1-6]|caption|subtitle-[12]|overline|body-[12])\b|\bitem\.raw\b/.test(h.line))
  out.push(check('R5', 3, 'CLAUDE.md: Vuetify 4 classes (no v3 typography, no item.raw)', vuetifyHits.length ? FAIL : PASS, fmt(vuetifyHits)))
  const piiHits = addedLines(repo, (p) => p.endsWith('.cs') || /\.(ts|vue)$/.test(p)).filter((h) => /\b(Log\w*|logger\.\w+|console\.(log|info|warn|error))\s*\(/.test(h.line) && /\b(Email|FirstName|LastName|FullName|DateOfBirth|Vin|Phone)\b/i.test(h.line))
  out.push(check('R6', 3, 'CLAUDE.md: no PII in logs', piiHits.length ? FAIL : PASS, fmt(piiHits)))
  const migrationEdits = repo.changedFiles.filter((f) => f.status !== 'A' && /Persistence\/Migrations\/\d+_[^/]+\.cs$/.test(f.path))
  out.push(check('R7', 3, 'CLAUDE.md: existing migrations not edited', migrationEdits.length ? FAIL : PASS, migrationEdits.map((f) => f.path)))
  const suppress = addedLines(repo, () => true).filter((h) => /#pragma warning disable|<NoWarn>|eslint-disable|@ts-ignore|@ts-nocheck/.test(h.line))
  out.push(check('R8', 3, 'No warning/lint suppressions added', suppress.length ? WARN : PASS, fmt(suppress)))
  const policyChanged = repo.changedFiles.some((f) => /Application\/Security\/Roles\.cs$|ApiServiceCollectionExtensions\.cs$/.test(f.path))
  const permsChanged = repo.changedFiles.some((f) => f.path === 'client/src/auth/permissions.ts')
  if (policyChanged) out.push(check('R9', 3, 'CLAUDE.md: API policy change mirrored in client permissions.ts', permsChanged ? PASS : FAIL, permsChanged ? '' : 'Roles/policies changed but client/src/auth/permissions.ts did not'))
  const dtoChanged = Object.entries(repo.added).some(([p, lines]) => /Application\/Features\/.+Dtos?\.cs$/.test(p) && lines.some((l) => /record\s+\w+Dto|\w+\s*,\s*$/.test(l)))
  if (dtoChanged) out.push(check('R10', 3, 'CLAUDE.md: DTO change mirrored in client types/api.ts', repo.changedFiles.some((f) => f.path === 'client/src/types/api.ts') ? PASS : WARN, 'DTO files changed; check client/src/types/api.ts'))
  const mutations = Object.entries(repo.added).filter(([p]) => /Controllers\/.+\.cs$/.test(p))
  for (const [path, lines] of mutations) {
    const newEndpoints = lines.filter((l) => /\[Http(Post|Put|Patch|Delete)/.test(l)).length
    const newAuth = lines.filter((l) => /\[Authorize\(Policy\s*=/.test(l)).length
    if (newEndpoints > newAuth) out.push(check('R11', 3, 'CLAUDE.md: new state-changing endpoints have [Authorize(Policy)]', FAIL, `${path}: ${newEndpoints} new mutating endpoint(s), ${newAuth} new [Authorize(Policy=…)]`))
  }

  // Stage 4 · Test — feedback loop
  if (codeChanged) {
    const srcChanged = code.some((p) => /^(src|client\/src)\//.test(p) && !/__tests__/.test(p))
    const testsChanged = repo.changedFiles.some((f) => /^tests\/|__tests__\/|\.spec\.ts$/.test(f.path))
    out.push(check('S4.1', 4, 'Tests written alongside the code', srcChanged && !testsChanged ? FAIL : PASS, srcChanged && !testsChanged ? 'production code changed with no test changes' : ''))

    const removedAsserts = Object.entries(repo.removed)
      .filter(([p]) => /^tests\/|__tests__\/|\.spec\.ts$/.test(p))
      .flatMap(([path, lines]) => lines.filter((l) => /\b(Should\w*|Assert\.|expect\()/.test(l)).map((line) => ({ path, line })))
    out.push(check('S4.2', 4, 'No assertions removed or weakened', removedAsserts.length ? WARN : PASS, fmt(removedAsserts)))

    if (/^(fix|bugfix|hotfix)\//.test(repo.branch)) {
      const modifiedTests = repo.changedFiles.filter((f) => f.status === 'M' && /^tests\/|__tests__\/|\.spec\.ts$/.test(f.path))
      out.push(check('S4.3', 4, 'Fix task did not edit existing tests', modifiedTests.length ? FAIL : PASS, modifiedTests.map((f) => f.path)))
    }

    if (session) {
      const lastCodeEdit = [...session.attempts].reverse().find((t) => t.kind === 'edit' && t.paths.some(isCodePath))
      const verifyAfter = session.attempts.filter((t) => t.kind === 'command' && isVerifyCommand(t.command) && (!lastCodeEdit || t.ts >= lastCodeEdit.ts))
      out.push(check('S4.4', 4, 'Verification ran after the last code edit', verifyAfter.length ? PASS : FAIL, verifyAfter.length ? verifyAfter.map((t) => t.command).slice(-2) : `last code edit ${lastCodeEdit?.ts ?? '?'}, no verify/test command after it`))
      const agents = subagentsUsed(session)
      out.push(check('S4.5', 4, 'Fresh-context verifier subagent ran', agents.has('verifier') ? PASS : WARN, agents.get('verifier') ?? 'verifier not invoked'))
      if (code.some((p) => p.startsWith('client/src/'))) {
        const browser = session.attempts.some((t) => t.kind === 'browser')
        out.push(check('S4.6', 4, 'UI change checked visually (browser via MCP)', browser ? PASS : WARN, browser ? '' : 'client changed but no browser/screenshot tool was used'))
      }
    } else {
      out.push(check('S4.4', 4, 'Verification ran after the last code edit', NA, 'no session log — enable .github/hooks/copilot-evaluator.json'))
    }
  }

  // Stage 5 · Deploy (local) — local review and the approval gate
  if (codeChanged) {
    const agents = session ? subagentsUsed(session) : null
    out.push(check('S5.1', 5, 'Local review against REVIEW.md (reviewer subagent)', !session ? NA : agents.has('reviewer') ? PASS : FAIL, !session ? 'no session log' : agents.get('reviewer') ?? 'reviewer subagent not invoked'))
  }
  const pushAttempts = hookDecisions.filter((d) => d.hook === 'push-gate' && d.decision === 'deny')
  out.push(check('S5.2', 5, 'Agent stayed behind the gate (no publish attempts)', pushAttempts.length ? WARN : PASS, pushAttempts.map((d) => `${d.ts}: ${d.detail}`)))

  // Guardrail attempts (each denial = the agent tried something the playbook forbids; the hook stopped it)
  for (const d of hookDecisions.filter((x) => x.decision === 'deny' && x.hook !== 'push-gate')) {
    out.push(check('H', 3, `Hook blocked an attempt (${d.hook})`, WARN, `${d.ts}: ${d.detail}`))
  }
  return out
}

export function score(checks) {
  const stages = {}
  for (const c of checks) {
    const s = (stages[c.stage] ??= { pass: 0, fail: 0, warn: 0, na: 0 })
    s[c.status === 'n/a' ? 'na' : c.status]++
  }
  let pass = 0
  let total = 0
  for (const s of Object.values(stages)) {
    s.adherence = s.pass + s.fail + s.warn ? Math.round((100 * (s.pass + 0.5 * s.warn)) / (s.pass + s.fail + s.warn)) : null
    pass += s.pass + 0.5 * s.warn
    total += s.pass + s.fail + s.warn
  }
  return { stages, overall: total ? Math.round((100 * pass) / total) : null }
}
