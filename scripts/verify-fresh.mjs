// Used by verify.ps1, in two ways:
//   --fingerprint  prints the fingerprint of the content verify checks (lib.mjs fingerprint()); verify.ps1 records it
//                  in last.json once the run's formatting is done.
//   (no argument)  `verify.ps1 -IfStale`: exits 0 and prints the reused result when the last run PASSED on exactly
//                  the content there is now, 1 otherwise. Same rule as the stop-gate and verdict-gate hooks, so a
//                  reused result satisfies them too.
import { fingerprint, verifyState } from '../.github/hooks/scripts/lib.mjs'

if (process.argv.includes('--fingerprint')) {
  const fp = fingerprint()
  if (!fp) process.exit(1)
  console.log(fp)
  process.exit(0)
}
const v = verifyState()
if (!v.fresh) process.exit(1)
console.log(`VERIFY: PASSED (reused the run started ${v.last.startedAt}; the files it checked are unchanged. Log: ${v.last.log})`)
process.exit(0)
