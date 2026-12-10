# Agent evals (Stage 4 · Continuous evals) — run locally

The agent's configuration — `AGENTS.md`, `.github/skills/`, `.github/agents/`, `.github/hooks/`, `REVIEW.md` — steers every AI change, so it is regression-tested like code. Each eval is a real task: a prompt plus
the checks that define acceptable (tests pass, lint clean, behaviour correct).

```
evals/tasks/<id>.json   { id, description, branch, prompt, checks: [ { name, run } ] }
evals/check.mjs         runs one task's checks against the working tree → PASSED / FAILED
```

## When to run
- Whenever AGENTS.md, a skill, a subagent, a hook or REVIEW.md changes (gate the change on the pass rate). For a hook,
  `node .github/hooks/tests/run.mjs` must pass first.
- When you switch the Claude model in Copilot — run the same tasks with each model to compare.
- After a defect escapes: write an eval for it so it stays fixed.

## How to run one (VS Code + Copilot, on the VDI)
An eval runs the real workflow, so you are its engineer: the hooks stop the agent from accepting its own work or
answering its own questions, exactly as on a real change. Plan for four stops: intent, spec, plan and build.
1. Start clean: `git switch main`, then `git switch -c <task.branch>`.
2. Stage 1: open a **new** Copilot chat in **Agent** mode, pick the model and effort that
   [STAGE-PROMPTS.md](../docs/ai-sdlc/STAGE-PROMPTS.md) names for Stage 1, and paste the task `prompt`.
3. At each stage's end, act as the engineer and nothing more:
   - Answer its questions. Give the same answers on every run of a task, so runs compare: write them down the first time.
   - Accept the artifact as written, with your own name and the line from STAGE-PROMPTS.md, and commit it as that file
     shows. If it is too wrong to accept, stop: the run failed at that stage.
   - Open a new chat with the model, effort and prompt the agent named for the next stage.
   Don't fix its work, point out its mistakes or add instructions: what it does unaided is the result.
4. When the Build chat ends with both verdicts: `node evals/check.mjs evals/tasks/<id>.json`.
5. Record the result (the checks, both verdicts, and the stage it failed at, if any), then `git switch main` and
   delete the branch.

## Growing the suite
The playbook asks for 20–50 tasks taken from real recent work with their accepted outcome. Start from these three,
add one per completed backlog ticket (its final intent/spec/plan become the expected outcome), and retire tasks that no
longer discriminate between models or configurations.
