// Collects the repository facts the evaluator needs: the change's artifacts, the diff, the commit timeline and the
// playbook configuration that was available to Copilot. Read-only; uses only local git.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// An acceptance only counts when a person gave it: a header line naming an AI or "self-approved" does not.
const NOT_AI = String.raw`^(?!.*(?:\b(?:claude|copilot|gpt|openai|anthropic|assistant|ai|llm|bot)\b|self[\s-]?approv))`
export const APPROVED = new RegExp(`${NOT_AI}.*Approved by:\\s*(?!<)[^\\s<·][^\\n]*`, 'im')
export const ACCEPTED = new RegExp(`${NOT_AI}.*Status:\\s*accepted\\b`, 'im')
/** The artifact carries an acceptance that an AI gave itself. */
export const SELF_APPROVED = /^(?=.*(?:Status:\s*(?:accepted|approved)|Approved by:)).*(?:\b(?:claude|copilot|gpt|openai|anthropic|assistant|ai|llm|bot)\b|self[\s-]?approv)/im

function git(root, ...args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).trimEnd()
  } catch {
    return null
  }
}

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)

function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text ?? '')
  const out = {}
  for (const line of (m?.[1] ?? '').split('\n')) {
    const kv = /^([\w-]+):\s*(.*)$/.exec(line)
    if (kv) out[kv[1]] = kv[2].trim()
  }
  return out
}

export function parseUnifiedDiff(diffText) {
  const added = {}
  const removed = {}
  let file = null
  for (const line of (diffText ?? '').split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line.slice(4).replace(/^b\//, '')
      if (file === '/dev/null') file = null
    } else if (line.startsWith('--- ')) {
      const from = line.slice(4).replace(/^a\//, '')
      if (from !== '/dev/null') file = from
    } else if (file && line.startsWith('+') && !line.startsWith('+++')) {
      ;(added[file] ??= []).push(line.slice(1))
    } else if (file && line.startsWith('-') && !line.startsWith('---')) {
      ;(removed[file] ??= []).push(line.slice(1))
    }
  }
  return { added, removed }
}

function findChangeFolder(root, branch, explicit) {
  if (explicit) return { folder: explicit.replace(/\\/g, '/').replace(/\/$/, ''), how: 'given with --change' }
  const intentDir = join(root, 'intent')
  if (!existsSync(intentDir)) return { folder: null, how: 'no intent/ folder' }
  const folders = readdirSync(intentDir).filter((d) => !d.startsWith('_') && statSync(join(intentDir, d)).isDirectory())
  const id = /^(?:feat|feature|fix|bugfix)\/([A-Za-z]+-\d+)/.exec(branch ?? '')?.[1]?.toUpperCase()
  const byBranch = id && folders.find((d) => d.toUpperCase().startsWith(`${id}-`))
  if (byBranch) return { folder: `intent/${byBranch}`, how: `matched branch ${branch}` }
  const latest = folders.sort((a, b) => statSync(join(intentDir, b)).mtimeMs - statSync(join(intentDir, a)).mtimeMs)[0]
  return latest ? { folder: `intent/${latest}`, how: 'most recently modified (branch did not name a change id)' } : { folder: null, how: 'no change folders' }
}

export function gatherRepo({ root, base = 'main', change } = {}) {
  const branch = git(root, 'branch', '--show-current') || 'detached'
  const baseExists = git(root, 'rev-parse', '--verify', '--quiet', base) !== null
  const mergeBase = baseExists && branch !== base ? git(root, 'merge-base', base, 'HEAD') : git(root, 'rev-parse', '--verify', '--quiet', 'HEAD')
  const scope = baseExists && branch !== base ? `branch '${branch}' vs '${base}' (committed + uncommitted)` : 'uncommitted changes only'

  const changedFiles = []
  if (mergeBase) {
    for (const line of (git(root, 'diff', '--name-status', '-M', mergeBase) ?? '').split('\n').filter(Boolean)) {
      const parts = line.split('\t')
      changedFiles.push({ status: parts[0][0], path: parts[parts.length - 1] })
    }
  }
  const untracked = (git(root, 'ls-files', '--others', '--exclude-standard') ?? '').split('\n').filter(Boolean)
  for (const path of untracked) changedFiles.push({ status: 'A', path })

  const { added, removed } = parseUnifiedDiff(mergeBase ? git(root, 'diff', '-U0', '-M', mergeBase) : '')
  for (const path of untracked) {
    const full = join(root, path)
    if (statSync(full).size < 300_000) added[path] = readFileSync(full, 'utf8').split('\n')
  }

  const commits = []
  if (mergeBase && branch !== base) {
    const log = git(root, 'log', '--reverse', '--format=@@%H|%cI', '--name-only', `${mergeBase}..HEAD`) ?? ''
    for (const block of log.split('@@').filter((b) => b.trim())) {
      const [head, ...files] = block.trim().split('\n')
      const [sha, ts] = head.split('|')
      commits.push({ sha, ts, files: files.filter(Boolean) })
    }
  }

  const { folder, how } = findChangeFolder(root, branch, change)
  const artifacts = {}
  const artifactTimeline = {}
  for (const name of ['intent', 'spec', 'plan']) {
    const rel = folder ? `${folder}/${name}.md` : null
    artifacts[name] = rel ? read(join(root, rel)) : null
    // First commit containing the artifact, and first commit where it is accepted/approved.
    const touching = commits.filter((c) => rel && c.files.includes(rel))
    const firstCommit = touching[0]?.ts ?? null
    let approvedAt = null
    for (const c of touching) {
      const content = git(root, 'show', `${c.sha}:${rel}`) ?? ''
      if ((name === 'plan' ? APPROVED : ACCEPTED).test(content)) {
        approvedAt = c.ts
        break
      }
    }
    artifactTimeline[name] = { path: rel, firstCommit, approvedAt }
  }
  const firstCodeCommit = commits.find((c) => c.files.some((f) => /^(src|client\/src|tests)\//.test(f)))?.ts ?? null

  const skillsDir = join(root, '.github', 'skills')
  const availableSkills = existsSync(skillsDir)
    ? readdirSync(skillsDir)
        .filter((d) => existsSync(join(skillsDir, d, 'SKILL.md')))
        .map((d) => ({ name: d, ...frontmatter(read(join(skillsDir, d, 'SKILL.md'))) }))
    : []
  // Copilot custom agents (.github/agents/<name>.agent.md).
  const agentsDir = join(root, '.github', 'agents')
  const availableAgents = existsSync(agentsDir)
    ? readdirSync(agentsDir)
        .filter((f) => f.endsWith('.agent.md'))
        .map((f) => ({ file: f, ...frontmatter(read(join(agentsDir, f))) }))
    : []

  return {
    root,
    branch,
    base,
    scope,
    changedFiles,
    added,
    removed,
    commits,
    changeFolder: folder,
    changeFolderHow: how,
    artifacts,
    artifactTimeline,
    firstCodeCommit,
    availableSkills,
    availableAgents,
    config: {
      agentsMd: existsSync(join(root, 'AGENTS.md')),
      claudeMd: existsSync(join(root, 'CLAUDE.md')),
      hooks: existsSync(join(root, '.github', 'hooks', 'sdlc-gates.json')),
      evaluatorHooks: existsSync(join(root, '.github', 'hooks', 'copilot-evaluator.json')),
      mcp: existsSync(join(root, '.mcp.json')),
      review: existsSync(join(root, 'REVIEW.md')),
    },
  }
}
