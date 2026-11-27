// Stage 3 · Plan mode — "When implementation departs from the plan, update plan.md in the same commit.
// Consider using a hook to enforce synchronization between the two."
// Runs before `git commit`: staged code files must be listed in the change's plan.md, or plan.md must be staged too.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { allow, deny, git, isCommand, readEvent } from './lib.mjs'

const e = readEvent()
if (!isCommand(e) || !/\bgit\b[^|;&]*\bcommit\b/.test(e.command)) allow()

const staged = git('diff', '--cached', '--name-only').split('\n').filter(Boolean)
const code = staged.filter((f) => /^(src|client\/src|tests)\//.test(f))
if (code.length === 0) allow()

const branch = git('branch', '--show-current')
const id = /^(?:feat|feature|fix|bugfix)\/([A-Za-z]+-\d+)/.exec(branch)?.[1]?.toUpperCase()
const folder = id && existsSync('intent') ? readdirSync('intent').find((d) => d.toUpperCase().startsWith(`${id}-`)) : undefined
if (!folder) {
  deny('plan-sync', `Committing code on '${branch}' but no intent/<ID>-*/plan.md matches the branch. Name the branch feat/<ID>-<slug> and commit the approved plan.md first.`)
}

const planPath = join('intent', folder, 'plan.md').replaceAll('\\', '/')
if (staged.includes(planPath)) allow()
const plan = existsSync(planPath) ? readFileSync(planPath, 'utf8') : ''
const unplanned = code.filter((f) => !plan.includes(f))
if (unplanned.length > 0) {
  deny('plan-sync', `These staged files are not in ${planPath} "Files that change": ${unplanned.join(', ')}. Update plan.md in the same commit (explain the departure) or unstage them.`)
}
allow()
