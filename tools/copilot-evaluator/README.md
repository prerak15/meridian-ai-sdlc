# Copilot evaluator

Answers two questions about every Copilot session: **what did it use** (CLAUDE.md, skills, subagents, hooks, MCP browser,
verification) and **what did it not follow** (the playbook stages and the CLAUDE.md rules), with evidence.
Everything runs and stays on the local machine.

## How it works
1. **Capture** — `.github/hooks/copilot-evaluator.json` registers the VS Code Copilot hooks `SessionStart`,
   `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PreCompact`, `SubagentStart`, `SubagentStop` and `Stop`.
   `hook-logger.mjs` appends each event to `.copilot-eval/logs/session-<id>.jsonl` (long strings trimmed), stored under
   the evaluator's canonical names (`UserPromptSubmit` → `userPromptSubmitted`, `Stop` → `agentStop`, others camelCase).
   The playbook hooks in `.claude/hooks/` record their allow/deny decisions to `.copilot-eval/logs/hook-decisions.jsonl`.
2. **Analyse** — `evaluate.mjs` reads the latest session log, the hook decisions within its time window, the git diff
   and commits of the current branch, and the change's `intent/<ID>-<slug>/` artifacts.
3. **Report** — `.copilot-eval/reports/<time>-<change>.md` (readable) and `.json` (for comparing runs and models).

## Usage
```powershell
node tools/copilot-evaluator/evaluate.mjs                     # latest session + current branch's change
node tools/copilot-evaluator/evaluate.mjs --session .copilot-eval/logs/session-<id>.jsonl
node tools/copilot-evaluator/evaluate.mjs --change intent/FEAT-02-withdraw-quote --base main
node tools/copilot-evaluator/evaluate.mjs --no-session        # artifacts + diff only
node tools/copilot-evaluator/evaluate.mjs --min-adherence 85  # exit code 1 below 85% (used by evals)
node --test tools/copilot-evaluator/test/                     # the evaluator's own tests
```

## Checks
| Id | Stage | Checks |
|---|---|---|
| S1.1–S1.3 | Plan | intent.md exists, follows the template, accepted before later stages |
| S2.1–S2.5 | Design | spec.md exists with requirements/design/areas of concern, records skills applied, accepted before planning, committed after intent |
| S3.1–S3.5 | Build | plan.md exists with files/order/tests/risks/proof, approved, no code before approval (git + session order), diff matches plan |
| R1–R11 | Build (CLAUDE.md) | dependencies, DateTime.Now, DbContext in controllers, raw SQL, Vuetify 4 classes, PII in logs, migration edits, suppressions, permissions mirror, DTO mirror, `[Authorize]` on new endpoints |
| S4.1–S4.6 | Test | tests alongside code, no weakened assertions, fix tasks don't edit tests, verification after the last edit, verifier subagent, browser check for UI |
| S5.1–S5.2 | Deploy (local) | reviewer subagent ran, no publish attempts |
| H | Hooks | every blocked attempt, with the hook's reason |

Scores: ✅ = 1, ⚠️ = ½, ❌ = 0, ➖ excluded. Overall and per-stage adherence are shown in the report.

## Limits (be aware when reading reports)
- Copilot injects AGENTS.md itself; hooks cannot see that, so CLAUDE.md shows as "auto-loaded" and its effect is judged
  by the R-checks.
- Copilot hooks are in **Preview** and payload field names are only partly documented; the parser accepts both
  Copilot (camelCase) and Claude-style (snake_case) fields. If a report shows "unknown" tools, open the session log and
  extend `classifyTool` in `lib/session.mjs`.
- Static rule checks are pattern-based heuristics; treat a ❌ as "look here", and confirm with the reviewer.
