# Verification

Use the target's tests and a disposable backend. Avoid live user writes.
Check the following before handing off.

1. Inspect production assets and cold-cache network requests through normal
   use and idle. Exclude agent-only modules, descriptions, observers, preloads,
   prefetch and service-worker precache. Measure the provisioner's cost.
2. Activate twice concurrently, test a failed load and retry. Close and reopen.
   Verify identity changes invalidate old access and no listeners accumulate.
3. Discover a model with zero records. Inspect a query without fetching it.
   Verify direct actions when the form is absent and read back after reload.
4. Follow a guide on the real controls and let the user take over. Exercise
   cancellation, validation, duplicate labels, stale targets and partial
   success. Simulate rejection and uncertain completion. Check for extra writes.
5. Give a clean client only the host instructions. Verify it can discover and
   complete a task. Test a changed source, broken link and stale build.
6. Review public assets for private fields. Check every declared binding,
   eligibility and completion check against app code. Static validation alone
   cannot establish behavior.

## Optional Node checker

Use Node 24+ with `ajv@8` and `ajv-formats@3` resolvable from the checker.
Running `npm ci` at the source repository root provides both. You can run
that copy against absolute paths in another project without adding packages
to the app. A copied skill also works inside a project with these dev tools.

```sh
node scripts/check.mjs /path/to/manifest.json
node scripts/check.mjs /path/to/manifest.json /path/to/evidence.json --record
node scripts/check.mjs /path/to/manifest.json /path/to/evidence.json
```

Run from the skill folder. The middle command updates the reviewed source
hashes in the evidence file. Check the resulting diff before committing it.
Other environments can validate the same schemas, links and evidence using
native tooling.
