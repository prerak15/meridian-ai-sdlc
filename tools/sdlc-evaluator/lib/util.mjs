// Shared helpers: cross-platform process running with timing, frontmatter parsing, small file utilities.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const isWin = process.platform === 'win32'

/** Check result shape used by every section of the report. */
export const check = (id, title, status, detail = '') => ({ id, title, status, detail })
export const PASS = 'pass'
export const WARN = 'warn'
export const FAIL = 'fail'
export const SKIP = 'skip'

export function read(root, rel) {
  const p = join(root, rel)
  return existsSync(p) ? readFileSync(p, 'utf8') : null
}

export function isExecutable(path) {
  if (isWin) return existsSync(path)
  try {
    return (statSync(path).mode & 0o111) !== 0
  } catch {
    return false
  }
}

/** Minimal YAML-ish frontmatter: `key: value` lines between leading `---` fences. */
export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text ?? '')
  if (!m) return null
  const data = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line)
    if (kv) data[kv[1]] = kv[2].trim()
  }
  return data
}

/** VS Code settings are JSONC: strip whole-line and trailing comments that are not inside strings, then parse. */
export function parseJsonc(text) {
  let out = ''
  let inStr = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inStr) {
      out += c
      if (c === '\\') out += text[++i] ?? ''
      else if (c === '"') inStr = false
    } else if (c === '"') {
      inStr = true
      out += c
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++
      out += '\n'
    } else out += c
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'))
}

export function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' })
  return r.status === 0 ? r.stdout.trim() : ''
}

/** Runs a command, measuring wall-clock time. npm/npx/dotnet resolve through the shell on Windows (.cmd shims). */
export function runTimed(cmd, args, { cwd, timeoutMs = 15 * 60_000, env } = {}) {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint()
    const child = spawn(cmd, args, { cwd, shell: isWin, env: { ...process.env, ...env } })
    let output = ''
    const collect = (d) => {
      output += d
      if (output.length > 400_000) output = output.slice(-200_000)
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    const timer = setTimeout(() => child.kill(), timeoutMs)
    const done = (code) => {
      clearTimeout(timer)
      resolve({ code, ms: Number(process.hrtime.bigint() - started) / 1e6, output })
    }
    child.on('error', (err) => {
      output += String(err)
      done(127)
    })
    child.on('close', (code) => done(code ?? 1))
  })
}

export const fmtMs = (ms) => (ms == null ? '—' : ms < 1000 ? `${Math.round(ms)} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60_000)} m ${Math.round((ms % 60_000) / 1000)} s`)
export const fmtInt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'))
export const fmtUsd = (n) => (n == null ? '—' : n < 0.01 && n > 0 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`)

export function rollup(checks) {
  const scored = checks.filter((c) => c.status !== SKIP)
  const score = scored.length ? scored.reduce((s, c) => s + (c.status === PASS ? 1 : c.status === WARN ? 0.5 : 0), 0) / scored.length : 1
  const status = checks.some((c) => c.status === FAIL) ? FAIL : checks.some((c) => c.status === WARN) ? WARN : PASS
  return { score, status, pass: checks.filter((c) => c.status === PASS).length, total: scored.length }
}
