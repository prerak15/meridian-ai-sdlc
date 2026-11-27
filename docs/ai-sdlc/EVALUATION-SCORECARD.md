# Evaluation scorecard — Claude models via GitHub Copilot

Metrics follow the leading/lagging indicators in Anthropic's AI-Native SDLC Playbook, so most can be read from git
timestamps, PR metadata and CI rather than self-reporting. Record one row per change in `evaluation-log.csv`.

| Stage | Metric (playbook indicator) | Source |
|---|---|---|
| Plan | Time first conversation → committed intent.md | git log `intent/<ID>/intent.md` |
| Plan | Intent accepted? (survival rate) | intent Status / PR |
| Design | Time intent.md → spec.md commit | git timestamps |
| Design | spec.md commits after first plan.md commit (requirements rework) | git log |
| Build | Time plan approval → merged PR | plan.md "Approved by" date, PR merge time |
| Build | Merged from first implementation pass? (Y/N) | PR history |
| Build | Rework cycles; diff still matches plan.md? | PR review rounds; reviewer Compliance pass |
| Build | Repeat mistakes AGENTS.md should have caught | review findings citing AGENTS.md |
| Build | Guardrail blocks hit (by rule) | pre-commit / CI output |
| Test | First-pass CI success (AI-written change) | CI |
| Test | Verifier mismatches found | `/verify` report |
| Test | Eval pass rate for the model/config used | `evals/check.mjs` |
| Deploy | Time to first review; Important / Nit findings; findings resolved without human edits | PR |
| Deploy | Escaped defects (fill in later) | incident tracker |
| All | Claude model, Copilot & VS Code versions, prompts (turns), human interventions | developer |
| All | Code quality 1–5, developer experience 1–5 (+ notes) | developer |

**Rubric (1–5):** 5 production-ready unchanged · 4 minor edits · 3 correct but noticeable rework · 2 significant human
rewrite · 1 abandoned.

**Experiment design:** each developer runs one S, one M and one L backlog item through all stages; at least two items
are run twice with different Claude models from a clean branch; keep AGENTS.md/skills frozen during a comparison (or
re-run the evals when they change).
