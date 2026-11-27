---
description: "Stage 3 · Build (plan first) — produce plan.md from an accepted spec.md, no code"
agent: Plan
argument-hint: "Path to the intent folder"
---
Use the **write-plan** skill.

Read `${input:folder:intent/<ID>-<slug>}/intent.md` and `spec.md` (must be Status: accepted). Interview me about anything
the spec leaves open. Produce `plan.md` naming the files that change, the order of work, the tests that prove it,
risks, alternatives you rejected, and proof of done. Then tell me: what could this change break, which step is the
riskiest, and what other approaches you chose not to take. Iterate with me until an engineer who never saw this
conversation could implement from the plan alone. Do not implement.
