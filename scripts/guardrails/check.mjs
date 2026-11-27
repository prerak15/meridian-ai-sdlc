#!/usr/bin/env node
// Deterministic guardrails for the AI-native SDLC (the "hooks" layer behind the advisory skills).
// Runs on every commit (.githooks/pre-commit), in CI (guardrails job) and can be called by agent hooks.
//
//   node scripts/guardrails/check.mjs --staged          # check staged changes (pre-commit)
//   node scripts/guardrails/check.mjs --base origin/main # check branch diff vs base (CI / local)
//
// Exit code 0 = pass, 1 = blocked. Each block explains the rule and the route to approval.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const staged = args.includes('--staged')
const baseIdx = args.indexOf('--base')
const base = baseIdx >= 0 ? args[baseIdx + 1] : process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : 'main'

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()

const branch = process.env.GITHUB_HEAD_REF || git('branch', '--show-current') || 'detached'
const raw = staged ? git('diff', '--cached', '--name-status', '-M') : git('diff', '--name-status', '-M', `${base}...HEAD`)
const changes = raw
  .split('\n')
  .filter(Boolean)
  .map((line) => {
    const parts = line.split('\t')
    const status = parts[0][0]
    return { status, path: (parts[2] ?? parts[1]).replaceAll('\\', '/') }
  })

const errors = []
const warnings = []
const block = (rule, message, route) => errors.push(`✖ [${rule}] ${message}\n    → ${route}`)
const warn = (rule, message) => warnings.push(`! [${rule}] ${message}`)
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const changed = changes.filter((c) => c.status !== 'D')

// 1. Banned / unapproved dependencies (platform team owns versions).
const banned = [/MediatR/i, /AutoMapper/i, /FluentAssertions/i, /"primevue"\s*:\s*"\^?[5-9]/i, /"@primeuix\//i]
for (const c of changed.filter((c) => /(\.csproj|Directory\.Packages\.props|package\.json)$/.test(c.path))) {
  const content = read(c.path)
  for (const re of banned) {
    if (re.test(content)) block('banned-dependency', `${c.path} references a banned package (${re.source}).`, 'Banned for licensing reasons. See AGENTS.md; propose an alternative via an ADR in docs/adr/.')
  }
}
if (changed.some((c) => c.path === 'Directory.Packages.props' || c.path === 'client/package.json')) {
  warn('dependency-change', 'Dependency manifest changed — needs platform-team approval and an ADR (docs/adr/).')
}

// 2. Protected paths: merged migrations and generated EF files are immutable.
for (const c of changes) {
  if (/Persistence\/Migrations\/.+\.cs$/.test(c.path) && (c.status === 'M' || c.status === 'D')) {
    const isSnapshot = c.path.endsWith('AppDbContextModelSnapshot.cs')
    const addsMigration = changes.some((o) => o.status === 'A' && /Persistence\/Migrations\/\d+_.+\.cs$/.test(o.path))
    if (!(isSnapshot && addsMigration)) {
      block('protected-path', `${c.path} is an existing migration/snapshot and must not be edited.`, 'Add a new migration with `dotnet ef migrations add <Name>` instead (skill: ef-core-schema-change).')
    }
  }
}

// 3. Time must come from TimeProvider in Domain/Application.
for (const c of changed.filter((c) => /^src\/Meridian\.(Domain|Application)\/.+\.cs$/.test(c.path))) {
  if (/DateTime(Offset)?\.(Utc)?Now\b/.test(read(c.path))) {
    block('time-provider', `${c.path} uses DateTime.Now/UtcNow.`, 'Inject TimeProvider in handlers and pass `now`/`today` into domain methods (skill: insurance-domain-rules).')
  }
}

// 4. Secrets must never be committed.
const secretPatterns = [
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /AccountKey=[A-Za-z0-9+/=]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /ghp_[A-Za-z0-9]{36}/,
  /sk-ant-[A-Za-z0-9_-]{20,}/,
  /(Password|Pwd)=(?!\s*;)[^;"'\s]{4,}/i,
]
for (const c of changed.filter((c) => !/(package-lock\.json|\.png|\.ico|\.svg)$/.test(c.path))) {
  const content = read(c.path)
  for (const re of secretPatterns) {
    if (re.test(content)) block('secret', `${c.path} appears to contain a secret (${re.source.slice(0, 30)}…).`, 'Remove it, rotate the credential, and use user-secrets / environment variables / Key Vault.')
  }
}

// 5. Bug-fix branches: the failing test is the proof — existing tests may not be modified.
if (/^(fix|bugfix|hotfix)\//.test(branch)) {
  for (const c of changes.filter((c) => c.status === 'M' || c.status === 'D')) {
    if (/^tests\/|__tests__\/|\.spec\.ts$/.test(c.path)) {
      block('protect-tests', `${c.path} is an existing test modified on fix branch '${branch}'.`, 'Add a new test that reproduces the bug; fix the code, not the test. A tech lead may override by renaming the branch.')
    }
  }
}

// 6. Nothing is implemented without an accepted plan (feature branches named feat/<ID>-...).
const featMatch = /^feat(?:ure)?\/([A-Z]+-\d+)/i.exec(branch)
const touchesCode = changes.some((c) => /^(src|client\/src)\//.test(c.path))
if (featMatch && touchesCode) {
  const id = featMatch[1].toUpperCase()
  const folder = existsSync('intent') ? readdirSync('intent').find((d) => d.toUpperCase().startsWith(`${id}-`)) : undefined
  const plan = folder ? read(join('intent', folder, 'plan.md')) : ''
  const approved = /Approved by:\s*(?!<)[^\s·<][^\n]*/i.test(plan)
  if (!approved) {
    block('approved-plan', `Branch '${branch}' changes code but intent/${id}-*/plan.md is missing or not approved.`, 'Run /intent → /spec → /plan and record "Approved by: <name, date>" in plan.md before implementing.')
  }
}

for (const w of warnings) console.warn(w)
if (errors.length) {
  console.error(`\nGuardrails blocked ${errors.length} issue(s):\n`)
  for (const e of errors) console.error(e)
  process.exit(1)
}
console.log(`Guardrails: passed (${changes.length} changed file(s), branch '${branch}').`)
