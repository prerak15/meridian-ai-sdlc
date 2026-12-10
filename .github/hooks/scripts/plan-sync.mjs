// Stage 3 · Plan mode — "When implementation departs from the plan, update plan.md in the same commit.
// Consider using a hook to enforce synchronization between the two."
// Before the agent's `git commit`, every code file it commits (src/, client/src/, tests/) must be listed in the change's
// plan.md as it will be after the commit: the staged plan.md when plan.md is staged too, else the committed one.
// `git commit -a` counts every changed tracked file. The engineer's own commits are not checked here; the reviewer
// lists unplanned files for the PR.
import { allow, changeFolder, CODE, deny, git, GIT_COMMIT, isCommand, readEvent } from './lib.mjs'

const e = readEvent()
if (!isCommand(e) || !GIT_COMMIT.test(e.command)) allow()

let staged = git('diff', '--cached', '--name-only').split('\n').filter(Boolean)
// `git commit -a` / `--all` also commits every changed tracked file.
if (/\s-[A-Za-z]*a[A-Za-z]*(?=\s|$)|\s--all\b/.test(e.command.replace(/'[^']*'|"(?:[^"`]|`.)*"/g, ' '))) {
  staged = [...new Set([...staged, ...git('diff', '--name-only').split('\n').filter(Boolean)])]
}
const code = staged.filter((f) => CODE.test(f))
if (code.length === 0) allow()

const folder = changeFolder()
if (!folder) {
  deny('plan-sync', `Committing code on '${git('branch', '--show-current')}' but no intent/<ID>-*/plan.md matches the branch. Name the branch feat/<ID>-<slug> (or fix/<ID>-<slug>) and commit the approved plan.md first.`)
}
const planPath = `intent/${folder}/plan.md`
const plan = (staged.includes(planPath) ? git('show', `:${planPath}`) : git('show', `HEAD:${planPath}`)).replaceAll('\\', '/')
const unplanned = code.filter((f) => !plan.includes(f))
if (unplanned.length > 0) {
  deny('plan-sync', `These staged files are not in ${planPath} "Files that change": ${unplanned.join(', ')}. Add them to plan.md, with why the work departs from the plan, and stage plan.md in the same commit; or unstage them.`)
}
allow()
