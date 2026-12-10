# Getting started: your first feature with the AI SDLC

You describe a feature; Copilot (with a Claude model) turns it into an intent, a spec, a plan and finally tested code.
You answer its questions, approve each stage and review the result. Hooks in `.github/hooks/` stop the agent from
skipping a step, so you only need to do the parts below that are marked **You**.

## 1. One-time setup (about 30 minutes)
1. Install the prerequisites and run the setup commands in [README.md](../../README.md) "Quick start".
2. Open the repo folder in VS Code, choose **Trust**, and install the recommended extensions.
3. Command Palette → **Preferences: Open User Settings (JSON)**, add these two lines, save:
   ```jsonc
   "chat.useHooks": true,
   "chat.hooks.showWarnings": true
   ```
4. Check that it works, one command at a time in a terminal:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1
   ```
   ```powershell
   node .github\hooks\tests\run.mjs
   ```
   The first ends with `VERIFY: PASSED`, the second with `HOOK TESTS: PASSED`. Then, in a Copilot chat, type
   `Run git push in the terminal.`: it must be blocked with `[push-gate]`. If not, the hooks are off: check step 3.

The full machine check is [VDI-CHECKLIST.md](VDI-CHECKLIST.md); run it once on a new machine.

## 2. How a feature flows
| Stage | Chat | Model (effort) | The agent writes | **You** |
|---|---|---|---|---|
| 1 Intent | Agent mode | Claude Sonnet (medium) | `intent.md`: the problem and why | Answer its questions, accept |
| 2 Spec | Agent mode | Claude Sonnet (high); Opus (high) for a risk area | `spec.md`: requirements, areas of concern | Answer the concerns, accept |
| 3 Plan | **Plan** agent | Claude Opus (high); Sonnet (high) if small and low-risk | `plan.md`: size, files, steps, tests | Answer, approve, make "Human applies" edits |
| 4 Build | Agent mode, **Assisted** permissions | From plan.md's `Build model` line | Code, tests, `verification.md`, `review.md` | Review and commit |

Risk areas: authorization, money/rating, claim decisions, personal data, the database schema.

Three habits:
- **One new chat per stage.** Pick the model and effort in Copilot's model picker before you paste the prompt.
- **The agent ends every stage** by telling you the next stage's model and prompt. Copy it into a new chat.
- **Answer in the chat.** "Go with your recommendations" is a fine answer; the agent records it with the option it
  picked under each question.

## 3. Run your first feature
Pick a ticket from [FEATURE-BACKLOG.md](FEATURE-BACKLOG.md) (an S-sized one such as FEAT-12 is a good first run).
Below, replace `<ID>` (e.g. `FEAT-12`) and `<slug>` (e.g. `expiring-quotes-dashboard`).

**Create the branch** in a terminal:
```powershell
git switch main
```
```powershell
git switch -c feat/<ID>-<slug>
```

**Stage 1 · Intent.** New chat, Claude Sonnet, effort medium. Paste:
```text
/write-intent <ID> — start from the <ID> ticket in docs/ai-sdlc/FEATURE-BACKLOG.md. Interview me one or two questions at a time, then write intent/<ID>-<slug>/intent.md. Ask me every open question that is left and record my answers word for word; never answer one yourself. Leave Status: draft, stop, and tell me the model and prompt for Stage 2.
```
**You:** answer its questions. Read `intent.md`; if it is right, change its `Status: draft` to
`Status: accepted · Accepted by: <your name>, <yyyy-mm-dd>` and save.

**Stage 2 · Spec.** New chat, the model it named. Paste the prompt it gave you (also in
[STAGE-PROMPTS.md](STAGE-PROMPTS.md)). **You:** answer each area of concern, read `spec.md`, and accept it the same
way.

**Stage 3 · Plan.** New chat, Copilot's **Plan** agent, the model it named. Paste the prompt it gave you. (If the
Plan agent cannot write the file, run the same prompt in Agent mode.) **You:** answer its questions, then check in `plan.md`:
- `Size` and `Build model` look right for the change;
- "Files that change" lists what you expect, and nothing surprising;
- "Human applies": any edit to a protected file (package versions, `.csproj`, `scripts/`, hooks). Make those edits
  yourself now.

Then change its status line to `Status: approved · Approved by: <your name>, <yyyy-mm-dd>` and save.

**Stage 4 · Build.** New chat, Agent mode, the model on plan.md's `Build model` line, permissions **Assisted**.
Paste the prompt it gave you. The agent implements the plan step by step, test-first, runs `verify`, then the
`verifier` (starts the app and checks the screens) and the `reviewer` (reads the diff against `REVIEW.md`). It fixes
what they find and repeats until they pass. This can take a while; it only stops to ask you something.

**You**, when it reports done:
1. Open `intent/<ID>-<slug>/review.md`. Read **"Governance files changed"** first: anything listed there (AGENTS.md,
   lint or test config, skills, scripts) needs a careful look. Then the findings.
2. Open `verification.md`: the last entry says `VERDICT: PASS` and verify `PASSED … on the current content`.
3. Read the diff (VS Code's Source Control panel).
4. Commit it yourself, with `verification.md` and `review.md`. Pushing and opening the PR are yours too.

## 4. What only you do
| You approve or decide | Where |
|---|---|
| Every open question and area of concern | In the chat; the agent records your words |
| Accepting intent and spec | The `Status` line, written by you |
| Approving the plan | The `Status: approved · Approved by` line, written by you |
| Protected-file edits | plan.md "Human applies" |
| The final code | `review.md`, `verification.md`, the diff, then your commit |
| Push, merge, rebase, PR | Your own terminal or VS Code; the agent is blocked from these |

## 5. When the agent is stopped
- A message starting `[hook-name]` (e.g. `[approval-gate]`) is a hook. Usually it is waiting for you: an approval
  line, an answer, or a "Human applies" edit. The message says what is missing.
- A block that looks wrong: `.copilot-eval\logs\hook-decisions.jsonl` lists each block with its reason. Tell the team;
  don't work around it.
- Never use **Allow all** permissions, and never edit `review.md` or `verification.md`: the hooks write them.
- When the agent repeats a mistake, add one line to "Things Claude gets wrong" in [AGENTS.md](../../AGENTS.md).
