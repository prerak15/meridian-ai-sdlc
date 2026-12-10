# intent/ — the artifact chain (the intent home)

Every change gets a folder `intent/<ID>-<slug>/`. Each stage ends by committing an artifact that the next stage reads;
together with the diff, its tests and the local review findings they are the audit trail.

| File | Stage | Written by | Accepted by |
|---|---|---|---|
| `intent.md` | 1 Plan | Originator brainstorming with Copilot (`/write-intent`) | Product owner (`Status: accepted`) |
| `spec.md` | 2 Design | Copilot (`/write-spec`) with the brand, security, compliance and UX skills | Product owner; flagged concerns resolved with policy owners; tech lead for higher risk |
| `plan.md` | 3 Build | Copilot **Plan** agent (`write-plan` skill) | Engineer (`Approved by:`); tech lead or architect for higher risk |

Each `write-*` skill in `.github/skills/` holds its document's outline. IDs: ticket `FEAT-nn`, bug `BUG-yyyymmdd-slug`. Work on a branch named `feat/<ID>-<slug>` or
`fix/<ID>-<slug>` so the hooks can find the folder. Every change has its own ID.

**Accepting.** The person accepting edits the `Status` line (`Status: accepted · Accepted by: <name>, <yyyy-mm-dd>`,
or `Status: approved · Approved by: …` for plan.md). The agent cannot write that line, nor write the artifacts from
the terminal.

**Open questions** are numbered at the start of a line (`1.`, `C1.` …), and only a line
`Answer (<name>, <yyyy-mm-dd>): <their words>` under one answers it. The next stage waits for every answer.

**Verdict records.** `verification.md` and `review.md` in the change folder are written by the `verdict-gate` hook: each
final reply of the `verifier` and `reviewer`, with its time, commit and verify result. Nobody edits them; commit them
with the change.

**Source of truth.** The repo is the source of truth for these artifacts. If your work computer also tracks the work in
Jira/Azure Boards, use linkage as the minimum bar: put the ticket id in intent.md and the intent.md commit SHA in the ticket.
