// Stage 5 · Hooks as approval gates — the agent acts up to the gate and cannot pass it.
// Here Deploy is local review only and no code or data may leave the machine, so the gate blocks anything
// that publishes: pushing, adding remotes, GitHub CLI, publishing packages, deploying.
import { allow, deny, isCommand, readEvent } from './lib.mjs'

const e = readEvent()
if (!isCommand(e)) allow()
const c = e.command

const at = String.raw`(?:^|[\s;&|(])`
const gated = [
  [new RegExp(`${at}git\\s+(?:-\\S+\\s+(?:[^-\\s]\\S*\\s+)?)*push\\b`), 'git push'],
  [new RegExp(`${at}git\\s+(?:-\\S+\\s+)*remote\\s+(?:add|set-url)\\b`), 'adding or changing a git remote'],
  [new RegExp(`${at}gh\\s+\\w+`), 'GitHub CLI'],
  [new RegExp(`${at}(?:npm|dotnet)\\s+(?:publish|nuget\\s+push)\\b`), 'publishing a package'],
  [new RegExp(`${at}(?:npm|pnpm|yarn)\\s+(?:run\\s+)?deploy\\b|${at}(?:az|azd|kubectl|helm|terraform|swa|func)\\s[^|;&]*\\b(?:deploy|apply|publish|up)\\b`), 'deployment'],
]
for (const [re, what] of gated) {
  if (re.test(c)) deny('push-gate', `${what} is not allowed: nothing leaves this machine. Stop here, run the local review (reviewer subagent against REVIEW.md) and report the results to the engineer.`)
}
allow()
