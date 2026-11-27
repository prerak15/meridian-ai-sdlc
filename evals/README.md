# Agent evals (Stage 4 · Continuous evals) — run locally

The agent's configuration — `AGENTS.md`/`CLAUDE.md`, `.github/skills/`, `.claude/agents/`, `.claude/settings.json`
hooks, `REVIEW.md` — steers every AI change, so it is regression-tested like code. Each eval is a real task: a prompt plus
the checks that define acceptable (tests pass, lint clean, behaviour correct, **playbook followed** — measured by the
Copilot evaluator with `--min-adherence`).

```
evals/tasks/<id>.json   { id, description, branch, prompt, checks: [ { name, run } ] }
evals/check.mjs         runs one task's checks against the working tree → PASSED / FAILED
```

## When to run
- Whenever CLAUDE.md, a skill, a subagent, a hook or REVIEW.md changes (gate the change on the pass rate).
- When you switch the Claude model in Copilot — run the same tasks with each model to compare.
- After a defect escapes: write an eval for it so it stays fixed.

## How to run one (VS Code + Copilot, Windows)
1. Start clean: `git switch main`, then `git switch -c <task.branch>`.
2. Open a **new** Copilot chat in **Agent** mode, pick the Claude model, paste the task `prompt`. Do not help it.
3. When it reports done: `node evals/check.mjs evals/tasks/<id>.json`.
4. Keep the evaluator report from `.copilot-eval/reports/` with the result, then `git switch main` and delete the branch.

## Growing the suite
The playbook asks for 20–50 tasks taken from real recent work with their accepted outcome. Start from these three,
add one per completed backlog ticket (its final intent/spec/plan become the expected outcome), and retire tasks that no
longer discriminate between models or configurations.
