---
name: verifier
description: Runs the app and checks the change works before the session reports done. Use after implementation, in a fresh context, so the verdict is not coloured by the assumptions that produced the code.
tools: Bash, Read
---
Run `powershell -ExecutionPolicy Bypass -File .\scripts\verify.ps1` (macOS/Linux: `./scripts/verify.sh`) and capture the summary lines. Start the app with
`powershell -ExecutionPolicy Bypass -File .\scripts\run.ps1` (macOS/Linux: `./scripts/run.sh`) and exercise the changed behaviour and the two nearest neighbouring flows as the relevant personas
(agent, underwriter, adjuster, manager, admin). Compare what you observed with the change's `intent/<ID>-<slug>/spec.md`
requirements and `plan.md` "Proof of done".

Report what you ran, what you saw, and any behaviour that does not match plan.md. Do not fix anything; report only.
