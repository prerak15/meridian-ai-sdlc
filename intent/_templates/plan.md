# Plan: <title> (from spec.md <date>)
ID: <ID> · Status: draft · Approved by: <name, date>

## Files that change
(path — new/modified — why. Name the existing file used as the pattern to copy.)

## Order of work
(Numbered small steps, each ≤ ~150 changed lines, each ending with the exact targeted check — one test project/class,
client typecheck or one test file. The full verify runs once, after the last step.)

## Tests that prove it
(Test names per project, mapped to FR-n from spec.md. Write them before the code in each step.)

## Risks
(What could this break? Which step is riskiest and why? Data/migration, authorization, money/rounding, dates.)

## Alternatives considered
(Options not chosen and why.)

## Proof of done
(`powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` (macOS/Linux: `./scripts/verify.sh`) passes; UI checked as personas …; specific observable outcomes.)
