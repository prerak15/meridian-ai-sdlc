// Stage 3 · Hooks as build-time guardrails — run the formatter and linter after file edits so drift never
// accumulates. Fast and scoped to the file that changed; never blocks (PostToolUse).
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isFileEdit, readEvent, record, relativePath } from './lib.mjs'

const e = readEvent()
if (!isFileEdit(e)) process.exit(0)
const path = relativePath(e.filePath)
if (!existsSync(path)) process.exit(0)

const run = (cmd, args, cwd) => {
  try {
    execFileSync(cmd, args, { cwd, stdio: 'pipe', shell: process.platform === 'win32', timeout: 60_000 })
    return 'ok'
  } catch (err) {
    return String(err.stdout ?? err.message).slice(0, 2000)
  }
}

let result = 'skipped'
if (/^client\/.+\.(ts|vue|js|mjs|json|css)$/.test(path)) {
  const rel = path.slice('client/'.length)
  run('npx', ['prettier', '--write', rel], 'client')
  result = /\.(ts|vue)$/.test(rel) ? run('npx', ['eslint', '--fix', rel], 'client') : 'formatted'
} else if (/\.cs$/.test(path)) {
  result = run('dotnet', ['format', 'whitespace', '--folder', '--include', path], '.')
}
record('format-and-lint', result === 'ok' || result === 'formatted' || result === 'skipped' ? 'ok' : 'issues', { path, result })
if (result !== 'ok' && result !== 'formatted' && result !== 'skipped') {
  // Surface remaining lint problems to the agent without blocking.
  process.stdout.write(JSON.stringify({ additionalContext: `Lint issues remain in ${path}:\n${result}` }))
}
process.exit(0)
