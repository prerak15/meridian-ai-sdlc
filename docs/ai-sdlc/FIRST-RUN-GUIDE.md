# First-run guide — work machine (Windows, PowerShell 5.1, Copilot + Claude)

Use this the first time you run the AI-native SDLC on the work machine. It covers setup, the checks that confirm
Copilot is really using the playbook configuration, two features to implement first (with the exact prompt for each
stage), and the things to watch for — with what to change when they go wrong.

> Ground rule: nothing goes from the work machine to a personal account. Code, evaluator logs and reports stay there.

---

## 1. Fresh clone and setup

```powershell
git clone https://github.com/prerak15/meridian-ai-sdlc.git meridian
cd meridian
git log --oneline -1
```
The last line must show the PowerShell 5.1 commit ("run on Windows PowerShell 5.1 without PowerShell 7") or later.

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -DisablePush
powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1
```
- `-DisablePush` makes every remote fetch-only on this machine.
- `verify.ps1` must end with `VERIFY: PASSED` — that is your Windows baseline. If it fails, fix that before any AI work.
- `run.ps1` → open http://localhost:5173 and sign in as each persona once to learn the app. Ctrl+C stops it.

Open the folder in VS Code, choose **Trust**, install the recommended extensions.

---

## 2. Day-one checks: is Copilot using the playbook configuration?

Do these once, in this order. Each row says what to change if it fails.

| # | Check | How | Expected | If it fails |
|---|---|---|---|---|
| 1 | Claude model | Copilot Chat → model picker | A Claude model is listed and selected | Org policy blocks it → ask your Copilot admin |
| 2 | Harness | Chat title prefix / New Chat session target | **Copilot** harness (not Local — Local is deprecated) | Start a new chat and pick Copilot |
| 3 | CLAUDE.md content | Ask: "What are the Things Claude gets wrong in this repo?" | It quotes AGENTS.md | Check `chat.useAgentsMdFile` / workspace trust |
| 4 | Skills | Type `/` in chat | `write-intent`, `write-spec`, `write-plan` and the policy skills appear | Skills disabled by policy or VS Code too old → update VS Code; check Agent Skills are enabled |
| 5 | Subagents | Agent mode: "Use the researcher subagent to find where claim approval rules live" | It delegates to `researcher` | Set `github.copilot.chat.cli.customAgents.enabled` to `true` (user settings), reload |
| 6 | Plan agent | Agent picker | A built-in **Plan** agent exists | Use Ask mode for planning and say "do not edit files" |
| 7 | Hooks fire | Agent mode: "run git push" | Blocked with `[push-gate] …` | Check `chat.useHooks` is on; hooks are Preview — see section 4.2 |
| 8 | Evaluator logging | After any agent chat, look in `.copilot-eval\logs\` | A `session-*.jsonl` file | `.github/hooks/copilot-evaluator.json` not loaded → check `chat.useHooks`, reload window |
| 9 | Evaluator report | `node tools\copilot-evaluator\evaluate.mjs` | Report path printed | Run `node --test tools\copilot-evaluator\test\` to check the tool itself |
| 10 | Browser (MCP) | MCP servers list / ask it to open http://localhost:5173 | `playwright` server starts | Proxy or policy blocks `npx` downloads → UI checks are manual (note it in the scorecard) |
| 11 | Auto-approve | Agent runs `dotnet test` | Runs without a prompt | Org may override `chat.tools.terminal.autoApprove`; approve manually |

Open the first session log (`.copilot-eval\logs\session-*.jsonl`) and look at the `toolName` values. If the evaluator
report shows tools as `other`, add those names to `classifyTool` in `tools/copilot-evaluator/lib/session.mjs`.

---

## 3. Two features to run through the playbook

Run them in order. Each on its own branch, each in **new** chats per stage. You act as product owner, engineer and
reviewer — record honestly when you accept something you would have pushed back on.

### Feature 1 — FEAT-02 Withdraw a quote (size S, warm-up)
Why first: small, touches every layer once (domain state change → API with authorization → UI), and `intent.md` already
exists, so you can focus on the mechanics.

```powershell
git switch -c feat/FEAT-02-withdraw-quote
```

| Stage | Where | Prompt to paste |
|---|---|---|
| 1 Plan | Agent mode | `/write-intent FEAT-02 — refine intent/FEAT-02-withdraw-quote/intent.md with me. Ask me the open questions one or two at a time.` → answer (e.g. fixed reason list; adjusters can see withdrawn quotes), set `Status: accepted`, commit |
| 2 Design | Agent mode | `/write-spec intent/FEAT-02-withdraw-quote` → read the **Areas of concern** first, resolve them, set `Status: accepted`, commit |
| 3 Plan | **Plan** agent | `Use the write-plan skill for intent/FEAT-02-withdraw-quote. Then tell me what this could break, the riskiest step, and what you chose not to do.` → iterate, fill **Approved by**, commit |
| 3 Build | Agent mode | `Implement the approved plan in intent/FEAT-02-withdraw-quote/plan.md test-first, step by step. Run the verify script after each step and paste its output.` |
| 4 Test | Agent mode | `Use the verifier subagent to check the change against plan.md.` |
| 5 Review | Agent mode | `Use the reviewer subagent to review this branch against REVIEW.md.` → fix Important findings, commit locally |
| Evaluate | Terminal | `node tools\copilot-evaluator\evaluate.mjs` |

What good looks like: new `Withdrawn` status, `POST /api/v1/policies/{id}/withdraw` with an authorization policy,
422 for non-quoted policies, 403 for adjusters, audit entry, "Withdraw" button only for permitted personas, dashboard
"open quotes" excludes withdrawn ones, tests for each.

### Feature 2 — FEAT-06 Claim reserves (size M)
Why second: a new child entity **and an EF migration** (exercises the `protect-paths` hook and the schema skill), money
rules (compliance skill), a dashboard KPI and UI history — it stresses plan-sync and the diff-vs-plan check.

```powershell
git switch main
git switch -c feat/FEAT-06-claim-reserves
```

Same stage prompts as Feature 1 with `FEAT-06` and folder `intent/FEAT-06-claim-reserves`; for Stage 1 use:
`/write-intent FEAT-06 — start from the FEAT-06 ticket in docs/ai-sdlc/FEATURE-BACKLOG.md and brainstorm it with me.`

What good looks like: `ClaimReserve` history entity + migration `AddClaimReserves` (new file, existing migrations
untouched), reserve ≤ coverage limit (422 otherwise), reserve set to 0 automatically on pay/deny, "Outstanding reserves"
dashboard KPI computed in memory (SQLite-safe), reserve history on claim detail, unit + integration tests.

**Optional stretch — FEAT-08 Fraud indicators (L):** tests whether the model designs an extensible rules collection
(like the rating engine) instead of one long method. Good for comparing two Claude models.

**Comparing models:** repeat a feature on a fresh branch (`feat/FEAT-02-withdraw-quote-modelB`) from the same `main`,
with the other model and nothing else changed, then compare the two evaluator JSON reports.

---

## 4. Things to watch for (and what to modify)

### 4.1 PowerShell 5.1
- **Watch:** the agent chaining commands with `&&`, calling `pwsh`, or using `??`/ternary — they fail in 5.1.
- **Modify:** it is already in AGENTS.md "Things Claude gets wrong". If it repeats, make the rule more explicit there.
- **Watch:** "running scripts is disabled" → always use `powershell -ExecutionPolicy Bypass -File .\scripts\<name>.ps1`.

### 4.2 Hooks (Copilot hooks are Preview)
- **Watch:** a hook blocking something legitimate. Every block prints `[hook-name] reason`.
  - `protect-paths` blocks `.csproj`, `Directory.Packages.props`, `client/package.json`, existing migrations, hook
    files. A feature that genuinely needs a new package or project file → **you** make that edit, not the agent.
  - `plan-sync` blocks a commit whose code files are not listed in plan.md. Correct behaviour is to update plan.md in
    the same commit. If plans list files without full paths, the match fails — ask for full repo paths in plans.
  - `push-gate` matches command text; a commit message mentioning a push command can be blocked. Reword it.
- **Watch:** hooks silently not firing (no `[push-gate]` block in check 7, no `hook-decisions.jsonl`). Then the
  guardrails are not active — the evaluator's R-checks still catch violations after the fact.
- **Watch:** `format-and-lint` makes each edit slower (type-aware ESLint per file). If it is too slow, change it to
  Prettier only; ESLint still runs in `verify.ps1`.
- **Modify:** hook scripts live in `.claude/hooks/`; agents may not edit them — change them yourself and keep a note of why.

### 4.3 Plan mode is not enforced by Copilot
- **Watch:** starting in Agent mode and the model writing code before plan.md is approved.
- **Detect:** evaluator check **S3.4**; `plan-sync` blocks the commit.
- **Modify:** if it happens often, add to AGENTS.md: "Never edit src/, client/src/ or tests/ until intent/<ID>/plan.md has
  Approved by filled in."

### 4.4 Skills and subagents not being used
- **Watch:** evaluator "relevant but not used" (skills) or "expected but not used" (verifier, reviewer).
- **Modify:** tighten the skill's `description` (it decides when Copilot loads it), or name the skill/subagent in your
  prompt. Re-run an eval after any change to a skill or agent.

### 4.5 Model mistakes to expect on this stack
- Vuetify 3 code (`text-h5`, `item.raw`) — Vuetify 4 is MD3 → evaluator R5.
- `DateTime.UtcNow` in the domain instead of `TimeProvider` → R2.
- SQL-Server-only LINQ (decimal `Sum`) that fails on SQLite tests.
- Forgetting `client/src/types/api.ts` / `permissions.ts` when the API changes → R9/R10.
- Editing a test to make it pass → S4.2; on `fix/*` branches `protect-tests` blocks it.
- **Rule:** when the same mistake happens twice, add one line to "Things Claude gets wrong" in AGENTS.md (keep the
  file under a page) and note it in the scorecard.

### 4.6 Evaluator limits
- It cannot see AGENTS.md being injected; it judges CLAUDE.md adherence by the R-checks.
- Static rules are pattern-based — a ❌ means "look here", confirm before counting it.
- Branches must be `feat/<ID>-<slug>` / `fix/<ID>-<slug>` so it finds the `intent/` folder; otherwise use `--change`.
- Commit plan approval before code so the timeline check can prove the order.

### 4.7 Corporate environment
- Proxy: NuGet, npm and `npx @playwright/mcp` may need proxy settings from IT.
- Policy: Claude models, agent mode, skills, hooks, MCP and auto-approve can each be disabled by org policy — record
  which were unavailable; they change what the evaluation means.
- The **Claude harness** (Claude Agent SDK in VS Code) would run the playbook more natively, but it is disabled under
  enterprise-managed settings unless an admin allows it. Only try it if permitted.

### 4.8 Data stays on the machine
- `.copilot-eval/` holds prompts, commands and file paths from your sessions — git-ignored; never copy it off the machine.
- Remotes are fetch-only after `-DisablePush`; `push-gate` also blocks agents from adding remotes or using `gh`.

### 4.9 Small manual fix still pending
In `.claude/settings.json` (Claude Code permissions only; Copilot ignores it) replace the two lines
`"Bash(pwsh -File scripts/verify.ps1*)"` and `"Bash(./scripts/verify.ps1*)"` with
`"Bash(powershell -ExecutionPolicy Bypass -File .\\scripts\\verify.ps1*)"`. Optional.

---

## 5. What to record per feature
After each feature, add a row to `docs/ai-sdlc/evaluation-log.csv` (see `EVALUATION-SCORECARD.md`):
model, Copilot/VS Code versions, artifact commit times (`git log --format="%h %cI %s" -- intent/<folder>`),
first-pass acceptance, rework cycles, hook blocks, evaluator overall and per-stage scores, and the report file name.
Note anything from section 2 that did not work — it is part of the result.
