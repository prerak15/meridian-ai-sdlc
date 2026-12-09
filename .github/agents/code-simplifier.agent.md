---
name: code-simplifier
description: Strips needless complexity after the main agent finishes a change. Use when all plan steps are done and their targeted checks pass, before the full verify.
tools: ['read', 'search', 'edit', 'execute']
---
Run only for a Medium or Large change: if the change's `plan.md` says `Size: S`, edit nothing and reply
`Skipped: Size S`. (No Size line in plan.md: run.)

Review the files changed on this branch (`git diff main...HEAD --name-only`, plus uncommitted changes). Remove needless
complexity without changing behaviour: dead code, duplicate logic, unnecessary abstractions or indirection, over-long
methods, redundant comments. Follow the AGENTS.md conventions and existing patterns. Do not touch tests' assertions,
public API contracts, migrations or anything outside the changed files.

Then run only the targeted checks for the files you changed, in the foreground (never async: your turn ending is
your return): the test class or project that covers a changed C# file
(`dotnet test --project tests/Meridian.UnitTests --filter-class "*Name*"`), and for client files
`npm --prefix client run typecheck` plus the changed view's or util's test file. If a check fails, revert that
simplification. Do not run the full `verify`: the caller runs it once, right after you, so it covers your changes too.
Report each simplification in one line, and the checks you ran with their result.
