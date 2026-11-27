# intent/ — the artifact chain

Each change gets a folder `intent/<ID>-<slug>/` holding the artifacts the AI-native SDLC commits stage by stage:

| File | Stage | Written by | Accepted by |
|---|---|---|---|
| `intent.md` | 1 Plan | Originator + Copilot (`/intent`) | Product owner |
| `spec.md` | 2 Design | Copilot (`/spec`) with policy skills | Product owner (+ policy owners for flagged concerns) |
| `plan.md` | 3 Build | Copilot Plan agent (`/plan`) | Engineer (`Approved by:`), tech lead if higher risk |

Then the diff + tests and the PR (with REVIEW.md findings) complete the trail. Templates are in `_templates/`.
IDs: backlog `FEAT-nn`, bugs `BUG-yyyymmdd-slug`, incidents `INC-yyyymmdd-slug`.
Source of truth: this repo. If you also track work in Jira/Azure Boards, put the ticket id in intent.md and the commit
SHA of intent.md in the ticket (the playbook's "linkage as the minimum bar").
