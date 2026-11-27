# Agent evals (Stage 4 · Continuous evals)

The agent's configuration — `AGENTS.md`, `.github/skills/`, `.github/prompts/`, `.github/agents/`, `REVIEW.md` — steers
every AI change, so it gets regression-tested like code. Each eval is a real, small task with a prompt and
deterministic checks that define "acceptable".

```
evals/tasks/<id>.json   { id, prompt, checks: [ { name, run } ], forbidden: [ regex on diff ] }
evals/check.mjs         runs the checks for one task against the current working tree
```

## Running an eval by hand with Copilot (VS Code, Windows)
1. `git switch -c eval/<id>-<model>` from a clean `main`.
2. New Copilot chat, **Agent** mode, chosen Claude model. Paste the `prompt` from the task file. Do not help it.
3. When it says it is done: `node evals/check.mjs evals/tasks/<id>.json` → prints PASS/FAIL per check.
4. Record the result in `docs/ai-sdlc/evaluation-log.csv` (feature_id = eval id). `git switch main` and delete the branch.

## Running headless in CI (optional)
`.github/workflows/agent-evals.yml` runs the suite nightly and on any PR that changes the agent configuration, using
Claude Code non-interactively (`claude -p`) with an `ANTHROPIC_API_KEY` secret — the pattern in Anthropic's playbook.
It is skipped automatically when the secret is not configured. Gate config changes on the pass rate.

## Growing the suite
- Target 20–50 tasks taken from real recent work, each with its accepted outcome.
- Every production incident or escaped defect gets an eval written by the owning team.
- Retire tasks every model generation that no longer discriminate; add harder ones.
