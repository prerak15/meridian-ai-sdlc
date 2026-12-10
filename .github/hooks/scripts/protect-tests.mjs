// Stage 4 · Give Claude a feedback loop — the agent fixing code must not weaken the check on that code.
// On fix/* branches (a bug-fix task), test files that existed where the branch left main cannot be changed, with the
// edit tools or from a terminal. New test files may be added and changed, the regression test included; a new test
// for an existing class goes in a new file.
import { allow, branchBase, deny, git, isCommand, isFileEdit, readEvent, relativePath, terminalWrites, withReach } from './lib.mjs'

const e = readEvent()
const branch = git('branch', '--show-current')
if (!/^(fix|bugfix|hotfix)\//.test(branch)) allow()

// Without main to compare with, the last commit stands in for the branch point (tests committed on the branch count).
const base = branchBase() || git('rev-parse', 'HEAD')
const isTest = (p) => /^tests(\/|$)|\/__tests__\/|\.(spec|test)\.ts$|Tests?\.cs$/.test(p)
// ls-tree prints the path when it exists in the base commit (a file or a folder).
const existedBefore = (p) => isTest(p) && base !== '' && git('ls-tree', '--name-only', base, '--', p) !== ''
const refuse = (p) =>
  deny('protect-tests', `${p} is a test that existed before this fix (branch ${branch}). Write a new failing test in a new file that reproduces the bug, then fix the code — not the existing tests.`)

if (isFileEdit(e)) {
  for (const path of withReach(e.filePaths.map(relativePath))) if (existedBefore(path)) refuse(path)
}
if (isCommand(e)) {
  const w = terminalWrites(e.command)
  if (w.any) for (const path of w.paths) if (existedBefore(path)) refuse(path)
}
allow()
