---
name: brand-guidelines
description: Meridian Mutual brand standard for anything users see — UI copy, colours, terminology, documents. Use whenever writing a spec or building/changing screens, labels, messages or customer-facing text.
---
# Meridian brand guidelines

Owner: Brand & Marketing (fictitious). Version 1.0.

## Identity
- Name: "Meridian Mutual" in customer-facing text; "Meridian" in the internal portal. Never abbreviate to "MM".
- Logo mark: white shield-check on Meridian Blue. Do not recolour, stretch or place on busy backgrounds.

## Colour (use theme tokens, never hex values in components)
| Token | Hex | Use |
|---|---|---|
| `primary` | #0B3D91 Meridian Blue | Navigation, primary actions, key figures |
| `secondary` | #00796B Teal | Financial / premium highlights |
| `accent` | #F2A900 Gold | Sparing emphasis only |
| `success` / `warning` / `error` / `info` | theme | Status only — never decoration |

## Voice and tone
- Clear, calm, plain English. Short sentences; active voice; no jargon without explanation.
- Address the user as "you"; describe what happened and what to do next ("This quote expired on 3 Dec. Create a new quote to bind coverage.").
- Never blame the user. No exclamation marks in errors. No humour about losses or claims.

## Terminology (use exactly)
policyholder (not "client"), quote, issue (not "activate"), cancel, claim, first notice of loss (FNOL in internal UI only),
deductible, limit, premium, settlement, adjuster. Money as `$1,234.56`; dates as `3 Dec 2026` style via `formatDate`.
