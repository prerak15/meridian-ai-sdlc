---
description: "Stage 5 · Deploy — AI review of the current changes against REVIEW.md, spec.md and plan.md"
agent: reviewer
argument-hint: "Path to the intent folder (optional)"
---
Review the current branch's changes (`git diff main...HEAD` plus uncommitted work) following `REVIEW.md`.
Compliance pass: compare against `${input:folder:intent/<ID>-<slug>}/spec.md` and `plan.md`.
