---
name: vue-ui-standards
description: Meridian front-end and UX standard (Vue 3.5, TypeScript, Vuetify 4). Use whenever creating or changing Vue views, components, stores, routes or client API code.
---
# Vue UI standard

Owner: Digital experience team (fictitious). Version 1.0.

- `<script setup lang="ts">` only; strict TS, no `any`. Props/emits typed with `defineProps<>()`/`defineEmits<>()`.
- Data access only through `client/src/api/index.ts`; types in `client/src/types/api.ts` mirror the C# DTOs exactly.
- Lists: `v-data-table-server` + `useServerTable`. Forms: rules from `utils/validation.ts`, server 400 errors inline via
  `useFieldErrors`, success/error toasts via `useNotifyStore`. Always show loading, empty and error states.
- Authorization: hide actions with `auth.can('<permission>')`; guard routes with `meta.permission`. The API is the real
  enforcement — the UI must never be the only check.
- Vuetify 4 / MD3: typography `text-display|headline|title|body|label-(large|medium|small)`; slot `item` is the row
  object (no `.raw`); theme colours (`primary`, `error`, …) not hex values in components.
- Format with `utils/format.ts` (`formatCurrency`, `formatDate` for ISO date-only strings). Never show raw enum values —
  use `humanize`.
- Accessibility: every icon-only button has `aria-label`; inputs have labels; colour is never the only signal.
- Add `data-testid` for anything a test needs; specs in `__tests__/*.spec.ts`.
- Verify by running, one at a time: `npm --prefix client run typecheck`, `npm --prefix client run lint`,
  `npm --prefix client test` (Windows PowerShell 5.1 has no `&&`). Then check the screen in the browser as the relevant persona.
- The screen check is the `verifier`'s: it reads each changed screen with the Playwright page snapshot (text, exact
  values) against the API response, and takes a screenshot of each changed screen, and of each state whose layout the
  spec describes, for layout and colour. Keep labels, `aria-label`s and `data-testid`s meaningful: the snapshot is how
  the screen is read.
