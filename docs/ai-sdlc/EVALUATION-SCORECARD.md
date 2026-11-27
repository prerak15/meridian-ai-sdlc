# Evaluation scorecard — playbook indicators (Stages 1–5)

Each play in Anthropic's playbook names a leading and a lagging indicator. These are the ones that apply to this
local-only setup, where to read them, and the Copilot evaluator's findings that go with them. Record one row per change
in `evaluation-log.csv`.

| Stage | Play | Leading indicator | Lagging indicator | Source |
|---|---|---|---|---|
| 1 Plan | Capture as intent.md | Time from first conversation to committed intent.md | Share of intents accepted; intent.md changes after the first spec.md commit | git log of `intent/<ID>/intent.md` |
| 2 Design | Requirements and design | Time between the intent.md commit and the spec.md commit | spec.md commits dated after the first plan.md commit (requirements rework) | git log |
| 3 Build | Plan mode | Share of changes accepted from the first implementation pass; time from plan approval to accepted change | Rework cycles per change; does the final diff still match plan.md | git log; evaluator S3.5 |
| 3 Build | CLAUDE.md | How often Claude repeats a mistake CLAUDE.md should have caught | Time to first accepted change for a new team member | evaluator R-checks; git log of AGENTS.md |
| 3 Build | Skills | Time from policy change to updated skill | Review findings citing a policy (should fall towards zero) | git log of `.github/skills`; reviewer findings |
| 3 Build | Parallel sessions & subagents | Concurrent sessions per engineer while review quality holds | Changes accepted per engineer per week vs rework rate | engineer log; git log |
| 4 Test | Feedback loop | First-pass verification success for agent-written changes | Review time per change; defects found later | evaluator S4.x; verify output |
| 4 Test | Continuous evals | Eval pass rate over time | Regressions caught by evals vs found later | `evals/check.mjs` results |
| 5 Deploy | Local AI review | Time to first review; share of findings resolved without the engineer editing | Defects caught before acceptance vs after | reviewer output |
| 5 Deploy | Approval gates | Time waiting at each gate | Gate violations (attempts blocked by hooks) | evaluator hook usage; `hook-decisions.jsonl` |

The evaluator's adherence score per stage (`.copilot-eval/reports/*.json`) is recorded alongside, with the Claude model
and Copilot/VS Code versions, so the same ticket can be compared across models.
