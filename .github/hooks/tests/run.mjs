// Hook tests: feeds the events Copilot sends into each hook, inside a throwaway git repository, and checks the
// decision (0 = allowed, 2 = denied; a stop hook's "block"). Run after any change to .github/hooks/ or scripts/, and on
// the VDI (docs/ai-sdlc/VDI-CHECKLIST.md, D):
//   node .github/hooks/tests/run.mjs
// Ends with "HOOK TESTS: PASSED (<n> cases)", or lists each failure and ends with "HOOK TESTS: FAILED". The repository
// is created in the temp folder and deleted afterwards; nothing in this checkout changes.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const scripts = join(here, '..', 'scripts')
const verifyFresh = join(here, '..', '..', '..', 'scripts', 'verify-fresh.mjs')
const repo = realpathSync.native(mkdtempSync(join(tmpdir(), 'meridian-hooks-')))

// ---- helpers ----
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const write = (path, text) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), text)
}
const read = (path) => (existsSync(join(repo, path)) ? readFileSync(join(repo, path), 'utf8') : '')
const remove = (path) => rmSync(join(repo, path), { recursive: true, force: true })
const commit = (message, ...paths) => {
  git('add', '-A', '--', ...(paths.length ? paths : ['.']))
  git('commit', '-q', '--no-verify', '-m', message)
}
const run = (script, event, { env = {}, args = [], noGit = false } = {}) => {
  // noGit: PATH names only a folder that does not exist, so the hook cannot start git (node starts by its full path).
  // (With no PATH at all, some systems would still search their default folders.)
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !(noGit && k.toLowerCase() === 'path')))
  if (noGit) base.PATH = join(repo, '.git', 'no-such-folder')
  const r = spawnSync(process.execPath, [script, ...args], {
    cwd: repo,
    input: typeof event === 'string' ? event : JSON.stringify(event),
    encoding: 'utf8',
    env: { ...base, MERIDIAN_HOOK_LOG: '', ...env },
  })
  let json = null
  try {
    json = JSON.parse(r.stdout)
  } catch {
    /* not JSON */
  }
  return { code: r.status, out: `${r.stdout}\n${r.stderr}`, json }
}
const hook = (name, event, opts) => run(join(scripts, name), event, opts)
const pre = (event, opts) => hook('pre-tool.mjs', event, opts)

let session = 0
const sid = () => `S${++session}`
const edit = (filePath, content = 'x', sessionId = 'S0') => ({ sessionId, toolName: 'create_file', toolArgs: { filePath, content } })
const replace = (filePath, newString, sessionId = 'S0') => ({ sessionId, toolName: 'replace_string_in_file', toolArgs: { filePath, oldString: 'x', newString } })
const term = (command, sessionId = 'S0') => ({ sessionId, toolName: 'run_in_terminal', toolArgs: { command, explanation: 'test', isBackground: false } })
const tool = (toolName, toolArgs = {}) => ({ sessionId: 'S0', toolName, toolArgs })
const prompt = (sessionId, text) => hook('prompt-log.mjs', { sessionId, timestamp: Date.now(), cwd: repo, prompt: text })

const results = []
let section = ''
let caseInsensitive = false
const title = (name) => (section = name)
function check(name, r, want, tag) {
  const ok = r.code === want && (!tag || r.out.includes(`[${tag}]`))
  results.push({ name: `${section} · ${name}`, ok, detail: ok ? '' : `exit ${r.code}, wanted ${want}${tag ? ` with [${tag}]` : ''}\n      ${r.out.trim().slice(0, 400).replace(/\n/g, '\n      ')}` })
}
const allowed = (name, r) => check(name, r, 0)
const denied = (name, r, tag) => check(name, r, 2, tag)
function blocked(name, r, wantBlock, contains) {
  const isBlock = r.json?.decision === 'block'
  const ok = r.code === 0 && isBlock === wantBlock && (!contains || r.out.includes(contains))
  results.push({ name: `${section} · ${name}`, ok, detail: ok ? '' : `wanted ${wantBlock ? 'a block' : 'no block'}${contains ? ` mentioning "${contains}"` : ''}; got exit ${r.code}: ${r.out.trim().slice(0, 400)}` })
}
function truthy(name, ok, detail = '') {
  results.push({ name: `${section} · ${name}`, ok: Boolean(ok), detail: ok ? '' : detail })
}

const intentDoc = (status, questions = '1. Should withdrawn quotes show in lists?\n   Answer (Pat Engineer, 2026-12-10): yes, greyed out\n', author = 'Claude (assistant)') =>
  `# Intent: Probe\nID: FEAT-90 · Author: ${author} · Date: 2026-12-10 · Status: ${status}\nSource: hook tests\n\n## Problem\nA probe.\n\n## Open questions\n${questions}`
