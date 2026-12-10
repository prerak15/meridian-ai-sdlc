# Anthropic AI-Native SDLC Playbook — implemented for GitHub Copilot with Claude models

This repository implements **Anthropic's *The AI-Native SDLC Playbook*** as its architecture, for engineers who use
**GitHub Copilot in VS Code with Claude models** on Windows. Scope agreed for this project:

- **Stages 1–5** are implemented. **Stage 6 (Maintain) is out of scope.**
- **Stage 5 (Deploy) is local only**: the AI review against `REVIEW.md` and the approval-gate hook run on the
  engineer's machine. Nothing is pushed, no PR automation, no CI/CD — no code or data leaves the machine.
- Nothing is added beyond the playbook except the application itself. A run is judged by its tests (`verify.ps1`), the `verifier` and the `reviewer`.
- Where Copilot cannot do what the playbook describes, it is listed under [Not compatible with Copilot](#not-compatible-with-copilot)
  for a decision — nothing has been substituted silently.

The playbook's thread: every stage **commits an artifact** that the next stage reads —
`intent.md → spec.md → plan.md → diff + tests → review findings` — and that chain of commits is the audit trail.
Humans stay accountable at each gate.

## Where each play lives

| Stage | Play (playbook) | Implemented as | Copilot reads it from |
|---|---|---|---|
| 1 Plan | Capture as intent.md | `intent/<ID>-<slug>/intent.md`; template encoded as skill `write-intent`; intent home = `intent/` in the repo | `.github/skills/write-intent` (invoke `/write-intent`) |
| 2 Design | Requirements and design | `spec.md` beside intent.md; slash command `/write-spec`; brand, security, compliance and UX policies as skills | `.github/skills/write-spec`, `brand-guidelines`, `secure-api-endpoint`, `insurance-compliance`, `vue-ui-standards` (+ `insurance-domain-rules`, `ef-core-schema-change`) |
| 3 Build | Plan mode as the default starting point | Copilot **Agent** mode + skill `write-plan` → committed `plan.md` with "Approved by"; `approval-gate` blocks code until a person approves it (Copilot's built-in Plan agent is read-only and cannot write plan.md) | `.github/skills/write-plan` (invoke `/write-plan`) |
| 3 Build | Auto mode | Copilot **Agent** mode with **Assisted permissions** (VS Code's auto mode: the agent works without asking and stops for clarifications and at the gates); the hooks are the safety net in every mode | The chat's permissions picker; `chat.useHooks` in User settings — [VDI-CHECKLIST.md](VDI-CHECKLIST.md) E |
| 3 Build | The CLAUDE.md | Commands (with healthy output) · Conventions · Architecture · Things Claude gets wrong · Verifying your work | `AGENTS.md` |
| 3 Build | Skills as institutional knowledge | One folder per policy with `SKILL.md`, named owner and version | `.github/skills/<name>/SKILL.md` |
| 3 Build | Hooks as build-time guardrails | `tool-gate` (Playwright's run-code tools; GitHub write tools, to be re-reviewed for the work repository; commands the guards cannot read; scripts not committed as they are), `protect-paths` (what the PR cannot show or the platform team owns: versions, project files, migrations, secrets, `scripts/`, verify results, the hooks and their settings, the verdict records, `.git/`, anything outside the repo; a folder or wildcard counts as every file it reaches; the rest goes to PR review, with the reviewer's "Governance files changed" list), `no-credentials`, `git-gate` (history, git settings, files from other commits), `format-and-lint`; tested by `node .github/hooks/tests/run.mjs` | `.github/hooks/sdlc-gates.json` → `.github/hooks/scripts/*.mjs` |
| 3 Build | Plan ↔ implementation sync hook | `plan-sync` (before the agent's `git commit`, reading plan.md as it will be committed; the reviewer lists unplanned files for the engineer's commits) | `.github/hooks/sdlc-gates.json` (preToolUse) |
| 3 Build | Parallel sessions and subagents | git worktrees (one VS Code window each); subagents `researcher`, `code-simplifier`, `verifier` | `.github/agents/*.agent.md` |
| 3 Build | Legacy systems / source of truth | Repo is the source of truth; linkage rule for Jira/Azure Boards | `intent/README.md` |
| 4 Test | Give Claude a feedback loop | `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` (one command, ends "VERIFY: PASSED"); bug fix = failing test first; `protect-tests` hook; browser via MCP for UI; `verifier` subagent | `AGENTS.md`, `.github/hooks/sdlc-gates.json`, `.mcp.json` (Playwright) |
| 4 Test | Continuous evals | `evals/tasks/*.json` + `evals/check.mjs`, run locally when the agent configuration or model changes | — (run by the engineer) |
| 5 Deploy | AI in the review loop (local) | `REVIEW.md` passes run by the `reviewer` subagent; findings feed AGENTS.md | `REVIEW.md`, `.github/agents/reviewer.agent.md` |
| 5 Deploy | Hooks as approval gates (local) | `push-gate`: the agent acts up to the gate — push, remotes, `gh`, publish, deploy are blocked; `git-gate`: no merge, rebase, reset, tag or git config | `.github/hooks/sdlc-gates.json` (preToolUse) |
| 1–3 | Humans stay accountable at each gate | `approval-gate`: the agent cannot write `Status: accepted/approved`, `Accepted by` or `Approved by`, and writes the artifacts with the edit tools only; no spec before a person accepted intent, no plan before an accepted spec, no code (edited, moved, deleted or generated) before a person approved plan.md; code is never written from the terminal | `.github/hooks/sdlc-gates.json` → preToolUse |
| 1–3 | Open questions go to the engineer | `question-gate`: no spec while intent.md has an unanswered open question, no plan while spec.md has an unanswered area of concern, no code while plan.md has one; only `Answer (<name>, <yyyy-mm-dd>): …` counts, an unnumbered line ending in "?" counts as a question too, and a recorded answer must be words the engineer typed (`prompt-log` records each prompt on `userPromptSubmitted`); `stop-gate`: a turn cannot end without asking them (where Copilot passes a transcript the hook can read) | `.github/hooks/sdlc-gates.json` → userPromptSubmitted, preToolUse, agentStop |
| 4 | Completion gate | `stop-gate`: a turn cannot end with code changed in the chat (uncommitted or committed) unless the last `PASSED` run in `.copilot-eval/verify/last.json` checked exactly the files there now (a content fingerprint); `verdict-gate`: verifier/reviewer must end with `VERDICT: PASS/FAIL/BLOCKED` (the last one counts; a verifier PASS must match last.json; after two retries the reply reaches the caller marked BLOCKED) and every verdict is kept in the change's `verification.md` / `review.md` | `.github/hooks/sdlc-gates.json` → agentStop, subagentStop |

## Working a change, stage by stage

Branch first: `git switch -c feat/FEAT-02-withdraw-quote` (bug fixes: `fix/<ID>-<slug>`).

**One stage per chat session.** Start a new Copilot chat for each stage (intent, spec, plan, implement + test, review)
and give it only that stage's job, e.g. "Write spec.md for intent/FEAT-02-withdraw-quote". A prompt such as "implement
FEAT-03 in AI SDLC" asks for every stage at once; the agent then reaches each gate, the `approval-gate` hook stops it,
and the session ends waiting for you. That is the intended behaviour: answer its open questions, accept the artifact
yourself (edit the `Status` / `Approved by` line), then start the next session. The model, effort and
prompt for each stage, and the exact acceptance lines, are in [STAGE-PROMPTS.md](STAGE-PROMPTS.md).

### Stage 1 · Plan — capture as intent.md
1. In Copilot Chat run **`/write-intent FEAT-02`** and describe the problem in your own words. Copilot asks the questions an
   analyst would ask (scope, users, constraints, success).
2. It writes `intent/FEAT-02-withdraw-quote/intent.md` from the template, then asks you its open questions and records
   your answers under them. Correct anything it misunderstood.
3. **Gate:** the product owner reviews it and accepts it (`Status: accepted · Accepted by: …`). That starts Stage 2.

### Stage 2 · Design — requirements and design in one session
1. **`/write-spec intent/FEAT-02-withdraw-quote`**. Copilot reads the intent and the affected code, applies the brand,
   security, compliance and UX skills, and writes `spec.md` with **areas of concern flagged**.
2. Work through the flagged concerns first, each with its named policy owner: the agent asks each one and records
   your answer; no plan is written until all are answered.
3. **Gate:** the product owner accepts spec.md and commits it alongside intent.md (a tech lead too for higher-risk
   changes).

### Stage 3 · Build
1. **Plan mode.** In a new chat in **Agent** mode, run `/write-plan intent/<ID>-<slug>`: it reads `intent.md` and
   `spec.md` and writes `plan.md`, and `approval-gate` keeps code untouched until the plan is approved (Copilot's
   built-in Plan agent is read-only, so it cannot write plan.md). Interrogate it: *what could this break, which step
   is riskiest, what did you choose not to do?* Iterate until an engineer who never saw the conversation could
   implement from the plan alone.
2. Fill **Approved by**, make the "Human applies" edits, and commit them with `plan.md`. **Gate:** engineer approves;
   tech lead or architect for higher risk.
3. **Auto mode.** In a new chat, switch to **Agent** mode with **Assisted** permissions and let Claude implement the
   approved plan. The inner-loop commands run without prompts and a model reviews the rest; the hooks guard every
   action whichever mode is on. With a solid plan the implementation is often a single pass.
4. When the work departs from the plan, update plan.md in the same commit — the `plan-sync` hook blocks a commit whose
   code files aren't in the plan.
5. Use subagents for repeated jobs: `researcher` for questions, `code-simplifier` once the plan steps are done and
   their targeted checks pass, before the full `verify` (not for `Size: S`). For independent pieces,
   use parallel worktrees (`git worktree add ../meridian-FEAT-03 -b feat/FEAT-03-…`); start with two or three and add
   sessions only while your review keeps up.
6. **CLAUDE.md rule:** when Claude makes the same mistake twice, the correction goes into "Things Claude gets wrong"
   in AGENTS.md.

### Stage 4 · Test
1. Every task ends with `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` and its pasted output. Plans state quantifiable targets ("integration test
   `Withdraw_by_adjuster_is_forbidden` passes").
2. **Bug fixes:** reproduce as a failing test, run it, confirm it fails for the expected reason, commit it, then fix
   the code. On `fix/*` branches the `protect-tests` hook blocks edits to existing tests.
3. **UI work:** Claude uses the Playwright browser (MCP) to open the screen, compare, adjust — two or three rounds.
4. Run the **`verifier`** subagent: fresh context, runs `verify` in the foreground, starts the app with
   `scripts/app.ps1 start` (keeps the dev data; returns by itself), creates the records its checks need through the
   API, and always stops it with `app.ps1 stop`,
   reports mismatches with plan.md, fixes nothing, and ends with `VERDICT: PASS|FAIL|BLOCKED`. A reply without a
   verdict is rejected by `verdict-gate`; if it still comes back without one, the main agent runs `verify` itself
   instead of reporting status. Every verdict is appended to the change's `verification.md`.
5. **Evals:** when AGENTS.md, a skill, an agent or a hook changes — or you change model — run `evals/` (see its README).

### Stage 5 · Deploy (local review only)
1. Once the full `verify` has passed, run the **`reviewer`** subagent (it may run alongside the verifier: it only
   reads): Bugs, Security and Compliance passes from `REVIEW.md` over the whole diff, against spec.md and plan.md,
   files outside plan.md flagged, findings ranked by severity, ending with a `VERDICT:` line (kept in `review.md`). Fix the Important
   findings, run `verify` again, and re-run the reviewer with its `Reviewed at` time: it re-reviews the files changed
   since.
2. **Gate:** the engineer (tech lead for higher-risk code) accepts and commits locally. The agent cannot pass the gate —
   `push-gate` blocks pushing, remotes, GitHub CLI, publishing and deploying.
3. When the review flags a mistake for the second time, the engineer adds the reviewer's proposed line to AGENTS.md in
   the same change.

## Measuring it (playbook indicators, Stages 1–5)
See [EVALUATION-SCORECARD.md](EVALUATION-SCORECARD.md).

## Not compatible with Copilot
Plays, or parts of plays, that Copilot cannot do as the playbook describes. None has been substituted — each needs a
decision.

| # | Playbook says | Copilot reality | Options |
|---|---|---|---|
| 1 | CLAUDE.md is the file the agent reads every session | Copilot reads `AGENTS.md` (CLAUDE.md only in its deprecated Local harness) | Current: the CLAUDE.md content lives in AGENTS.md |
| 2 | Skills and subagents live in `.claude/skills/<name>/` and `.claude/agents/` | Copilot reads `.github/skills/` and `.github/agents/*.agent.md` (`.claude/` only in the deprecated Local harness); agent tools use Copilot's aliases (`read`, `search`, `edit`, `execute`) | Current: `.github/skills/`, `.github/agents/` |
| 3 | Plan mode **enforces** no edits until the plan is accepted | Copilot's Plan agent is read-only: it cannot write plan.md or record the engineer's answers, so Stage 3 runs in Agent mode, which does not block edits by itself | Current: `approval-gate` blocks code changes until a person approved plan.md; `plan-sync` checks the agent's commits. The agent cannot run a script that is not committed, write code from the terminal or apply patches, but a terminal command is judged by its text, which is best effort — review the diff |
| 4 | Hooks fire on every Claude action and block with exit code 2 | Copilot reads `.github/hooks/*.json` (`version: 1`, events `userPromptSubmitted`, `preToolUse`, `postToolUse`, `agentStop`, `subagentStop`). A preToolUse deny is exit 2 or `permissionDecision: deny`, and a preToolUse hook that crashes denies; a stop hook keeps the agent working only with `{"decision":"block"}` on exit 0, and a stop hook that crashes or times out lets the turn end | Current: `sdlc-gates.json` uses Copilot's format; every guard turns its own errors into a deny or block, and the tests (`node .github/hooks/tests/run.mjs`) feed it Copilot's events. `chat.useHooks` must be on in User settings |
| 5 | Non-engineers write intent.md in claude.ai / Cowork with a GitHub connector | Copilot has no equivalent for non-engineers | Product owner uses Copilot Chat in VS Code, or writes intent.md by hand |
| 6 | Stage 2: merging an accepted intent.md triggers a non-interactive job that writes spec.md | Needs CI + headless agent; excluded (local only) | Run `/write-spec` by hand (the playbook's own first step) |
| 7 | Front-end mocks in Claude Design, exported to Claude Code | Not available in Copilot | Describe UI in spec.md; Playwright screenshots for the visual loop |
| 8 | Continuous evals run non-interactively in CI on every config change | Copilot in VS Code has no headless runner; CI excluded | Run evals locally (manual) when configuration or model changes |
| 9 | Managed settings (deny/allow lists, sandbox, managed hooks only, required version) owned by the platform team | Copilot equivalents are GitHub org/enterprise Copilot policies + VS Code enterprise policies (`permissions.defaultMode`, `permissions.disableBypassPermissionsMode` to forbid Allow all, the ChatHooks policy, allowed MCP servers), set by your admins | Until they are set, each engineer's User settings (VDI-CHECKLIST E) carry the rules, and the hooks refuse the agent's edits to repo settings and to VS Code or Copilot settings. Ask your Copilot admin which policies apply |
| 10 | OpenTelemetry export of agent sessions for measurement | Copilot does not export sessions to OTel | Local only: the hooks log every block, verdict and hook error with its time (`.copilot-eval/logs/hook-decisions.jsonl`) and the engineer's prompts for seven days (`prompts.jsonl`); nothing is exported |
| 11 | Reviews via the managed Code Review service / claude-code-action on PRs, `@claude` fix loop, babysit-PR command | Excluded by scope (local review only) | `reviewer` subagent locally |

## Windows machine baseline (lessons from FEAT-03)
- Put `dotnet`, `git`, `node` and `npm.cmd` on the User or System PATH, not only one window's: agents' terminals read
  PATH from the registry, and a tool missing there shows up as "not recognized" mid-run. Check in a new VS Code
  terminal. Agents never redirect with `>`/`*>` (UTF-16 on Windows PowerShell 5.1); the scripts write UTF-8 logs.
- `verify` writes its own UTF-8 log and `.copilot-eval/verify/last.json`; only one run at a time (a second prints
  `VERIFY: BLOCKED`). Agents read the result from that file instead of the terminal.
- Agents start and stop the app with `scripts/app.ps1 start|stop`, never `dotnet run`, `npm run dev` or a VS Code
  task in a background terminal.

## Keeping a session fast
**Rule:** a speed-up may only skip work that is provably redundant (every file it checked still has the content it
checked). None of the
ones below narrows a check, and a check that could not finish reports BLOCKED, never PASS.

- **Hooks:** `.github/hooks/sdlc-gates.json` registers one preToolUse command, `pre-tool.mjs`, which runs all nine
  guards in a single Node process (one process per tool call instead of nine). Reads and searches run only
  `tool-gate` (no git calls); the other guards act only on edits and commands. `prompt-log` adds one Node start per
  prompt, not per tool call. `format-and-lint` starts Prettier and ESLint directly from
  `client/node_modules`, in parallel, without npx or a shell; it does not format C# (~15 s per call on Windows).
- **verify:** formats the changed C# and client files once per run, and runs the client checks alongside the .NET steps. Every
  step prints its time: read those times before guessing where a run spends it.
- **Checks:** during implementation run only the affected test project or class
  (`dotnet test --project tests/Meridian.UnitTests --filter-class "*Name*"`); run the full `verify` once at the end,
  after `code-simplifier`, so one run covers both.
  Subagents use `verify -IfStale`, which reuses that run when every file it checked is unchanged, instead of
  rebuilding.
- **Subagents:** after verify passes, `verifier` and `reviewer` run at the same time (only the verifier starts the app).
  The verifier reads screens with page snapshots plus a screenshot of each changed screen and of each state whose
  layout the spec describes. The reviewer reads the whole diff once; after a fix it re-reviews only the files written
  since its `Reviewed at` time. No `code-simplifier` for `Size: S`.
- **Prompts:** the inner-loop and read-only commands (`dotnet test`, `verify.ps1`, `Get-Content`, `git --no-pager diff`,
  the verifier's calls to the local API …) run without asking, by the terminal rules in your User settings; in an
  **Assisted** chat a model approves the rest or asks you, so the agent does not stall while you are away.
- **Sessions:** one chat per stage keeps each context small; a long single session re-sends its whole history on every
  model request. Build starts in a new chat with the prompt the plan turn ends with.
- **Node:** Node 22 (22.22.2 or newer) is the supported line; no PATH workaround is needed.
- **The machine (an IT decision; no check changes):** antivirus scans every process start (~0.7 s each on the work
  machine; every hook call and check starts several). Ask IT to exclude the repo, the NuGet cache (`%USERPROFILE%\.nuget\packages`) and the Node and
  .NET folders; on Windows 11 a Dev Drive speeds up builds and `npm` further.

**Baseline to compare against** (FEAT-12 on the Windows work machine, before these changes): agent time 60m42s
(reference run 18m38s), Build turn 46m08s; subagents 153 s, 267 s and 348 s one after another; full verify twice (84 s
and 73 s); `app.ps1 start` blocked 303 s; Node 22 failure ~51 s; a protected `.csproj` edit ~2m17s; review-fix loop
plus second verify 5m14s; 20–54 s of hook time per tool call. Target: a simple feature end to end in ≤ 25 min of agent
time. Record the next run's numbers in [EVALUATION-SCORECARD.md](EVALUATION-SCORECARD.md).
