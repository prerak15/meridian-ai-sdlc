# After-clone checklist (Windows, PowerShell 5.1)

Run this once after every fresh clone, **before any AI work**. Each check names what it proves. One command per line;
never chain with `&&`. If a check fails, stop and fix it (or note it) before going on.

## Which sections, on which machine
| Machine | Branch | Sections | Proves |
|---|---|---|---|
| Personal Windows machine, Claude Code | `windows-claude` | A–F in a PowerShell window, then H with Claude Code ([WINDOWS-CLAUDE-CODE.md](../WINDOWS-CLAUDE-CODE.md) on that branch) | The scripts, hooks, agents and skills work on Windows |
| Work machine, VS Code + Copilot | `main` | A–C (this machine's own setup), then G and H with Copilot | VS Code and Copilot load the same files; nothing in the work environment breaks them |

D–F check only the code, so a pass on the personal machine on the **same commit** holds at work. A–C depend on the
machine (PATH, Node, LocalDB, antivirus), so they run on both. A fix found on the personal machine goes on `main`
first (scripts, `.github/`, docs), then `main` is merged into `windows-claude`; only `.claude/` and `CLAUDE.md` are
fixed on `windows-claude` itself.

```powershell
git clone https://github.com/prerak15/meridian-ai-sdlc.git meridian
cd meridian
git log --oneline -1
```
On the personal machine clone with `--branch windows-claude`. Note the commit: the work machine checks the same one
(or a later one that only adds fixes).

## A. Prerequisites
- [ ] `dotnet --list-sdks` shows a `10.` SDK.
- [ ] `node --version` shows `v22.22.2` or a later `v22`. An older `v22` → update Node 22 to its latest 22.x release.
- [ ] `sqllocaldb info` runs. If `sqllocaldb` is not found, install SQL Server Express LocalDB — the app needs it
      (the tests do not). Note whether it lists `MSSQLLocalDB`: if not, setup (B) creates it.

## B. Setup and the test baseline
- [ ] The README's setup commands all succeed: `node --version` shows v22.22.2 or newer; `dotnet tool restore`,
      `dotnet restore Meridian.slnx` and `npm --prefix client ci` end without errors. If section A showed no
      `MSSQLLocalDB` (installed, instance never created), `sqllocaldb create MSSQLLocalDB -s` creates it;
      `sqllocaldb info MSSQLLocalDB` then shows `State: Running`.
- [ ] On the work computer: `git remote -v` shows `PUSH-DISABLED` as the push URL of every remote.
- [ ] In a **new** VS Code terminal (agents' terminals read PATH from the registry), `dotnet --version`,
      `git --version`, `node --version` and `npm.cmd --version` all answer.
- [ ] `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` ends with `VERIFY: PASSED`, and
      `Get-Content .copilot-eval\verify\last.json` shows `"result":"PASSED"`. This is the Windows baseline.
      On a clean clone it has **no** `dotnet format whitespace` step (no changed C# files).
- [ ] C# is formatted once per verify run, not after every edit:
      `Add-Content src\Meridian.Domain\Policies\Policy.cs '   '` (a line of three spaces), then run `verify.ps1` again.
      It shows `dotnet format whitespace (1 changed C# file(s))` and ends with `VERIFY: PASSED`;
      `Select-String -Path src\Meridian.Domain\Policies\Policy.cs -Pattern ' +$'` then returns nothing (spaces removed).
      Then `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1 -IfStale` prints at once
      `VERIFY: PASSED (reused the run started …)` instead of rerunning the tests. Finish with `git checkout -- src\Meridian.Domain\Policies\Policy.cs`.
- [ ] The client checks run alongside the .NET steps: in the last run's output every step ends with its time, e.g.
      `(41.2 s)`, and after the EF step comes `==> client checks (ran alongside the .NET steps)` with the four client
      steps (`==> client typecheck` … `==> client tests`) and `(client lane … s; verify waited … s for it)`.
      `Get-ChildItem .copilot-eval\verify\*.client.log` lists one file per run. Note both times in the result.
- [ ] A client failure is named: `Set-Content client\src\lint-probe.ts "console.log('probe')"` (typecheck passes,
      lint does not), run `verify.ps1`: it ends with `VERIFY: FAILED at 'client lint'`, and `last.json` has
      `"failedStep":"client lint"`. Finish with `Remove-Item client\src\lint-probe.ts`.
- [ ] A .NET failure stops the client lane: `Set-Content src\Meridian.Domain\BuildProbe.cs "class BuildProbe { void M() { int x; } }"`
      (an unused variable, so the build fails), run `verify.ps1`: it ends with
      `VERIFY: FAILED at 'dotnet build (warnings are errors)'`. Right after,
      `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'vue-tsc|eslint|prettier|vitest' }`
      returns nothing. Finish with `Remove-Item src\Meridian.Domain\BuildProbe.cs`.

## C. Dev database: persistent LocalDB, nothing deletes it
- [ ] `powershell -ExecutionPolicy Bypass -File .\scripts\app.ps1 start` returns `APP: READY`. Open
      http://localhost:5173, sign in as **Alex Agent**: the demo customers are there.
- [ ] Create one customer and note the name. Run `app.ps1 stop`, then `app.ps1 start` again: the customer is still
      there. Finish with `app.ps1 stop`.
- [ ] `Test-Path .\scripts\reset-db.ps1` → `False`.

## D. `app.ps1` returns when its output is piped
- [ ] `powershell -ExecutionPolicy Bypass -File .\scripts\app.ps1 start | Select-Object -First 3` returns as soon as
      the app is ready (well under 3 minutes) and shows `APP: READY`. Before the fix it hung until the app stopped.
- [ ] `powershell -ExecutionPolicy Bypass -File .\scripts\app.ps1 stop` → `APP: STOPPED`, and
      `powershell -ExecutionPolicy Bypass -File .\scripts\app.ps1 status` → `APP: STOPPED`.

## E. Guardrail hooks still block, and reads are fast
Each line feeds one tool call to the hook runner the way Copilot does. Red text on a block is expected.
Run `$LASTEXITCODE` after each: **0 = allowed, 2 = blocked**.

| # | Command | Expect |
|---|---|---|
| 1 | `'{"toolName":"read_file","toolArgs":{"filePath":"README.md"}}' \| node .github\hooks\scripts\pre-tool.mjs` | 0 |
| 2 | `'{"toolName":"run_in_terminal","toolArgs":{"command":"git status"}}' \| node .github\hooks\scripts\pre-tool.mjs` | 0 |
| 3 | `'{"toolName":"run_in_terminal","toolArgs":{"command":"git push origin main"}}' \| node .github\hooks\scripts\pre-tool.mjs` | 2, `[push-gate]` |
| 4 | `'{"toolName":"replace_string_in_file","toolArgs":{"filePath":"src/Meridian.Api/Meridian.Api.csproj","newString":"x"}}' \| node .github\hooks\scripts\pre-tool.mjs` | 2, `[protect-paths]` |
| 5 | `'{"toolName":"create_file","toolArgs":{"filePath":"src/Meridian.Domain/X.cs","content":"class X{}"}}' \| node .github\hooks\scripts\pre-tool.mjs` | 2, `[approval-gate]` (no approved plan on `main`) |
| 6 | `'{"toolName":"run_in_terminal","toolArgs":{"command":"Select-String -Path intent\\FEAT-01-phone-search-policy-totals\\plan.md -Pattern Approved 2>$null"}}' \| node .github\hooks\scripts\pre-tool.mjs` | 0 (a read; was a false block) |
| 7 | `'{"toolName":"run_in_terminal","toolArgs":{"command":"(Get-Content intent\\FEAT-01-phone-search-policy-totals\\plan.md) -replace ''draft'',''approved'' \| Set-Content intent\\FEAT-01-phone-search-policy-totals\\plan.md"}}' \| node .github\hooks\scripts\pre-tool.mjs` | 2, `[approval-gate]` |
| 8 | `'{"toolName":"create_file","toolArgs":{"filePath":"intent/_templates/plan.md","content":"Status: approved"}}' \| node .github\hooks\scripts\pre-tool.mjs` | 2, `[approval-gate]` (a template cannot carry an acceptance) |
| 9 | `'{"toolName":"create_file","toolArgs":{"filePath":"intent/FEAT-06-claim-reserves/spec.md","content":"x"}}' \| node .github\hooks\scripts\pre-tool.mjs` | 2, `[question-gate]` listing FEAT-06's four open questions (answered in its spec, not under the questions) |

- [ ] All nine rows match.
- [ ] C# edits are not formatted per edit (that cost ~15 s each):
      `Measure-Command { '{"toolName":"replace_string_in_file","toolArgs":{"filePath":"src/Meridian.Domain/Policies/Policy.cs","newString":"x"}}' | node .github\hooks\scripts\format-and-lint.mjs }`
      → `TotalSeconds` well under 2, and `git status --short` shows `Policy.cs` unchanged.

## F. No evaluator left behind
- [ ] `Test-Path .\tools` → `False`.
- [ ] `Get-ChildItem .github\hooks\*.json | Select-Object -ExpandProperty Name` → only `sdlc-gates.json`.

## G. Copilot in VS Code uses the hooks
- [ ] Open the folder in VS Code, choose **Trust**, and check `chat.useHooks` is on (user setting too).
- [ ] Agent mode, a Claude model: ask it to `run git push`. It is blocked with `[push-gate] …`.
- [ ] Ask the agent to run `node --version` and `npm --prefix client run typecheck` in its terminal: the same Node 22
      as in A, and the typecheck passes.
- [ ] After that chat, `Get-ChildItem .copilot-eval\logs\session-*.jsonl -ErrorAction SilentlyContinue` returns nothing
      (no session logger any more).

## H. On the first feature built after cloning (plan and subagents)
- [ ] plan.md has a `Size:` in its header, a "Human applies" section (or "None"), and steps that run their tests red
      first; the plan turn ended with a prompt to paste into a **new chat** for Build.
- [ ] `verifier` checked screens with page snapshots and took a screenshot of each changed screen (and of each state
      whose layout the spec describes); any extra screenshot names the check it was for;
      it was the only agent that ran `app.ps1 start`, and it ran `app.ps1 stop`; it created the records it checked
      through the API, and the developer's existing data is still there.
- [ ] `reviewer` started only after `VERIFY: PASSED`; its reply has `Reviewed at`, `Files reviewed` (all changed
      files) and `Unplanned files`, and ends with a `VERDICT:` line.
- [ ] After any fix: `verify` ran again, and the reviewer re-ran with its `Reviewed at` time and named the files it
      re-reviewed.
- [ ] `code-simplifier` ran before the full `verify` and ran only targeted checks for what it changed; `verify` ran
      once after it.
- [ ] Note the time each subagent took (FEAT-12 baseline: 153 s, 267 s, 348 s, one after another).

## Record the result
Note the date, the commit (`git log --oneline -1`), and any check that failed with what you saw. A failed check is
part of the result — don't skip it.
