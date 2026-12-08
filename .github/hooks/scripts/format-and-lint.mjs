// Stage 3 · Hooks as build-time guardrails — run the formatter and linter after file edits so drift never
// accumulates. Fast and scoped to the file that changed; never blocks (postToolUse).
// Speed matters: this runs after every edit. Prettier and ESLint are started straight from client/node_modules with
// this Node (no npx lookup, no cmd.exe shell on Windows) and in parallel; the ESLint config skips formatting rules,
// so the two never fight over the same lines.
// C# is not formatted here: `dotnet format` takes ~15 s per call on Windows. scripts/verify.ps1 formats the changed
// .cs files once instead.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { isFileEdit, readEvent, record, relativePath } from './lib.mjs'

const exec = promisify(execFile)
const e = readEvent()
if (!isFileEdit(e)) process.exit(0)
const paths = [...new Set(e.filePaths.map(relativePath))].filter((p) => existsSync(p))
if (paths.length === 0) process.exit(0)

const run = async (cmd, args, cwd) => {
  try {
    await exec(cmd, args, { cwd, timeout: 60_000, windowsHide: true, shell: cmd === 'npx' && process.platform === 'win32' })
    return 'ok'
  } catch (err) {
    return String(err.stdout || err.message).slice(0, 2000)
  }
}
/** A client tool run with this Node from client/node_modules; npx only if the package is not installed. */
const clientTool = (bin, pkg, args) => (existsSync(join('client', bin)) ? run(process.execPath, [bin, ...args], 'client') : run('npx', [pkg, ...args], 'client'))

const problems = []
await Promise.all(
  paths.map(async (path) => {
    let result = 'skipped'
    if (/^client\/.+\.(ts|vue|js|mjs|json|css)$/.test(path)) {
      const rel = path.slice('client/'.length)
      const [, lint] = await Promise.all([
        clientTool('node_modules/prettier/bin/prettier.cjs', 'prettier', ['--write', rel]),
        /\.(ts|vue)$/.test(rel) ? clientTool('node_modules/eslint/bin/eslint.js', 'eslint', ['--fix', rel]) : Promise.resolve('formatted'),
      ])
      result = lint
    }
    const ok = result === 'ok' || result === 'formatted' || result === 'skipped'
    record('format-and-lint', ok ? 'ok' : 'issues', { path, result })
    if (!ok) problems.push(`Lint issues remain in ${path}:\n${result}`)
  }),
)
// Surface remaining lint problems to the agent without blocking (top level: Copilot; hookSpecificOutput: Claude Code).
if (problems.length > 0) {
  const additionalContext = problems.join('\n\n')
  process.stdout.write(JSON.stringify({ additionalContext, hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext } }))
}
process.exit(0)
