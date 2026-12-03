# SDLC evaluator

One command that answers: **is every part of the AI-native SDLC setup in place and actually working on this machine,
how long do the tests take, and what is the AI costing?** It writes a self-contained HTML report (plus JSON).
Everything runs and stays local.

```powershell
node tools/sdlc-evaluator/evaluate.mjs                 # full run, includes the timed test suite
node tools/sdlc-evaluator/evaluate.mjs --skip-tests    # config, hooks, subagents, tokens only (a few seconds)
node tools/sdlc-evaluator/evaluate.mjs --skip-client --days 7 --out report.html
node --test tools/sdlc-evaluator/test/                 # the evaluator's own tests
```
Plain Node: the same commands work in Windows PowerShell 5.1 and on macOS. Reports go to `.copilot-eval/reports/sdlc-eval-<time>.html`
(git-ignored). Exit code 1 if any check fails; "warn" results don't change the exit code.

## What it checks
| Section | How |
|---|---|
| **Stages 1–5** | Per stage: skills (frontmatter, owner, version), templates (required sections, "Approved by" gate), AGENTS.md (five sections, under a page, commands for each script family in the checkout; CLAUDE.md must import it where a branch wires Claude Code), Copilot settings (hooks on and registered, auto-approve list), MCP browser, eval tasks, REVIEW.md passes, no CI, fetch-only remotes. Each stage also rolls up the hook, subagent and test results that belong to it. |
| **Subagents** | `.github/agents/*.agent.md` (Copilot), plus `.claude/agents/*.md` where a branch wires Claude Code: valid frontmatter, name = file, a "use when" description, known tools only (Copilot aliases `read`/`search`/`edit`/`execute`, or Claude tool names), tool permissions that fit the role (researcher/reviewer/verifier cannot edit), referenced files and scripts exist, runs recorded in sessions. |
| **Hooks** | Registration in every `.github/hooks/*.json` (Copilot format `version: 1`; `preToolUse`, `postToolUse`, `agentStop`, `subagentStop`) and, where present, `.claude/settings.json`; scripts in `.github/hooks/scripts/` exist; then **70 behaviour scenarios**: each hook runs for real against a throw-away git repo with Copilot (camelCase) and Claude-compatible (snake_case) payloads. Allowed actions must pass; a preToolUse deny must exit 2 with stderr and `permissionDecision: deny`; a stop/subagent-stop block must exit 0 with `{"decision":"block","reason"}`. Also checks the time taken against each hook's timeout, and how often each hook fired and blocked in real sessions (`hook-decisions.jsonl`). |
| **Test timing** | Runs the `verify` steps one at a time (build, .NET tests, EF check, client typecheck/lint/format/tests, tooling tests), with duration and pass/fail/skip counts for each. Every run is appended to `.copilot-eval/metrics/test-timings.jsonl`, and the report charts the trend. |
| **Tokens, cost, time** | Claude Code transcripts (`~/.claude/projects/<repo>/`, subagents included): tokens by type (input, output, cache read, cache write), cost by model, session and subagent, plus each session's duration, prompts, tool calls, test runs and **cost per test run**. Copilot sessions come from the evaluator's hook logs: events, prompts, duration and a labelled prompt-token estimate (Copilot exposes no token counts). |

## Pricing
`pricing.json` holds USD per million tokens (as of its `asOf` date). Cache writes cost 1.25× input (5-minute) or
2× input (1-hour), and cache reads 0.1× input, unless a row sets a value explicitly. A model missing from the file
is flagged in the report and counted at $0. Update the file when prices change.
