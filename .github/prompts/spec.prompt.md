---
description: "Stage 2 · Design — turn an accepted intent.md into spec.md with flagged concerns"
agent: agent
argument-hint: "Path to the intent folder, e.g. intent/FEAT-02-withdraw-quote"
---
Use the **write-spec** skill together with the policy skills (insurance-domain-rules, secure-api-endpoint,
ef-core-schema-change, vue-ui-standards).

Read `${input:folder:intent/<ID>-<slug>}/intent.md` and the code it affects, then write a requirements-and-design
specification for integrating it into this codebase as `spec.md` in the same folder. Apply the skills so the design
conforms to our domain, security, data and UX standards. List every area of concern explicitly — especially
anything where policies contradict each other or the intent is ambiguous. Do not edit source code.
