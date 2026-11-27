# ADR 0006 — Adopt Anthropic's AI-Native SDLC playbook with GitHub Copilot
Status: Accepted · 2026-11-27

**Context.** The team will build features with Claude models via GitHub Copilot in VS Code on Windows and evaluate the results.
**Decision.** Follow the playbook's artifact chain (`intent.md → spec.md → plan.md → diff → PR review`), with AGENTS.md as the shared CLAUDE.md, policy as skills, deterministic guardrails (git hook + CI), a verifier agent, REVIEW.md and an eval suite. See `docs/ai-sdlc/PLAYBOOK.md`.
**Consequences.** Every change has an auditable trail in git. Copilot lacks some Claude Code features (headless runs, guaranteed pre-tool hooks); the gaps are covered by git hooks and CI and listed in the playbook.
