---
name: insurance-compliance
description: Regulatory and compliance standard for Meridian insurance data and decisions. Use whenever a change touches pricing, policy lifecycle, claims decisions, personal data, audit trail, retention or reporting.
---
# Insurance compliance standard

Owner: Compliance Officer (fictitious). Version 1.0.

1. **Auditability** — every state change to customers, policies and claims must be attributable (who, what, when,
   correlation id). It must go through `AuditableEntity` + EF so the audit interceptor records it. Audit rows are never
   updated or deleted by application code.
2. **Explainable pricing** — every premium adjustment is a named `RatingFactor` visible to the agent. No hidden loadings.
   Rating must not use protected characteristics (race, religion, gender, disability, nationality); age is permitted
   only where the product rules already allow it.
3. **Fair claims handling** — decisions (approve/deny) record a reason in claim notes; denials require a specific
   reason; settlement above the adjuster authority limit requires a Claims Manager. Payments equal approved amounts.
4. **Personal data minimisation** — collect only fields the product needs; PII (names, emails, phone, DOB, addresses,
   VINs) never in logs, error messages, URLs or analytics. Exports containing PII require the Admin role.
5. **Cancellations and refunds** — refunds are calculated server-side pro-rata; fees and taxes treatment must match the
   filed rules in `insurance-domain-rules`.
6. **Retention** — no hard deletes of policies, claims or audit rows; use status changes.

Flag in the spec's "Areas of concern" any requirement that conflicts with these rules, naming the Compliance Officer as
the policy owner to resolve it.
