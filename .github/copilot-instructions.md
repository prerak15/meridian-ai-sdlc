# Copilot instructions — Meridian Policy & Claims

Follow **[AGENTS.md](../AGENTS.md)** (commands, conventions, architecture, things the AI gets wrong, verification).
This repo runs **Anthropic's AI-Native SDLC playbook** adapted for Copilot — see `docs/ai-sdlc/PLAYBOOK.md`:

`intent.md` (Plan) → `spec.md` (Design) → `plan.md` (Build, plan first) → code + tests (Test feedback loop) →
PR reviewed against `REVIEW.md` (Deploy) → incidents become new `intent.md` (Maintain).
Artifacts live in `intent/<ID>-<slug>/`. Slash commands: `/intent`, `/spec`, `/plan`, `/implement`, `/verify`, `/review`, `/ship`.

Non-negotiables:
- **Nothing is implemented without an approved plan.md.** During `/intent`, `/spec` and `/plan`, do not edit source code.
- Apply the skills in `.github/skills/` (domain rules, API security, schema changes, UI standards).
- Verify your own work with `./scripts/verify.ps1` and paste the real output before saying a task is done.
  Fix the code, never the test. Do not add/upgrade packages or suppress analyzers.
- Target platform is Windows (PowerShell 7, VS Code). Never log PII. Money is `decimal`.
