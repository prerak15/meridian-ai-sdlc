---
applyTo: "tests/**,client/src/**/__tests__/**"
description: "Testing rules (Stage 4 feedback loop)"
---
- Write the failing test first, run it, confirm it fails for the expected reason, then implement.
- Bug fixes: reproduce the bug as a test and commit it before the fix. On `fix/*` branches existing test files must
  not be modified (enforced by `scripts/guardrails`); add new tests instead.
- Endpoint tests cover success, 400, 422 (+ `code`), 403. Create the data each test needs via the API; do not rely on seed data.
- Never skip, delete or loosen an assertion to get green.
