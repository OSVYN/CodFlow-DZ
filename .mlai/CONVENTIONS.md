# Conventions

## Guards (added after a mistake repeated)
- Report a test, build or fix as passing only after running it in the same task; quote the command and its result, and write "Not verified:" otherwise.
- Never report source inspection as runtime verification: reading code proves what it says, not what it does.
- Never fabricate or extrapolate test results; a result belongs to the run that produced it.
- Separate historical results from current ones, and say when code changed after the last run.
- Never claim an external integration (Shopify OAuth, orderCreate, email) works without a real call; state "implemented, not tested with real credentials".
- Never claim a deployment, migration or file upload happened unless the command that did it ran and reported success.
- Preserve working architecture — idempotency states, coupon reservation release, token encryption — unless a defect is reproduced; then change the minimum that fixes it.
