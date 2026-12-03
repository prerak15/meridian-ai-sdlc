// Stage 4 · Give Claude a feedback loop — the agent fixing code must not weaken the check on that code.
// On fix/* branches (a bug-fix task), existing test files cannot be edited; new tests may be added.
import { existsSync } from 'node:fs'
import { allow, deny, git, isFileEdit, readEvent, relativePath } from './lib.mjs'

const e = readEvent()
if (!isFileEdit(e)) allow()
const branch = git('branch', '--show-current')
if (!/^(fix|bugfix|hotfix)\//.test(branch)) allow()

for (const path of e.filePaths.map(relativePath)) {
  const isTest = /^tests\/|\/__tests__\/|\.spec\.ts$|Tests?\.cs$/.test(path)
  if (isTest && existsSync(path)) {
    deny('protect-tests', `${path} is an existing test and this is a fix task (branch ${branch}). Write a new failing test that reproduces the bug, then fix the code — not the test.`)
  }
}
allow()
