// Stage 5 · AGENTS.md: "Git: never push, merge, rebase, tag, reset or write to GitHub". push-gate refuses what
// publishes; this refuses what rewrites history or git's settings, and what changes files past the edit tools:
//   - merge, rebase, reset, cherry-pick, revert, pull, am, apply, tag, notes, update-ref, commit-tree, filter-branch,
//     replace, clean, gc/prune, deleting or forcing branches, and `patch`;
//   - `git config` that sets or removes a value (reading one, `git config user.name`, is fine);
//   - file content from another commit: `git checkout <ref> -- <path>`, `git restore --source <ref>` (HEAD is fine);
//   - switching to another existing branch while code changes are uncommitted: they would arrive on a branch whose
//     approved plan does not cover them.
// Read-only git and add, commit, stash, creating a branch, restoring files from HEAD, rm and mv stay open (commit,
// stash and branches only when the engineer asks).
import { allow, CODE, deny, git, isCommand, readEvent, uncommittedCode } from './lib.mjs'

const at = String.raw`(?:^|[\s;&|(])`
const sub = String.raw`git\s+(?:-\S+\s+(?:[^-\s]\S*\s+)?)*`
const rules = [
  [new RegExp(`${at}${sub}(?:merge|rebase|reset|cherry-pick|revert|pull|am|apply|tag|notes|update-ref|commit-tree|filter-branch|filter-repo|replace|fast-import|clean|gc|prune)\\b`, 'i'), 'rewrites history or the working tree past the edit tools'],
  [new RegExp(`${at}${sub}reflog\\s+(?:expire|delete)\\b`, 'i'), 'deletes history'],
  [new RegExp(`${at}${sub}branch\\b[^|;&\\n]*\\s(?:-[dDfmMcC]\\b|--(?:delete|force|move|copy)\\b)`, 'i'), 'deletes, moves or forces a branch'],
  [new RegExp(`${at}${sub}(?:checkout\\b[^|;&\\n]*\\s-B\\b|switch\\b[^|;&\\n]*\\s(?:-C\\b|--force-create\\b))`), 'resets a branch'],
  [/(?:^|[;|&(\n])\s*patch(?:\.exe)?\s/i, 'applies a patch past the edit tools'],
]

/** The words after each `git <subcommand>` in the command, quoted text kept as one word. */
function invocations(command, subcommand) {
  const out = []
  for (const m of command.matchAll(new RegExp(`${at}${sub}${subcommand}\\b([^|;&\\n]*)`, 'gi'))) {
    out.push([...m[1].matchAll(/'[^']*'|"(?:[^"`]|`.)*"|\S+/g)].map((w) => w[0]))
  }
  return out
}

/** `git config` that sets, adds or removes a value (two plain words after the options, or a write option). */
const configWrites = (command) =>
  invocations(command, 'config').some((args) => {
    if (/^(set|unset|rename-section|remove-section|edit)$/i.test(args[0] ?? '')) return true
    if (/^(get|list)$/i.test(args[0] ?? '')) return false
    if (args.some((a) => /^(?:--(?:add|unset|unset-all|replace-all|rename-section|remove-section|edit)|-e)$/i.test(a))) return true
    return args.filter((a) => !a.startsWith('-')).length >= 2
  })

/** A word git reads as a commit (a branch, tag, HEAD~2, a hash), as `git checkout` itself decides. */
const isCommit = (word) => word === '-' || git('rev-parse', '--verify', '--quiet', `${word.replace(/^["']|["']$/g, '')}^{commit}`) !== ''

/** `git checkout <ref> -- <path>`, `git checkout <ref> <path>` or `git restore --source <ref>` with a ref other than HEAD. */
const fromOtherCommit = (command) =>
  invocations(command, 'checkout').some((args) => {
    if (args.some((a) => /^-[bB]$|^--orphan$/.test(a))) return false
    const dash = args.indexOf('--')
    const words = (dash === -1 ? args : args.slice(0, dash)).filter((a) => !a.startsWith('-'))
    const ref = dash !== -1 || (words.length >= 2 && isCommit(words[0])) ? words[0] : undefined
    return ref !== undefined && ref !== 'HEAD'
  }) ||
  invocations(command, 'restore').some((args) => {
    const i = args.findIndex((a) => /^(?:-s|--source)(?:=|$)/.test(a) || /^-s\S/.test(a))
    if (i === -1) return false
    const value = /^(?:--source=|-s)(.+)$/.exec(args[i])?.[1] ?? args[i + 1]
    return value !== 'HEAD'
  })

/** Switching to a branch or commit that already exists: `git switch <branch>`, `git checkout <branch>` (not -c/-b). */
const switchesBranch = (command) =>
  invocations(command, 'switch').some((args) => !args.some((a) => /^(?:-c|--create|--orphan)$/.test(a)) && args.some((a) => a === '-' || !a.startsWith('-'))) ||
  invocations(command, 'checkout').some((args) => {
    if (args.includes('--') || args.some((a) => /^-[bB]$|^--orphan$/.test(a))) return false
    const words = args.filter((a) => a === '-' || !a.startsWith('-'))
    return words.length === 1 && isCommit(words[0])
  })

const refuse = (what) =>
  deny('git-gate', `This git command ${what}. AGENTS.md: the agent never merges, rebases, tags or resets, and changes files only with the edit tools. History, branches and git settings are the engineer's; ask them.`)

const e = readEvent()
if (!isCommand(e)) allow()
const c = e.command
for (const [re, what] of rules) if (re.test(c)) refuse(what)
if (configWrites(c)) refuse("changes git's settings")
if (fromOtherCommit(c)) refuse('brings file content from another commit past the edit tools')
if (switchesBranch(c)) {
  const code = uncommittedCode().filter((p) => CODE.test(p))
  if (code.length > 0) {
    refuse(`switches branch while code changes are uncommitted (${code.slice(0, 5).join(', ')}${code.length > 5 ? ' …' : ''}): they would arrive on a branch whose plan does not cover them`)
  }
}
allow()
