# Conventions

## Guards (added after a mistake repeated)
- Report a test, build or fix as passing only after running it in the same task; quote the command and its result, and write "Not verified:" otherwise.
- Do not claim external integration success without a real external test; write "implemented, not tested with real credentials" instead.
- Do not report source inspection as runtime verification: reading code proves what it says, not what it does.
- Do not claim files were deployed, migrated or uploaded when only local files changed; name the command that ran and its reported result.
- Do not fabricate or extrapolate test results; a result belongs to the run that produced it.
- Distinguish historical test results from current task results, and say when code changed after the last run.
- Preserve working architecture — idempotency states, coupon reservation release, token encryption — unless a defect is reproduced.
- Make minimal, evidence-driven changes: reproduce the defect first, then change the smallest thing that fixes it.
- Fix overflow, clipped text, overlap and low contrast that the browser check reports before calling UI work done.
