# Stage prompts: one new chat per stage

For each stage: open a **new chat**, pick the model and effort named here, paste the prompt, and answer the agent's
questions. Then accept the artifact yourself with the line given and commit it. The models come from "Claude models" in
[AGENTS.md](../../AGENTS.md).

Replace `<ID>` (e.g. `FEAT-13`) and `<slug>` (e.g. `expiring-quotes-dashboard`); the change folder is
`intent/<ID>-<slug>`.

**Setting the model.** In Claude Code, run `/model` and pick Sonnet, Opus or Fable, then `/effort medium`, `high` or
`xhigh`. In Copilot, pick the newest Claude Sonnet or Opus in the model picker and set its thinking level.

**Open questions.** Each stage ends by asking you its open questions: the intent's open questions, the spec's areas of
concern and the plan's open questions. Answer them in the chat. The agent records your words under each question as
`Answer (<name>, <yyyy-mm-dd>): …`. The `question-gate` hook blocks the next stage until every one is answered, and
refuses an answer you did not give. To answer in the file yourself, add this line under the question:
```text
Answer (Prerak Gupta, 2026-12-09): <your answer>
```

## Before Stage 1: create the branch (in a terminal, once per change)
Windows (from `main`):
```powershell
git switch main
```
```powershell
git switch -c feat/<ID>-<slug>
```
Mac (from the local `macos` branch):
```bash
git switch -c feat/<ID>-<slug> macos
```

## Stage 1 · Intent: Claude Sonnet, effort `medium`
```text
/write-intent <ID> — <the idea in one sentence, or: start from the <ID> ticket in docs/ai-sdlc/FEATURE-BACKLOG.md>. Interview me one or two questions at a time, then write intent/<ID>-<slug>/intent.md. Ask me every open question that is left and record my answers word for word; never answer one yourself. Leave Status: draft, stop, and tell me the model and prompt for Stage 2.
```
**Accept.** In `intent.md`, replace `Status: draft` with:
```text
Status: accepted · Accepted by: Prerak Gupta, 2026-12-09
```

## Stage 2 · Spec: Claude Sonnet, effort `high`
Use Claude Opus at `high` if the change touches a risk area: authorization, money/rating, claim decisions, personal
data or the schema.
```text
/write-spec intent/<ID>-<slug> — First ask me any open question in intent.md that has no answer and record my answers there word for word. Then write spec.md and put every area of concern to me as a question; never decide one yourself. Leave Status: draft, stop, and tell me the model and prompt for Stage 3.
```
**Accept.** In `spec.md`, replace `Status: draft` with:
```text
Status: accepted · Accepted by: Prerak Gupta, 2026-12-09
```

## Stage 3 · Plan: Claude Opus, effort `high`
Use Claude Sonnet at `high` for a small spec that touches no risk area. In Copilot, use the **Plan** agent. In Claude
Code, use normal mode. Plan mode also works, but you must approve leaving it before it can write plan.md.
```text
Use the write-plan skill for intent/<ID>-<slug>. First ask me any open question in intent.md or area of concern in spec.md that has no answer. Then write plan.md and tell me what this could break, the riskiest step and what you chose not to do. Ask me the plan's open questions. Leave Status: draft, stop, and tell me the Build model, effort and prompt.
```
**Approve.** In `plan.md`, replace `Status: draft · Approved by: <name, date>` with:
```text
Status: approved · Approved by: Prerak Gupta, 2026-12-09
```

## Stage 4 · Build, test and review: the model and effort on plan.md's `Build model` line
The `Size` sets the model: S is Claude Sonnet at `medium`. M is Claude Sonnet at `high`, or Claude Opus at `high` for a
risk area. L is Claude Opus at `high`, or `xhigh` when several risk areas combine.
```text
Implement intent/<ID>-<slug>/plan.md step by step, test-first. Follow AGENTS.md: the targeted check after each step; after the last step code-simplifier (not for Size S), the full verify, then the verifier and reviewer subagents. Fix what they find and re-run as AGENTS.md says. Finish with the result in .copilot-eval/verify/last.json and both verdicts.
```
Then review the diff yourself and commit it locally.

## Optional: review again later (same model as Build)
```text
Use the reviewer subagent to review this branch against REVIEW.md and intent/<ID>-<slug>/spec.md and plan.md. End with its verdict.
```

## Commit each acceptance (one command per line on Windows)
```text
git add intent/<ID>-<slug>
git commit -m "docs(<ID>): <intent|spec|plan> accepted by Prerak Gupta"
```
Put today's date in each line. The `approval-gate` hook accepts any name that is not an AI. For a plan, "Approved
by" must be on the same line as `Status:`.
