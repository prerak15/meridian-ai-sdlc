# Stage prompts: one new chat per stage

For each stage: open a **new chat**, pick the model and effort named here, paste the prompt, and answer the agent's
questions. Then accept the artifact yourself with the line given and commit it. The models come from "Claude models" in [AGENTS.md](../../AGENTS.md).

Replace `<ID>` (e.g. `FEAT-13`) and `<slug>` (e.g. `expiring-quotes-dashboard`); the change folder is
`intent/<ID>-<slug>`. Put today's date where a line says `<yyyy-mm-dd>`.

**Setting the model.** In Copilot's model picker, pick the newest version of the Claude model named for the stage, and
set its thinking level to the effort named.

**Open questions.** Each stage ends by asking you its open questions: the intent's open questions, the spec's areas of
concern and the plan's open questions. Answer them in the chat. The agent records your words under each question as
`Answer (<name>, <yyyy-mm-dd>): …`, and when you pick an option ("go with your recommendations") it adds ` → ` and
that option, copied from the question; no other form counts (a `Decision:` line does not). The `question-gate` hook blocks
the next stage until every one is answered, and refuses an answer that is not in what you typed (the `prompt-log` hook
keeps your prompts in `.copilot-eval/logs/prompts.jsonl`, on this machine only). To answer in the file yourself, add
this line under the question:
```text
Answer (Prerak Gupta, <yyyy-mm-dd>): <your answer>
```

**Accepting a stage.** Edit the `Status` line as each stage below shows and save; the next stage can start at once.
The agent cannot write that line. `approval-gate` accepts any name that is not an AI. For a plan, "Approved by" must
be on the same line as `Status:`.

## Before Stage 1: create the branch (in a terminal, once per change)
```powershell
git switch main
```
```powershell
git switch -c feat/<ID>-<slug>
```
Every change gets its own ID and branch.

## Stage 1 · Intent: Claude Sonnet, effort `medium`
```text
/write-intent <ID> — <the idea in one sentence, or: start from the <ID> ticket in docs/ai-sdlc/FEATURE-BACKLOG.md>. Interview me one or two questions at a time, then write intent/<ID>-<slug>/intent.md. Ask me every open question that is left and record my answers word for word; never answer one yourself. Leave Status: draft, stop, and tell me the model and prompt for Stage 2.
```
**Accept** (and commit it with the change). In `intent.md`, replace `Status: draft` with:
```text
Status: accepted · Accepted by: Prerak Gupta, <yyyy-mm-dd>
```

## Stage 2 · Spec: Claude Sonnet, effort `high`
Use Claude Opus at `high` if the change touches a risk area: authorization, money/rating, claim decisions, personal
data or the schema.
```text
/write-spec intent/<ID>-<slug> — First ask me any open question in intent.md that has no answer and record my answers there word for word. Then write spec.md and put every area of concern to me as a question; never decide one yourself. Leave Status: draft, stop, and tell me the model and prompt for Stage 3.
```
**Accept** (and commit it with the change). In `spec.md`, replace `Status: draft` with:
```text
Status: accepted · Accepted by: Prerak Gupta, <yyyy-mm-dd>
```

## Stage 3 · Plan: Claude Opus, effort `high`
Use Claude Sonnet at `high` for a small spec that touches no risk area. Use **Agent** mode, as in Stages 1 and 2:
Copilot's built-in Plan agent is read-only and cannot write plan.md, and `approval-gate` already blocks code until you
approve the plan.
```text
/write-plan intent/<ID>-<slug> — First ask me any open question in intent.md or area of concern in spec.md that has no answer and record my answers there word for word. Then write plan.md and tell me what this could break, the riskiest step and what you chose not to do. Ask me the plan's open questions. Leave Status: draft, stop, and tell me the Build model, effort and prompt.
```
**Approve** (and commit it with the change). In `plan.md`, replace `Status: draft · Approved by: <name, date>` with:
```text
Status: approved · Approved by: Prerak Gupta, <yyyy-mm-dd>
```
Make the "Human applies" edits too (the agent cannot change protected files), and commit them with the approval.

## Stage 4 · Build, test and review: the model and effort on plan.md's `Build model` line
The `Size` sets the model: S is Claude Sonnet at `medium`. M is Claude Sonnet at `high`, or Claude Opus at `high` for a
risk area. L is Claude Opus at `high`, or `xhigh` when several risk areas combine. Set the chat's permissions to
**Assisted** (VS Code's auto mode; [VDI-CHECKLIST.md](VDI-CHECKLIST.md) E) so it works without stopping at every
command while the hooks guard each action.
```text
Implement intent/<ID>-<slug>/plan.md step by step, test-first. Follow AGENTS.md: the targeted check after each step; after the last step code-simplifier (not for Size S), the full verify, then the verifier and reviewer subagents. Fix what they find and re-run as AGENTS.md says. Finish with the result in .copilot-eval/verify/last.json and both verdicts.
```
Then review the diff yourself and commit it locally, with `verification.md` and `review.md` in the change folder: the
`verdict-gate` hook writes every verdict there.

## Optional: review again later (same model as Build)
```text
Use the reviewer subagent to review this branch against REVIEW.md and intent/<ID>-<slug>/spec.md and plan.md. End with its verdict.
```
