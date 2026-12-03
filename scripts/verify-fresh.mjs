// Used by `verify -IfStale` / `verify.sh --if-stale`: exits 0 (and prints the reused result) when the last verify
// run PASSED on the current commit and no code file changed after it started; exits 1 otherwise.
// Same rule as the stop-gate and verdict-gate hooks, so a reused result satisfies them too.
import { verifyState } from '../.github/hooks/scripts/lib.mjs'

const v = verifyState()
if (!v.fresh) process.exit(1)
console.log(`VERIFY: PASSED (reused the run started ${v.last.startedAt}; no code changed since. Log: ${v.last.log})`)
process.exit(0)
