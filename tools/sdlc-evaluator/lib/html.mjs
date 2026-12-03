// Renders the evaluation as one self-contained HTML file (no external assets; light and dark themes).
import { fmtInt, fmtMs, fmtUsd, rollup } from './util.mjs'

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const LABEL = { pass: 'Pass', warn: 'Warn', fail: 'Fail', skip: 'Skip' }
const pill = (s) => `<span class="pill ${s}">${LABEL[s] ?? esc(s)}</span>`
const pct = (x) => `${Math.round(x * 100)}%`
const date = (t) => (t ? new Date(t).toISOString().replace('T', ' ').slice(0, 16) : '—')
const tokensOf = (u) => u.input + u.output + u.cacheRead + u.cacheWrite5m + u.cacheWrite1h

function checksTable(checks) {
  return `<table><thead><tr><th>Check</th><th class="c">Result</th><th>Detail</th></tr></thead><tbody>${checks
    .map((c) => `<tr><td>${esc(c.title)}</td><td class="c">${pill(c.status)}</td><td class="muted">${esc(c.detail)}</td></tr>`)
    .join('')}</tbody></table>`
}

function card(label, value, sub, status) {
  return `<div class="card ${status ?? ''}"><div class="label">${esc(label)}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`
}

function sparkline(history) {
  const pts = history.filter((h) => h.totalMs)
  if (pts.length < 2) return '<p class="muted">Trend appears after the second timed run.</p>'
  const w = 560
  const h = 90
  const max = Math.max(...pts.map((p) => p.totalMs))
  const x = (i) => 8 + (i * (w - 16)) / (pts.length - 1)
  const y = (v) => h - 10 - ((h - 24) * v) / max
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.totalMs).toFixed(1)}`).join(' ')
  const dots = pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.totalMs).toFixed(1)}" r="3.5" class="${p.passed ? 'dot-pass' : 'dot-fail'}"><title>${esc(date(p.ts))} · ${fmtMs(p.totalMs)} · ${p.passed ? 'passed' : 'failed'}</title></circle>`).join('')
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="Total test time over the last ${pts.length} runs"><path d="${line}" class="spark-line"/>${dots}<text x="${w - 8}" y="12" text-anchor="end" class="axis">max ${fmtMs(max)}</text></svg>`
}

export function renderHtml(r) {
  const { meta, stages, agents, hooks, timing, tokens } = r
  const stageRoll = rollup(stages.stages.map((s) => ({ status: s.status })))
  const hookCases = hooks.cases
  const hookPass = hookCases.filter((c) => c.status === 'pass').length
  const hookConfigFail = [...hooks.configChecks, ...hooks.timingChecks].filter((c) => c.status === 'fail').length
  const agentRolls = agents.map((a) => ({ ...a, ...rollup(a.checks) }))
  const agentsOk = agentRolls.filter((a) => a.status !== 'fail').length
  const cc = tokens.claude
  const overall = r.overall

  // ---- Test timing
  let timingHtml = '<p class="muted">Tests were not run (<code>--skip-tests</code>).</p>'
  if (timing) {
    const max = Math.max(...timing.results.map((s) => s.ms ?? 0), 1)
    const totals = timing.results.reduce((a, s) => ({ passed: a.passed + (s.counts?.passed ?? 0), failed: a.failed + (s.counts?.failed ?? 0), skipped: a.skipped + (s.counts?.skipped ?? 0) }), { passed: 0, failed: 0, skipped: 0 })
    timingHtml = `
      <div class="cards">
        ${card('Total time', fmtMs(timing.run.totalMs), `${timing.results.length} steps`, timing.run.passed ? 'pass' : 'fail')}
        ${card('Tests passed', fmtInt(totals.passed), `${fmtInt(totals.failed)} failed · ${fmtInt(totals.skipped)} skipped`, totals.failed ? 'fail' : 'pass')}
        ${card('Slowest step', esc(timing.results.slice().sort((a, b) => (b.ms ?? 0) - (a.ms ?? 0))[0]?.name ?? '—'), fmtMs(Math.max(...timing.results.map((s) => s.ms ?? 0))))}
      </div>
      <table class="bars"><thead><tr><th>Step</th><th class="c">Result</th><th>Tests</th><th class="wide">Duration</th></tr></thead><tbody>
      ${timing.results
        .map(
          (s) => `<tr><td>${esc(s.name)}<div class="muted mono">${esc(s.command ?? '')}</div></td><td class="c">${pill(s.status)}</td>
          <td class="muted">${s.counts ? `${s.counts.passed} passed${s.counts.failed ? `, <b class="fail-t">${s.counts.failed} failed</b>` : ''}${s.counts.skipped ? `, ${s.counts.skipped} skipped` : ''}` : '—'}</td>
          <td class="wide"><div class="bar-wrap"><div class="bar ${s.status}" style="width:${(((s.ms ?? 0) / max) * 100).toFixed(1)}%"></div><span>${fmtMs(s.ms)}</span></div>
          ${s.status === 'fail' ? `<details><summary>Output (last lines)</summary><pre>${esc(s.tail)}</pre></details>` : ''}</td></tr>`,
        )
        .join('')}
      </tbody></table>
      <h3>Total test time, last ${timing.history.length} runs</h3>${sparkline(timing.history)}`
  }

  // ---- Tokens
  const modelRows = Object.entries(cc.byModel)
    .sort((a, b) => b[1].cost - a[1].cost)
    .map(([m, u]) => `<tr><td class="mono">${esc(m)}</td><td class="n">${fmtInt(u.calls)}</td><td class="n">${fmtInt(u.input)}</td><td class="n">${fmtInt(u.output)}</td><td class="n">${fmtInt(u.cacheRead)}</td><td class="n">${fmtInt(u.cacheWrite5m + u.cacheWrite1h)}</td><td class="n">${u.unpriced ? '<span class="muted">no price</span>' : fmtUsd(u.cost)}</td></tr>`)
    .join('')
  const sessionRows = cc.sessions
    .map(
      (s) => `<tr><td>${esc(s.title ?? s.id.slice(0, 8))}<div class="muted mono">${esc(s.id.slice(0, 8))}</div></td><td>${date(s.start)}</td><td class="n">${fmtMs(s.end - s.start)}</td><td class="n">${s.prompts}</td><td class="n">${s.toolCalls}</td><td class="n">${s.testRuns}</td>
      <td class="n">${fmtInt(tokensOf(s.total))}</td><td class="n">${fmtInt(s.total.output)}</td><td class="n">${fmtUsd(s.subagents.cost)}</td><td class="n"><b>${fmtUsd(s.total.cost)}</b></td><td class="n">${s.testRuns ? fmtUsd(s.total.cost / s.testRuns) : '—'}</td></tr>`,
    )
    .join('')
  const subRows = Object.entries(cc.bySubagent)
    .map(([t, u]) => `<tr><td class="mono">${esc(t)}</td><td class="n">${fmtInt(u.calls)}</td><td class="n">${fmtInt(tokensOf(u))}</td><td class="n">${fmtUsd(u.cost)}</td></tr>`)
    .join('')
  const cpRows = tokens.copilot.sessions
    .map((s) => `<tr><td class="mono">${esc(s.id.slice(0, 12))}</td><td>${date(s.start)}</td><td class="n">${fmtMs(s.end - s.start)}</td><td class="n">${s.prompts}</td><td class="n">${s.toolCalls}</td><td class="n">${s.subagents}</td><td class="n">${s.testRuns}</td><td class="n">~${fmtInt(s.estPromptTokens)}</td></tr>`)
    .join('')
  const cacheHit = cc.total.input + cc.total.cacheRead + cc.total.cacheWrite5m + cc.total.cacheWrite1h ? cc.total.cacheRead / (cc.total.input + cc.total.cacheRead + cc.total.cacheWrite5m + cc.total.cacheWrite1h) : 0
  const tokenHtml = `
    <div class="cards">
      ${card('Cost (Claude Code)', fmtUsd(cc.total.cost), `${cc.sessions.length} session(s), last ${meta.days} days`)}
      ${card('Total tokens', fmtInt(tokensOf(cc.total)), `${fmtInt(cc.total.calls)} API calls`)}
      ${card('Output tokens', fmtInt(cc.total.output), `input ${fmtInt(cc.total.input)}`)}
      ${card('Cache hit rate', pct(cacheHit), `${fmtInt(cc.total.cacheRead)} read · ${fmtInt(cc.total.cacheWrite5m + cc.total.cacheWrite1h)} written`)}
      ${card('Cost per session', cc.sessions.length ? fmtUsd(cc.total.cost / cc.sessions.length) : '—', 'average')}
    </div>
    ${cc.found ? '' : `<p class="note">No Claude Code transcripts found at <code>${esc(cc.dir)}</code>. Pass <code>--transcripts &lt;dir&gt;</code> if they live elsewhere.</p>`}
    ${cc.unpricedModels.length ? `<p class="note">No price in <code>pricing.json</code> for: ${cc.unpricedModels.map(esc).join(', ')} — their cost shows as $0.</p>` : ''}
    <h3>By model</h3>
    <table><thead><tr><th>Model</th><th class="n">API calls</th><th class="n">Input</th><th class="n">Output</th><th class="n">Cache read</th><th class="n">Cache write</th><th class="n">Cost</th></tr></thead><tbody>${modelRows || '<tr><td colspan="7" class="muted">No usage recorded.</td></tr>'}</tbody></table>
    <h3>By session</h3>
    <div class="scroll"><table><thead><tr><th>Session</th><th>Started (UTC)</th><th class="n">Duration</th><th class="n">Prompts</th><th class="n">Tool calls</th><th class="n">Test runs</th><th class="n">Tokens</th><th class="n">Output</th><th class="n">Subagent cost</th><th class="n">Cost</th><th class="n">Cost / test run</th></tr></thead><tbody>${sessionRows || '<tr><td colspan="11" class="muted">No sessions in range.</td></tr>'}</tbody></table></div>
    ${subRows ? `<h3>Subagent spend</h3><table><thead><tr><th>Subagent</th><th class="n">API calls</th><th class="n">Tokens</th><th class="n">Cost</th></tr></thead><tbody>${subRows}</tbody></table>` : ''}
    <h3>GitHub Copilot sessions</h3>
    ${cpRows ? `<div class="scroll"><table><thead><tr><th>Session</th><th>Started (UTC)</th><th class="n">Duration</th><th class="n">Prompts</th><th class="n">Tool calls</th><th class="n">Subagents</th><th class="n">Test runs</th><th class="n">Prompt tokens (est.)</th></tr></thead><tbody>${cpRows}</tbody></table></div>` : '<p class="muted">No Copilot session logs in <code>.copilot-eval/logs</code> yet.</p>'}
    <p class="note">Copilot hooks expose no token counts, and Copilot bills by premium request. The Copilot estimate covers typed prompts only (characters ÷ 4); real usage, including context and tool output, is far higher. Prices: <code>tools/sdlc-evaluator/pricing.json</code> (as of ${esc(meta.pricingAsOf)}).</p>`

  // ---- Hooks
  const hookGroups = {}
  for (const c of hookCases) (hookGroups[c.hook] ??= []).push(c)
  const hooksHtml = `
    <table><thead><tr><th>Hook</th><th>Event</th><th>Source</th><th class="c">Script</th><th class="n">Fired (live)</th><th class="n">Blocked (live)</th><th>Last fired</th></tr></thead><tbody>
    ${hooks.registered
      .filter((h) => h.name !== 'hook-logger')
      .map((h) => {
        const live = hooks.live[h.name]
        return `<tr><td class="mono">${esc(h.name)}</td><td>${esc(h.event)}</td><td class="muted mono">${esc(h.source)}</td><td class="c">${pill(h.scriptExists ? 'pass' : 'fail')}</td><td class="n">${live ? live.total : 0}</td><td class="n">${live ? live.deny : 0}</td><td>${live ? date(live.last) : '—'}</td></tr>`
      })
      .join('')}
    </tbody></table>
    <p class="note">Copilot session logger is registered for ${hooks.registered.filter((h) => h.name === 'hook-logger').length} events. Live counts come from <code>.copilot-eval/logs/hook-decisions.jsonl</code>.</p>
    <h3>Behaviour tests (run against a throw-away git repo)</h3>
    ${Object.entries(hookGroups)
      .map(([hook, list]) => {
        const ok = list.every((c) => c.status === 'pass')
        return `<details ${ok ? '' : 'open'}><summary>${pill(ok ? 'pass' : 'fail')} <span class="mono">${esc(hook)}</span> — ${list.filter((c) => c.status === 'pass').length}/${list.length} scenarios · slowest ${fmtMs(Math.max(...list.map((c) => c.ms)))}</summary>
        <table><thead><tr><th>Scenario</th><th>Expected</th><th>Actual</th><th class="n">Time</th><th class="c">Result</th></tr></thead><tbody>
        ${list.map((c) => `<tr><td>${esc(c.name)}${c.note ? `<div class="fail-t">${esc(c.note)}</div>` : ''}${c.reason && c.status !== 'pass' ? `<div class="muted">${esc(c.reason)}</div>` : ''}</td><td>${esc(c.expect)}</td><td>${esc(c.actual)}</td><td class="n">${fmtMs(c.ms)}</td><td class="c">${pill(c.status)}</td></tr>`).join('')}
        </tbody></table></details>`
      })
      .join('')}
    <h3>Registration and timing</h3>
    ${checksTable([...hooks.configChecks.filter((c) => c.status !== 'pass' || !c.id.includes('copilot-evaluator.json')), ...hooks.timingChecks])}`

  // ---- Subagents
  const agentsHtml = `<table><thead><tr><th>Subagent</th><th>Stage</th><th>Tools</th><th class="n">Runs</th><th class="n">Checks</th><th class="c">Result</th></tr></thead><tbody>
    ${agentRolls.map((a) => `<tr><td class="mono">${esc(a.id)} <span class="muted">${esc(a.host ?? '')}</span><div class="muted">${esc(a.description)}</div></td><td>${esc(a.stage)}</td><td class="mono">${esc(a.tools.join(', '))}</td><td class="n">${a.used}</td><td class="n">${a.pass}/${a.total}</td><td class="c">${pill(a.status)}</td></tr>`).join('')}
    </tbody></table>
    ${agentRolls.map((a) => `<details ${a.status === 'fail' ? 'open' : ''}><summary>${pill(a.status)} <span class="mono">${esc(a.id)}</span> checks (${esc(a.file ?? a.host ?? '')})</summary>${checksTable(a.checks)}</details>`).join('')}`

  // ---- Stages
  const stagesHtml = `<div class="stage-strip">${stages.stages.map((s) => `<a href="#stage-${s.id}" class="stage ${s.status}"><span class="num">${s.id}</span><span class="nm">${esc(s.name)}</span><span class="sc">${pct(s.score)}</span></a>`).join('')}</div>
    ${stages.stages.map((s) => `<section class="stage-block" id="stage-${s.id}"><h3>${pill(s.status)} Stage ${s.id} · ${esc(s.name)} <span class="muted">— ${esc(s.play)} · ${s.pass}/${s.total} checks</span></h3>${checksTable(s.checks)}</section>`).join('')}
    ${stages.changes.length ? `<h3>Changes in flight</h3><table><thead><tr><th>Change</th><th>intent.md</th><th>spec.md</th><th>plan.md</th><th>Approved by</th></tr></thead><tbody>${stages.changes.map((c) => `<tr><td class="mono">${esc(c.id)}</td><td>${esc(c.intent ?? '—')}</td><td>${esc(c.spec ?? '—')}</td><td>${esc(c.plan ?? '—')}</td><td>${esc(c.approvedBy ?? '—')}</td></tr>`).join('')}</tbody></table>` : ''}`

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SDLC Evaluation</title>
<style>
:root{--bg:#f7f7f5;--surface:#fff;--text:#1d1d1b;--muted:#6b6a66;--border:#e3e1dc;--pass:#1f7a4d;--pass-bg:#e3f3ea;--warn:#8a5a00;--warn-bg:#fbf0d9;--fail:#b3261e;--fail-bg:#fbe4e2;--skip:#6b6a66;--skip-bg:#eeede9;--accent:#3b5bdb}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#161615;--surface:#1f1f1d;--text:#ecebe7;--muted:#a3a19b;--border:#34332f;--pass:#6fd19d;--pass-bg:#173527;--warn:#f0c062;--warn-bg:#3a2e14;--fail:#ff8a80;--fail-bg:#3d1c1a;--skip:#a3a19b;--skip-bg:#2a2a27;--accent:#8ea2ff}}
:root[data-theme="dark"]{--bg:#161615;--surface:#1f1f1d;--text:#ecebe7;--muted:#a3a19b;--border:#34332f;--pass:#6fd19d;--pass-bg:#173527;--warn:#f0c062;--warn-bg:#3a2e14;--fail:#ff8a80;--fail-bg:#3d1c1a;--skip:#a3a19b;--skip-bg:#2a2a27;--accent:#8ea2ff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1180px;margin:0 auto;padding:24px 16px 64px}
header{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end;justify-content:space-between;margin-bottom:20px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:36px 0 12px;padding-top:8px;border-top:1px solid var(--border)}h3{font-size:15px;margin:20px 0 8px}
.muted{color:var(--muted)}.mono,code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px}
nav{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}nav a{color:var(--accent);text-decoration:none;font-size:13px;padding:2px 8px;border:1px solid var(--border);border-radius:99px;background:var(--surface)}
.verdict{font-size:15px;padding:10px 16px;border-radius:10px;font-weight:600}
.verdict.pass{background:var(--pass-bg);color:var(--pass)}.verdict.warn{background:var(--warn-bg);color:var(--warn)}.verdict.fail{background:var(--fail-bg);color:var(--fail)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:10px 0 16px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:12px 14px;border-top:3px solid var(--border)}
.card.pass{border-top-color:var(--pass)}.card.warn{border-top-color:var(--warn)}.card.fail{border-top-color:var(--fail)}
.card .label{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.04em}.card .value{font-size:22px;font-weight:650;margin:2px 0;overflow-wrap:anywhere}.card .sub{color:var(--muted);font-size:12.5px}
table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--border);border-radius:10px;overflow:hidden;margin:6px 0 10px}
th,td{padding:7px 10px;text-align:left;vertical-align:top;border-bottom:1px solid var(--border)}th{font-size:12px;color:var(--muted);font-weight:600;background:color-mix(in srgb,var(--surface) 92%,var(--text))}
tr:last-child td{border-bottom:0}td.n,th.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}td.c,th.c{text-align:center;width:70px}
.scroll{overflow-x:auto}.pill{display:inline-block;min-width:44px;text-align:center;font-size:11.5px;font-weight:650;padding:1px 8px;border-radius:99px}
.pill.pass{background:var(--pass-bg);color:var(--pass)}.pill.warn{background:var(--warn-bg);color:var(--warn)}.pill.fail{background:var(--fail-bg);color:var(--fail)}.pill.skip{background:var(--skip-bg);color:var(--skip)}
.fail-t{color:var(--fail)}
.stage-strip{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:8px 0 14px}
.stage{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:10px;text-decoration:none;color:var(--text);background:var(--surface);border:1px solid var(--border);border-left:4px solid var(--border)}
.stage.pass{border-left-color:var(--pass)}.stage.warn{border-left-color:var(--warn)}.stage.fail{border-left-color:var(--fail)}
.stage .num{font-size:12px;color:var(--muted)}.stage .nm{font-weight:650}.stage .sc{font-size:20px;font-weight:650}
details{margin:6px 0;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:6px 10px}details>summary{cursor:pointer;padding:2px 0}details table{border:0}
pre{white-space:pre-wrap;font-size:12px;background:var(--bg);padding:8px;border-radius:6px;max-height:260px;overflow:auto}
.bars td.wide{min-width:240px}.bar-wrap{display:flex;align-items:center;gap:8px}.bar{height:12px;border-radius:4px;min-width:2px;background:var(--pass)}.bar.fail{background:var(--fail)}.bar.skip{background:var(--skip)}.bar-wrap span{white-space:nowrap;font-variant-numeric:tabular-nums}
.spark{width:100%;max-width:560px;height:auto;background:var(--surface);border:1px solid var(--border);border-radius:10px}.spark-line{fill:none;stroke:var(--accent);stroke-width:2}.dot-pass{fill:var(--pass)}.dot-fail{fill:var(--fail)}.axis{fill:var(--muted);font-size:11px}
.note{color:var(--muted);font-size:12.5px;background:var(--surface);border:1px dashed var(--border);border-radius:8px;padding:8px 10px}
@media (max-width:720px){.stage-strip{grid-template-columns:repeat(2,1fr)}th,td{padding:6px}}
</style></head><body><main>
<header><div><h1>SDLC evaluation</h1>
<div class="muted">${esc(meta.repo)} · <span class="mono">${esc(meta.branch)}@${esc(meta.commit)}</span> · ${esc(meta.os)} · node ${esc(meta.node)} · ${esc(meta.dotnet)} · ${esc(date(meta.generated))} UTC · ran in ${fmtMs(meta.durationMs)}</div>
<nav><a href="#stages">Stages</a><a href="#agents">Subagents</a><a href="#hooks">Hooks</a><a href="#tests">Test timing</a><a href="#tokens">Tokens &amp; cost</a></nav></div>
<div class="verdict ${overall}">${overall === 'pass' ? 'All checks pass' : overall === 'warn' ? 'Working, with warnings' : 'Problems found'}</div></header>
<div class="cards">
${card('Stages', `${stages.stages.filter((s) => s.status === 'pass').length}/5 pass`, `average ${pct(stages.stages.reduce((a, s) => a + s.score, 0) / 5)}`, stageRoll.status)}
${card('Hooks', `${hookPass}/${hookCases.length}`, `scenarios behave correctly${hookConfigFail ? ` · ${hookConfigFail} config issue(s)` : ''}`, hookPass === hookCases.length && !hookConfigFail ? 'pass' : 'fail')}
${card('Subagents', `${agentsOk}/${agents.length}`, 'well-formed', agentsOk === agents.length ? (agentRolls.some((a) => a.status === 'warn') ? 'warn' : 'pass') : 'fail')}
${card('Test run', timing ? fmtMs(timing.run.totalMs) : 'not run', timing ? (timing.run.passed ? 'all steps passed' : 'a step failed') : '--skip-tests', timing ? (timing.run.passed ? 'pass' : 'fail') : '')}
${card('AI cost', fmtUsd(cc.total.cost), `${fmtInt(tokensOf(cc.total))} tokens · ${meta.days} days`)}
</div>
<h2 id="stages">Stages</h2>${stagesHtml}
<h2 id="agents">Subagents</h2>${agentsHtml}
<h2 id="hooks">Hooks</h2>${hooksHtml}
<h2 id="tests">Test timing</h2>${timingHtml}
<h2 id="tokens">Tokens, cost and time per session</h2>${tokenHtml}
</main></body></html>`
}
