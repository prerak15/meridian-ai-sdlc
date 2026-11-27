---
description: "Stage 3/4 · Build with a feedback loop — implement an approved plan.md test-first"
agent: agent
argument-hint: "Path to the intent folder with an approved plan.md"
---
Implement `${input:folder:intent/<ID>-<slug>}/plan.md` (must say "Approved by"). Follow AGENTS.md and the skills.

For each step in "Order of work":
1. Write the step's tests first; run them; confirm they fail for the expected reason.
2. Implement the minimum code to pass, copying the pattern files the plan names.
3. Run the step's verify command and iterate until green. Fix code, never tests.
4. Tick the step in plan.md. If the work departs from the plan, update plan.md now and say why.

Finish with `./scripts/verify.ps1` and paste its summary lines. For UI changes, run the app and check the screen as
the relevant persona. Then hand off to the `verifier` agent for an independent check.