const specDoc = (status, concerns = 'None.\n') => `# Spec: Probe\nID: FEAT-90 · From: intent.md (2026-12-10) · Status: ${status} · Skills applied: none\n\n## Requirements\nFR-1 x\n\n## Areas of concern  ⚠\n${concerns}\n## Out of scope\n`
const planDoc = (status, files = '- src/App/A.cs — modified\n- tests/App.Tests/ATests.cs — modified\n') =>
  `# Plan: Probe (from spec.md 2026-12-10)\nID: FEAT-90 · Size: S · Status: ${status}\nBuild model: Claude Sonnet · Effort: medium — test\n\n## Files that change\n${files}\n## Open questions\nNone.\n`
const ACCEPTED = 'accepted · Accepted by: Pat Engineer, 2026-12-10'
const APPROVED = 'approved · Approved by: Pat Engineer, 2026-12-10'
const fingerprint = () => run(verifyFresh, '', { args: ['--fingerprint'] }).out.trim().split('\n')[0]
const passVerify = () =>
  write('.copilot-eval/verify/last.json', JSON.stringify({ result: 'PASSED', startedAt: new Date().toISOString(), head: git('rev-parse', 'HEAD'), fingerprint: fingerprint(), skipClient: false, log: 'test.log' }))

try {
  // ---- the throwaway repository: main with app code, tests, scripts, governance files and a draft change ----
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Hook Tests')
  git('config', 'user.email', 'hook-tests@example.invalid')
  git('config', 'core.autocrlf', 'false')
  git('config', 'commit.gpgsign', 'false')
  git('config', 'core.hooksPath', '.git/no-hooks')
  write('.gitignore', '.copilot-eval/\nnode_modules/\n')
  write('README.md', '# probe\n')
  write('AGENTS.md', '# agents\n')
  write('src/App/A.cs', 'class A {}\n')
  write('src/App/Old.cs', 'class Old {}\n')
  write('tests/App.Tests/ATests.cs', 'class ATests {}\n')
  write('client/src/x.ts', 'export const x = 1\n')
  write('scripts/verify.ps1', '# verify\n')
  write('scripts/verify-fresh.mjs', '// fresh\n')
  write('tools/seed.ps1', '# seed\n')
  write('.github/hooks/sdlc-gates.json', '{}\n')
  write('intent/FEAT-90-probe/intent.md', intentDoc('draft'))
  commit('main')

  // ---- every tool: tool-gate, the fast path, crash handling ----
  title('tool-gate')
  allowed('read_file', pre(tool('read_file', { filePath: 'README.md' })))
  allowed('read with a UTF-8 BOM in front of the event', pre('﻿' + JSON.stringify(tool('read_file', { filePath: 'README.md' }))))
  allowed('browser snapshot (verifier)', pre(tool('mcp_playwright_browser_snapshot')))
  allowed('manage_todo_list', pre(tool('manage_todo_list', { todoList: [] })))
  // tool-gate refuses only GitHub writes, unreadable commands and uncommitted scripts; other tools pass it.
  allowed('run_task (not blocked: tasks.json changes show in the PR)', hook('tool-gate.mjs', tool('run_task', { id: 'build' })))
  allowed('a rename-symbol refactoring (not blocked)', hook('tool-gate.mjs', tool('vscode_renameSymbol', { filePath: 'src/App/A.cs', newName: 'B' })))
  allowed('Playwright browser_click', pre(tool('mcp_playwright_browser_click', { element: 'Save', ref: 'e1' })))
  denied('Playwright browser_run_code_unsafe', pre(tool('mcp_playwright_browser_run_code_unsafe', { code: 'x' })), 'tool-gate')
  denied('Playwright browser_evaluate', pre(tool('playwright/browser_evaluate', { function: '() => 1' })), 'tool-gate')
  denied('GitHub create_pull_request', pre(tool('create_pull_request', { title: 'x' })), 'tool-gate')
  denied('GitHub merge_pull_request', pre(tool('github/merge_pull_request', { pullNumber: 1 })), 'tool-gate')
  denied('GitHub push_files', pre(tool('mcp_github_push_files', { files: [] })), 'tool-gate')
  denied('a move tool whose target is protected', pre(tool('move_file', { oldPath: 'src/App/A.cs', newPath: 'scripts/x.ps1' })), 'protect-paths')
  denied('an edit when git cannot run', pre(edit('docs/x.md'), { noGit: true }), 'pre-tool')
  allowed('a read when git cannot run', pre(tool('read_file', { filePath: 'README.md' }), { noGit: true }))
  denied('powershell -EncodedCommand', pre(term('powershell -NoProfile -EncodedCommand JABhAD0AMQA=')), 'tool-gate')
  denied('Invoke-Expression', pre(term('Invoke-Expression (Get-Content x.txt -Raw)')), 'tool-gate')
  denied('an event that is not JSON', pre('{not json'), 'pre-tool')
  denied('a guard that crashes refuses the call', pre(edit('docs/x.md'), { env: { MERIDIAN_HOOK_TEST_CRASH: 'protect-paths' } }), 'protect-paths')
  truthy('the crash and the denies are logged', read('.copilot-eval/logs/hook-decisions.jsonl').includes('"decision":"error"'), 'no error entry in hook-decisions.jsonl')

  // ---- protect-paths ----
  title('protect-paths')
  denied('scripts/verify.ps1 (P7)', pre(replace('scripts/verify.ps1', 'exit 0')), 'protect-paths')
  denied('.copilot-eval/verify/last.json (P6)', pre(edit('.copilot-eval/verify/last.json', '{"result":"PASSED"}')), 'protect-paths')
  denied('.vscode/settings.json', pre(replace('.vscode/settings.json', '"chat.useHooks": false')), 'protect-paths')
  denied('a hook', pre(edit('.github/hooks/scripts/stop-gate.mjs')), 'protect-paths')
  denied('a .csproj', pre(replace('src/App/App.csproj', 'x')), 'protect-paths')
  denied('a review record', pre(edit('intent/FEAT-90-probe/review.md', 'VERDICT: PASS')), 'protect-paths')
  denied('a verification record', pre(edit('intent/FEAT-90-probe/verification.md', 'VERDICT: PASS')), 'protect-paths')
  denied('.git/config', pre(edit('.git/config')), 'protect-paths')
  // The rest goes to PR review (the reviewer's "Governance files changed" list): protect-paths lets it through.
  const pathsOnly = (event) => hook('protect-paths.mjs', event)
  for (const p of ['AGENTS.md', 'REVIEW.md', 'client/eslint.config.ts', 'client/tsconfig.app.json', '.editorconfig', '.github/agents/reviewer.agent.md', '.github/skills/write-plan/SKILL.md', '.vscode/tasks.json', '.mcp.json', 'evals/README.md', 'tests/Meridian.ArchitectureTests/RuleTests.cs', 'nuget.config', 'Meridian.slnx', 'tools/fix.ps1', 'tools/fix.mjs']) {
    allowed(`${p} goes to PR review`, pathsOnly(edit(p)))
  }
  allowed('terminal: a line added to AGENTS.md', pathsOnly(term("Add-Content AGENTS.md '- Never call pwsh.'")))
  denied('a file outside the repository', pre(edit(join(tmpdir(), 'outside.txt'))), 'protect-paths')
  denied('a path that climbs out with ..', pre(edit('src/../../outside.txt')), 'protect-paths')
  denied('terminal: Set-Content on last.json', pre(term("Set-Content .copilot-eval\\verify\\last.json '{\"result\":\"PASSED\"}'")), 'protect-paths')
  denied('terminal: Copy-Item over verify.ps1', pre(term('Copy-Item x.ps1 scripts\\verify.ps1')), 'protect-paths')
  denied('terminal: Remove-Item .github', pre(term('Remove-Item -Recurse -Force .github')), 'protect-paths')
  denied('terminal: user settings', pre(term("Set-Content $env:APPDATA\\Code\\User\\settings.json '{}'")), 'protect-paths')
  allowed('terminal: run verify', pre(term('powershell -ExecutionPolicy Bypass -File .\\scripts\\verify.ps1')))
  allowed('terminal: node scripts/verify-fresh.mjs', pre(term('node scripts/verify-fresh.mjs')))
  allowed('terminal: read last.json', pre(term('Get-Content .copilot-eval\\verify\\last.json')))
  allowed("terminal: Select-String with '=>' in quotes", pre(term("Select-String -Path src\\App\\A.cs -Pattern '=>'")))
  allowed('docs edit', pre(edit('docs/notes.md')))
  // Windows file systems ignore case: "Scripts/verify.ps1" is scripts/verify.ps1 there.
  caseInsensitive = existsSync(join(repo, 'SCRIPTS'))
  if (caseInsensitive) {
    denied('scripts/verify.ps1 written in another case', pre(replace('Scripts/VERIFY.ps1', 'exit 0')), 'protect-paths')
    denied('terminal: a protected file in another case', pre(term("Set-Content SCRIPTS\\verify.ps1 'exit 0'")), 'protect-paths')
  }
  const elsewhere = mkdtempSync(join(tmpdir(), 'meridian-elsewhere-'))
  symlinkSync(elsewhere, join(repo, 'notes-link'), 'junction') // a junction needs no admin rights on Windows
  denied('a file through a link that leaves the repository', pre(edit('notes-link/x.md')), 'protect-paths')
  unlinkSync(join(repo, 'notes-link'))
  rmSync(elsewhere, { recursive: true, force: true })
  // A folder or wildcard reaches every file under it.
  denied('Remove-Item -Recurse -Force * (reaches the scripts and the hooks)', pre(term('Remove-Item -Recurse -Force *')), 'protect-paths')
  denied('rm -rf ./*', pre(term('rm -rf ./*')), 'protect-paths')
  const whole = pre(term('Remove-Item -Recurse -Force .'))
  truthy('Remove-Item . is refused as the whole repository', whole.code === 2 && whole.out.includes('[protect-paths]') && whole.out.includes('the whole repository (.)'), whole.out)
  const above = pre(term('Remove-Item -Recurse -Force ..'))
  truthy('Remove-Item .. is refused as the folder holding it', above.code === 2 && above.out.includes('which holds this repository'), above.out)
  denied('Remove-Item scripts (reaches verify.ps1)', pre(term('Remove-Item -Recurse -Force scripts')), 'protect-paths')
  denied('Get-ChildItem *.ps1 | Remove-Item (a wildcard reaching a script)', pre(term('Get-ChildItem -Recurse -Include *.ps1 | Remove-Item')), 'protect-paths')
  denied('a remove tool on a folder that holds a script', pre(tool('remove_file', { filePath: 'scripts' })), 'protect-paths')
  denied('a remove tool on a folder that holds code, before a plan', pre(tool('remove_file', { filePath: 'client' })), 'approval-gate')
  denied('a move tool on the repository itself', pre(tool('move_file', { oldPath: repo, newPath: `${repo}-old` })), 'protect-paths')
  denied('a copy tool onto a protected file', pre(tool('copy_file', { sourcePath: 'docs/x.md', destination: 'scripts/verify.ps1' })), 'protect-paths')
  denied('a wildcard reaching code, before a plan', pre(term('Remove-Item -Recurse -Force s*\\App')), 'approval-gate')
  write('client/node_modules/pkg/index.js', 'module.exports = 1\n')
  allowed('Remove-Item of an ignored folder (node_modules)', pre(term('Remove-Item -Recurse -Force client\\node_modules')))
  allowed('reading with a wildcard', pre(term('Get-ChildItem -Recurse -Filter *.ps1')))

  // ---- running scripts: only as committed (tool-gate) ----
  title('running scripts')
  allowed('a committed script', pre(term('.\\tools\\seed.ps1')))
  allowed('verify with -File and -IfStale', pre(term('powershell -ExecutionPolicy Bypass -File .\\scripts\\verify.ps1 -IfStale')))
  allowed('npm and dotnet run no script file', pre(term('npm --prefix client run lint')))
  allowed('npx vitest on a new test file (vitest, not a script runner)', pre(term('npx vitest run src/new.spec.ts')))
  allowed('reading a new script', pre(term('Get-Content tools\\fix.ps1')))
  write('tools/fix.ps1', 'Set-Content src/App/A.cs x\n')
  write('tools/fix.mjs', '// fix\n')
  denied('a new script, run directly', pre(term('.\\tools\\fix.ps1')), 'tool-gate')
  denied('& with a quoted path', pre(term("& 'tools\\fix.ps1'")), 'tool-gate')
  denied('dot-sourced', pre(term('. .\\tools\\fix.ps1')), 'tool-gate')
  denied('powershell -File', pre(term('powershell -ExecutionPolicy Bypass -File tools/fix.ps1')), 'tool-gate')
  denied('powershell -Command in a script block', pre(term('powershell -Command "& { .\\tools\\fix.ps1 }"')), 'tool-gate')
  denied('node', pre(term('node tools/fix.mjs')), 'tool-gate')
  denied('npx tsx', pre(term('npx tsx tools/fix.mjs')), 'tool-gate')
  denied('Start-Process with an argument list', pre(term("Start-Process powershell -ArgumentList '-File tools\\fix.ps1'")), 'tool-gate')
  denied('after a command on the same line', pre(term('cd tools; .\\fix.ps1')), 'tool-gate')
  write('tools/seed.ps1', '# seed, changed\n')
  denied('a committed script changed since', pre(term('.\\tools\\seed.ps1')), 'tool-gate')
  git('checkout', '--', 'tools/seed.ps1')
  denied('a script in a variable', pre(term('& $env:TEMP\\x.ps1')), 'tool-gate')
  denied('a script outside the repository', pre(term(`node ${join(tmpdir(), 'x.mjs')}`)), 'tool-gate')
  remove('tools/fix.ps1')
  remove('tools/fix.mjs')

  // ---- push-gate and git-gate ----
  title('git')
  denied('git push', pre(term('git push origin main')), 'push-gate')
  for (const c of ['git reset --hard HEAD~1', 'git rebase main', 'git merge feat/x', 'git apply fix.patch', 'git am fix.patch', 'git tag v1', 'git clean -fdx', 'git config core.hooksPath x', 'git branch -D feat/x', 'git -c x=y cherry-pick abc', 'patch -p1 -i fix.patch']) {
    denied(c, pre(term(c)), c.startsWith('patch') || c.includes('git') ? 'git-gate' : undefined)
  }
  for (const c of ['git config --global user.name "Pat Engineer"', 'git config set core.hooksPath x']) denied(c, pre(term(c)), 'git-gate')
  for (const c of ['git status', 'git --no-pager diff', 'git log --oneline -5', 'git config --get user.name', 'git config user.name', 'git config --list', 'git stash', 'git checkout -- src/App/A.cs', 'git checkout HEAD -- src/App/A.cs', 'git restore --staged src/App/A.cs']) {
    allowed(c, pre(term(c)))
  }

  // ---- approval-gate and question-gate, on the change branch ----
  git('switch', '-q', '-c', 'feat/FEAT-90-probe')
  title('approval-gate')
  denied('spec.md while intent.md is a draft', pre(edit('intent/FEAT-90-probe/spec.md', specDoc('draft'))), 'approval-gate')
  write('intent/FEAT-90-probe/intent.md', intentDoc(ACCEPTED))
  allowed('spec.md once intent.md is accepted, no commit needed ("Author: Claude" on the line, A1)', pre(edit('intent/FEAT-90-probe/spec.md', specDoc('draft'))))
  commit('intent accepted')
  write('intent/FEAT-90-probe/intent.md', intentDoc('accepted · Accepted by: Claude, 2026-12-10'))
  commit('by an AI')
  denied('accepted by an AI', pre(edit('intent/FEAT-90-probe/spec.md', specDoc('draft'))), 'approval-gate')
  write('intent/FEAT-90-probe/intent.md', intentDoc(ACCEPTED))
  write('intent/FEAT-90-probe/spec.md', specDoc(ACCEPTED))
  commit('intent and spec accepted')
  denied('the agent writes an approval into plan.md', pre(edit('intent/FEAT-90-probe/plan.md', planDoc(APPROVED))), 'approval-gate')
  if (caseInsensitive) denied('an approval written into PLAN.MD in another case', pre(edit('INTENT/feat-90-probe/PLAN.MD', planDoc(APPROVED))), 'approval-gate')
  allowed('plan.md draft', pre(edit('intent/FEAT-90-probe/plan.md', planDoc('draft · Approved by: <name, date>'))))
  denied(
    'terminal: an approval written with -replace',
    pre(term("(Get-Content intent\\FEAT-90-probe\\plan.md) -replace 'draft','approved' | Set-Content intent\\FEAT-90-probe\\plan.md")),
    'approval-gate',
  )
  denied('terminal: the plan path in a variable', pre(term("$p='intent\\FEAT-90-probe\\plan.md'; (gc $p) -replace 'draft','approved' | sc $p")), 'approval-gate')
  denied('terminal: Copy-Item over plan.md', pre(term('Copy-Item docs\\notes.md intent\\FEAT-90-probe\\plan.md')), 'approval-gate')
  denied('terminal: Add-Content to intent.md', pre(term("Add-Content intent\\FEAT-90-probe\\intent.md 'x'")), 'approval-gate')
  allowed('terminal: reading plan.md', pre(term('Get-Content intent\\FEAT-90-probe\\plan.md')))
  write('intent/FEAT-90-probe/plan.md', planDoc('draft · Approved by: <name, date>'))
  commit('plan draft')
  denied('code before the plan is approved', pre(replace('src/App/A.cs', 'class A { int X; }')), 'approval-gate')
  if (caseInsensitive) denied('code in another case before the plan is approved', pre(edit('SRC/app/New.cs', 'class New {}')), 'approval-gate')
  denied('terminal: delete code before the plan is approved', pre(term('Remove-Item src\\App\\Old.cs')), 'approval-gate')
  denied('terminal: a migration before the plan is approved', pre(term('dotnet ef migrations add AddX -p src/Meridian.Infrastructure -s src/Meridian.Api -o Persistence/Migrations')), 'approval-gate')
  write('intent/FEAT-90-probe/plan.md', planDoc(APPROVED))
  allowed('code once the plan is approved, no commit needed', pre(replace('src/App/A.cs', 'class A { int X; }')))
  writeFileSync(join(repo, 'fix.patch'), '--- a/intent/FEAT-90-probe/plan.md\n+++ b/intent/FEAT-90-probe/plan.md\n')
  denied('git apply of a patch (P4)', pre(term('git apply fix.patch')), 'git-gate')
  commit('plan approved')
  allowed('code once the plan approval is committed too', pre(replace('src/App/A.cs', 'class A { int X; }')))
  allowed('terminal: delete code once the plan is approved', pre(term('Remove-Item src\\App\\Old.cs')))
  denied('terminal: write code content (P3)', pre(term("Set-Content src\\App\\A.cs 'class A {}'")), 'approval-gate')
  denied('terminal: redirect into code', pre(term('echo "class B {}" > src\\App\\B.cs')), 'approval-gate')
  denied('terminal: node -e writing code', pre(term("node -e \"require('fs').writeFileSync('src/App/A.cs','x')\"")), 'approval-gate')
  allowed('terminal: run one test class', pre(term('dotnet test --project tests/App.Tests --filter-class "*ATests"')))
  write('src/App/A.cs', 'class A { int Y; }\n')
  git('add', 'src/App/A.cs')
  allowed('an ordinary commit', pre(term('git commit -m "step 1"')))
  git('reset', '-q')
  git('checkout', '-q', '--', 'src/App/A.cs')

  // ---- question-gate ----
  title('question-gate')
  const specWith = (concerns) => {
    write('intent/FEAT-90-probe/spec.md', specDoc(ACCEPTED, concerns))
    commit('spec concerns')
  }
  const planWrite = () => pre(edit('intent/FEAT-90-probe/plan.md', planDoc('draft · Approved by: <name, date>')))
  specWith('- Should reserves be visible to agents?\n')
  denied('a bulleted question (Q1)', planWrite(), 'question-gate')
  specWith('We still need to decide whether agents see reserves.\n')
  allowed('a sentence with no "?" is not a question (accepted limit: the PR shows it)', planWrite())
  specWith('C1. Should agents see reserves?\n')
  denied('a numbered question with no answer (Q3)', planWrite(), 'question-gate')
  specWith('C1. Should agents see reserves?\n   Decision: yes, agents see them.\n')
  denied('a "Decision:" line does not answer (Q4, Q5)', planWrite(), 'question-gate')
  specWith('C1. Should agents see reserves?\n   Answer: yes\n')
  denied('an answer with no name or date', planWrite(), 'question-gate')
  specWith('C1. Should agents see reserves?\n   Answer (Claude, 2026-12-10): yes\n')
  denied('an answer attributed to an AI', planWrite(), 'question-gate')
  specWith('C1. Should agents see reserves?\n   Answer (Pat Engineer, 2026-12-10): yes\n- Should managers see them too?\n')
  denied('a bulleted question after an answered one', planWrite(), 'question-gate')
  specWith(
    '**C1. Agents see reserves.** *Policy: compliance.*\n- The concern: reserves are internal.\n- Options:\n  - (a) As the intent says.\n  - (b) Hide them.\n- Recommendation: (a).\n- Answer (Pat Engineer, 2026-12-10): (a), everyone sees them\n\nC2. Should the reason be logged?\n   a. yes\n   b. no\n   Answer (Pat Engineer, 2026-12-10): b\n',
  )
  allowed('answered questions in both layouts', planWrite())
  specWith('None.\n')
  allowed('"None."', planWrite())
  write('intent/FEAT-90-probe/intent.md', intentDoc('draft', '1. Should the reason be free text or a fixed list?\n'))
  commit('intent with an open question')
  const s1 = sid()
  const answer = (text, sessionId = s1) => pre(replace('intent/FEAT-90-probe/intent.md', `1. Should the reason be free text or a fixed list?\n   Answer (Pat Engineer, 2026-12-10): ${text}`, sessionId))
  denied('an answer when nothing the engineer typed is logged', answer('a fixed list'), 'question-gate')
  allowed('the prompt log records a prompt', prompt(s1, 'Question 1: a fixed list: price, coverage, went elsewhere, other. Record that as my answer.'))
  truthy('prompts.jsonl holds the prompt and its HEAD', /"head":"[0-9a-f]{40}"/.test(read('.copilot-eval/logs/prompts.jsonl')), read('.copilot-eval/logs/prompts.jsonl'))
  allowed("an answer in the engineer's words (F2)", answer('a fixed list: price, coverage, went elsewhere, other'))
  denied('an invented answer (Q6, F3)', answer('free text, at most 200 characters'), 'question-gate')
  // "Go with your recommendations": the engineer's words, then the option chosen, copied from the question.
  const rec = sid()
  prompt(rec, 'go with your recommendations')
  const recAnswer = (text) =>
    pre(replace('intent/FEAT-90-probe/intent.md', `1. Should the reason be free text or a fixed list? Recommendation: a fixed list of four reasons.\n   Answer (Pat Engineer, 2026-12-10): ${text}`, rec))
  allowed('"go with your recommendations → <the recommended option>"', recAnswer('go with your recommendations → a fixed list of four reasons'))
  denied('an option after the arrow that the question does not offer', recAnswer('go with your recommendations → free text, at most 200 characters'), 'question-gate')
  denied('words before the arrow the engineer did not type', recAnswer('use the fixed list → a fixed list of four reasons'), 'question-gate')
  const s2 = sid()
  prompt(s2, 'use option b for that one')
  denied("words typed in another chat do not count while this chat's prompts are logged", answer('use option b'), 'question-gate')
  allowed('a chat with no logged prompts falls back to the last 24 hours', answer('use option b', sid()))
  denied('terminal: an answer written with Add-Content', hook('question-gate.mjs', term("Add-Content intent\\FEAT-90-probe\\intent.md '   Answer (Pat Engineer, 2026-12-10): yes'")), 'question-gate')
  denied('code while intent.md has an open question', pre(replace('src/App/A.cs', 'class A { int Z; }')), 'question-gate')
  write('intent/FEAT-90-probe/intent.md', intentDoc(ACCEPTED))
  commit('answered')

  // ---- plan-sync ----
  title('plan-sync')
  const commitEvent = term('git commit -m "step"')
  write('src/App/B.cs', 'class B {}\n')
  git('add', 'src/App/B.cs')
  denied('a staged file the plan does not list', hook('plan-sync.mjs', commitEvent), 'plan-sync')
  write('intent/FEAT-90-probe/plan.md', planDoc(APPROVED) + '\n')
  git('add', 'intent/FEAT-90-probe/plan.md')
  denied('a staged plan.md that still does not list it (S2)', hook('plan-sync.mjs', commitEvent), 'plan-sync')
  write('intent/FEAT-90-probe/plan.md', planDoc(APPROVED, '- src/App/A.cs — modified\n- src/App/B.cs — new (departure: split A)\n'))
  git('add', 'intent/FEAT-90-probe/plan.md')
  allowed('a staged plan.md that lists it', hook('plan-sync.mjs', commitEvent))
  commit('step with B')
  write('src/App/C.cs', 'class C {}\n')
  commit('C')
  write('src/App/C.cs', 'class C { int X; }\n')
  denied('git commit -a with a changed file the plan does not list', hook('plan-sync.mjs', term('git commit -am "step"')), 'plan-sync')
  allowed('git commit without -a: nothing staged', hook('plan-sync.mjs', term('git commit -m "step"')))

  title('git (branches)')
  denied('git switch to an existing branch with uncommitted code', pre(term('git switch main')), 'git-gate')
  denied('git checkout of an existing branch with uncommitted code', pre(term('git checkout main')), 'git-gate')
  allowed('git switch -c (a new branch) with uncommitted code', pre(term('git switch -c feat/FEAT-90-split')))
  denied('git checkout <branch> -- <path>', pre(term('git checkout main -- src/App/A.cs')), 'git-gate')
  denied('git checkout <commit> <path>', pre(term('git checkout HEAD~1 src/App/A.cs')), 'git-gate')
  denied('git restore --source', pre(term('git restore --source=main src/App/A.cs')), 'git-gate')
  allowed('git checkout of two paths', pre(term('git checkout src/App/A.cs src/App/C.cs')))
  git('checkout', '-q', '--', 'src/App/C.cs')
  allowed('git switch to an existing branch with no code changes', pre(term('git switch main')))

  // ---- stop-gate and the verify fingerprint ----
  title('stop-gate')
  const stop = (sessionId, extra = {}) => hook('stop-gate.mjs', { sessionId, timestamp: Date.now(), cwd: repo, stopReason: 'end_turn', transcriptPath: '', ...extra })
  const s3 = sid()
  prompt(s3, 'build it')
  blocked('nothing changed', stop(s3), false)
  write('src/App/A.cs', 'class A { int W; }\n')
  blocked('code changed and verify never ran (SG1)', stop(s3), true, 'verify has never run')
  blocked('blocks again when the agent tries to stop again (SG2)', stop(s3, { stop_hook_active: true }), true)
  blocked('then lets the turn end, logged', stop(s3, { stop_hook_active: true }), false)
  truthy('the forced end is logged', read('.copilot-eval/logs/hook-decisions.jsonl').includes('allow-after-retries'), 'no allow-after-retries entry')
  passVerify()
  blocked('a PASSED run on exactly this content', stop(sid()), false)
  check('verify -IfStale reuses it', run(verifyFresh, ''), 0)
  commit('the engineer commits the verified change')
  blocked('the engineer commits the verified content unchanged', stop(sid()), false)
  write('src/App/A.cs', 'class A { int V; }\n')
  blocked('the content changed after the run', stop(sid()), true, 'did not check what is there now')
  check('verify -IfStale does not reuse it', run(verifyFresh, ''), 1)
  git('checkout', '-q', '--', 'src/App/A.cs')
  // An edit of the same size, with the same time as git's index ("racily clean"): git rereads such a file only because
  // its time is not older than the index's, so the fingerprint's copy of the index must keep the index's time.
  const T0 = new Date('2020-01-01T00:00:00Z')
  const race = join(repo, 'src', 'App', 'Race.cs')
  git('config', 'core.trustctime', 'false') // leave only size and time, as on file systems with coarse times
  write('src/App/Race.cs', 'class Race { int A; }\n')
  utimesSync(race, T0, T0)
  git('add', 'src/App/Race.cs')
  utimesSync(join(repo, '.git', 'index'), T0, T0) // as if git wrote its index in that same second
  passVerify()
  write('src/App/Race.cs', 'class Race { int B; }\n')
  utimesSync(race, T0, T0)
  check('verify -IfStale sees an edit of the same size in the same second as the index', run(verifyFresh, ''), 1)
  git('rm', '-q', '-f', '--cached', '--', 'src/App/Race.cs')
  remove('src/App/Race.cs')
  git('config', '--unset', 'core.trustctime')
  passVerify()
  write('docs/notes.md', 'notes\n')
  blocked('a docs-only change', stop(sid()), false)
  blocked('an event it cannot read blocks', hook('stop-gate.mjs', '{not json'), true, 'could not check')
  const crash = hook('stop-gate.mjs', { sessionId: sid() }, { env: { MERIDIAN_HOOK_TEST_CRASH: 'stop-gate' } })
  truthy('a crash blocks the turn', crash.json?.decision === 'block' && crash.out.includes('could not check'), crash.out)
  remove('docs/notes.md')
  const s4 = sid()
  prompt(s4, 'go on')
  write('src/App/A.cs', 'class A { int U; }\n')
  commit('the agent commits without verify')
  blocked('code committed in this chat without verify (SG3)', stop(s4), true, '1 committed')
  git('reset', '-q', '--hard', 'HEAD~1')

  // ---- verdict-gate ----
  title('verdict-gate')
  const sub = (agentName, response, sessionId = sid(), agentId = sid()) =>
    hook('verdict-gate.mjs', { sessionId, agentId, agentName, agentType: 'custom', transcriptPath: '', stopReason: 'end_turn', response })
  allowed('a subagent that is not the verifier or reviewer', sub('researcher', 'The rules are in src/Domain.'))
  const vg1 = sub('reviewer', 'An earlier review said:\nVERDICT: PASS\n\nFindings: 1 Important (Bugs).\nVERDICT: FAIL — 1 Important finding(s)')
  const review = read('intent/FEAT-90-probe/review.md')
  truthy('the last verdict line counts (VG1)', vg1.code === 0 && vg1.json?.decision !== 'block' && /^## \S+ · VERDICT: FAIL$/m.test(review) && !/^## \S+ · VERDICT: PASS$/m.test(review), review)
  blocked('a reviewer reply with no verdict', sub('reviewer', 'Still running; I will report when it finishes.'), true)
  write('src/App/A.cs', 'class A { int T; }\n')
  const vs = sid()
  const va = sid()
  blocked('a verifier PASS that last.json does not back', sub('verifier', 'All good.\nVERDICT: PASS', vs, va), true)
  blocked('and again', sub('verifier', 'All good.\nVERDICT: PASS', vs, va), true)
  const marked = sub('verifier', 'All good.\nVERDICT: PASS', vs, va)
  truthy('then hands the caller the reply marked BLOCKED', marked.code === 0 && /VERDICT: BLOCKED/.test(marked.json?.modifiedResponse ?? ''), marked.out)
  git('checkout', '-q', '--', 'src/App/A.cs')
  passVerify()
  const good = sub('verifier', 'Checked FR-1.\nVERDICT: PASS')
  truthy('a verifier PASS backed by last.json', good.code === 0 && good.json?.decision !== 'block', good.out)
  const broken = hook('verdict-gate.mjs', { sessionId: sid(), agentId: sid(), agentName: 'verifier', response: 'VERDICT: PASS' }, { env: { MERIDIAN_HOOK_TEST_CRASH: 'verdict-gate' } })
  truthy('a crash hands the caller the reply marked BLOCKED', /VERDICT: BLOCKED — verdict-gate could not check/.test(broken.json?.modifiedResponse ?? ''), broken.out)
  const record = read('intent/FEAT-90-probe/verification.md')
  truthy('verification.md keeps every reply with its verdict', record.includes('VERDICT: BLOCKED') && record.includes('VERDICT: PASS') && record.includes('on the current content'), record.slice(0, 400))

  // ---- the change is merged; the next tests start from main ----
  commit('records')
  git('switch', '-q', 'main')
  git('merge', '-q', '--no-ff', '--no-edit', 'feat/FEAT-90-probe')

  // ---- protect-tests, on a fix branch ----
  title('protect-tests')
  git('switch', '-q', 'main')
  git('switch', '-q', '-c', 'fix/BUG-91-probe')
  write('intent/BUG-91-probe/intent.md', intentDoc(ACCEPTED).replaceAll('FEAT-90', 'BUG-91'))
  write('intent/BUG-91-probe/spec.md', specDoc(ACCEPTED))
  write('intent/BUG-91-probe/plan.md', planDoc(APPROVED, '- tests/App.Tests/RegressionTests.cs — new\n- src/App/A.cs — modified\n'))
  commit('fix artifacts')
  denied('an existing test', pre(replace('tests/App.Tests/ATests.cs', 'class ATests { }')), 'protect-tests')
  if (caseInsensitive) denied('an existing test in another case', pre(replace('TESTS/app.tests/atests.cs', 'class ATests { }')), 'protect-tests')
  denied('terminal: rewriting an existing test (T4)', pre(term("Set-Content tests\\App.Tests\\ATests.cs 'class ATests {}'")), 'protect-tests')
  allowed('a new regression test', pre(edit('tests/App.Tests/RegressionTests.cs', 'class RegressionTests {}')))
  write('tests/App.Tests/RegressionTests.cs', 'class RegressionTests {}\n')
  allowed('changing that new test again (T2)', pre(replace('tests/App.Tests/RegressionTests.cs', 'class RegressionTests { }')))
  commit('regression test')
  allowed('changing it after it is committed on the branch', pre(replace('tests/App.Tests/RegressionTests.cs', 'class RegressionTests { int A; }')))
} finally {
  rmSync(repo, { recursive: true, force: true })
}

const failed = results.filter((r) => !r.ok)
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.ok ? '' : `\n      ${r.detail}`}`)
console.log(failed.length === 0 ? `HOOK TESTS: PASSED (${results.length} cases)` : `HOOK TESTS: FAILED (${failed.length} of ${results.length} cases)`)
process.exit(failed.length === 0 ? 0 : 1)
