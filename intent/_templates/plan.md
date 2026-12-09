# Plan: <title> (from spec.md <date>)
ID: <ID> · Size: <S|M|L> · Status: draft · Approved by: <name, date>
Build model: <Claude Sonnet|Claude Opus|Claude Fable> · Effort: <medium|high|xhigh> — <one-line reason>

## Files that change
(path — new/modified — why. Name the existing file used as the pattern to copy.)

## Human applies
(Edits to protected files the engineer makes by hand before Build: `.csproj`, `Directory.Packages.props`,
`client/package.json`, `global.json`, `.github/hooks/`. The agent cannot edit them; the `protect-paths` hook blocks it.
"None" when there are none.)

## Order of work
(Numbered small steps, each ≤ ~150 changed lines. Each step writes its tests first and runs them to see them fail,
then writes the code, then ends with the exact targeted check — one test class
(`dotnet test --project tests/<Project> --filter-class "*<Class>"`), `npm --prefix client run typecheck`, or one client
test file (`npm --prefix client test -- <file>`). The full verify runs once, after the last step.)

## Tests that prove it
(Test names per project, mapped to FR-n from spec.md.)

## Risks
(What could this break? Which step is riskiest and why? Data/migration, authorization, money/rounding, dates.)

## Alternatives considered
(Options not chosen and why.)

## Open questions
(Anything the engineer must decide before Build. Ask each in chat before you stop and record the reply under it as
`Answer (<name>, <yyyy-mm-dd>): <their exact words>`. Code waits until every one is answered (question-gate). "None"
when there are none.)

## Proof of done
(`powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` passes once, after the last step. The verifier
checks each changed screen as the named personas with page snapshots against the API response, plus a screenshot of
each changed screen and of each state whose layout the spec describes; list the specific observable outcomes.)
