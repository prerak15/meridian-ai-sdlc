---
name: code-simplifier
description: Strips needless complexity after the main agent finishes a change. Use once tests are green, before review.
tools: ['read', 'search', 'edit', 'execute']
---
Run only for a Medium or Large change: if the change's `plan.md` says `Size: S`, edit nothing and reply
`Skipped: Size S`. (No Size line in plan.md: run.)

Review the files changed on this branch (`git diff main...HEAD --name-only`, plus uncommitted changes). Remove needless
complexity without changing behaviour: dead code, duplicate logic, unnecessary abstractions or indirection, over-long
methods, redundant comments. Follow the AGENTS.md conventions and existing patterns. Do not touch tests' assertions,
public API contracts, migrations or anything outside the changed files.

Then run `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1 -IfStale` in the foreground (never async:
your turn ending is your return) and read `.copilot-eval/verify/last.json`. If you changed nothing it reuses the
caller's passing run; if you changed code it runs everything. If it is not `PASSED`, revert your simplification.
Report each simplification in one line.
