# ADR 0005 — TypeScript 6.0 (not 7), Vuetify 4, Vite 8
Status: Accepted · 2026-11-27

**Context.** TypeScript 7 (native compiler) is released, but `typescript-eslint` supports `< 6.1` and `vue-tsc` relies on the TS language-service API.
**Decision.** Pin TypeScript 6.0.x with Vue 3.5, Vite 8, Vuetify 4 (MD3), Pinia 4, Vue Router 5, Vitest 5, ESLint 10. Exact versions are pinned in `client/package.json`.
**Consequences.** Revisit when typescript-eslint and vue-tsc support TS 7. Vuetify 4 differs from v3 (MD3 typography, slot `item` shape) — documented in AGENTS.md because models often generate v3 code.
