---
description: "Stage 5 · Deploy — prepare commit and PR (agent acts up to the gate, humans approve)"
agent: agent
---
1. Run `./scripts/verify.ps1`; if it does not end with `VERIFY: PASSED`, stop and report.
2. Confirm intent.md, spec.md and plan.md for this change are committed and plan.md matches the diff.
3. Write a Conventional Commit message (`feat(claims): …`) whose body links `intent/<ID>-<slug>/`.
4. Fill `.github/pull_request_template.md`, including the AI-assistance metrics.
5. Show both to me. Do not push, open the PR or merge unless I ask — branch protection and a code owner approve.
