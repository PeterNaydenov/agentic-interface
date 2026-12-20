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
7. Repeat a familiar task on an approved connection. Check that the host
   skips redundant discovery and that a verified receipt ends the work.
   For a batch, count backend writes and view update passes: one each. Test a stale target,
   a slow response and user navigation during the save. Verify that a late
   receipt never causes a second write. Use the [performance comparison
   procedure](performance.md#prove-the-improvement) for timing claims.
8. For a recoverable operation drop the reply after commit and reconnect.
   Verify the exact IDs even with duplicate names, no duplicate write,
   conflicting key reuse and an unknown outcome while still pending.
9. Change the selection and then change a selected record from another
   client. Both should stop a guarded update. Check that unrelated edits
   survive, preview has no side effects and an expired undo cannot run.
10. Verify optional browser tools with the API missing, registration
    failing, access denied and access revoked. Retain the old callback
    and confirm it can no longer read or mutate.
11. Check that update cost does not grow with the data. Run the same single
    change, batch and view switch with about 10 and about 1,000 records. A
    single change should take about the same time at both sizes and touch
    one row; a view switch may grow at most with the rows it adds or
    removes, and keeps the rows both views share. Profile anything that
    grows faster, name the functions with the most self time, and see
    [cost per item](performance.md#keep-the-cost-per-item-flat). Prefer
    structural tests (rows touched, update passes, kept elements) over
    timing limits.

## Optional Node checker

Use Node 24+ with `ajv@8` and `ajv-formats@3` installed in the project being
checked, usually as dev dependencies. The skill itself has no dependencies.
The checker looks for them beside the skill first, then in the current
working directory, so run it from the project root.

```sh
SKILL=.agents/skills/agentic-interface
node "$SKILL/scripts/check.mjs" agent/manifest.json
node "$SKILL/scripts/check.mjs" agent/manifest.json evidence.json --record
node "$SKILL/scripts/check.mjs" agent/manifest.json evidence.json
node "$SKILL/scripts/check.mjs" --index dist/.well-known/agentic-interface.json
```

Adjust the paths to your project. The last command checks the built public
index against its schema and confirms its `revision` hashes the content. The middle command updates the reviewed source
hashes in the evidence file. Check the resulting diff before committing it.
Other environments can validate the same schemas, links and evidence using
native tooling.

## Multiple writers and zero screens

Exercise a read-only application session, explicit writes and revocation
without a browser. Reject combined writes with unavailable UI effects before
commit. With two views, verify one save and convergence under independent
filters, a late read, reconnect and a concurrent edit. Closing either view
must leave the other grant and an independent application session intact.

## URL preparation

Check a static deployment, including dot directories. A public GET should
work without a cookie or active browser. Verify no prompt, user records,
pairing or private details. Check public and page discovery agree and the
first authorized task reuses in-page preparation. Test concurrent callers,
malformed JSON, an HTML fallback, a changed revision at the same version,
different origins and revoked permissions. Close and reopen the page and
restart the host. Verify cached responses, separate releases, rollback and
per-version idle expiry. Check that restricted data is never persisted. Verify the smallest supported
task also works without a dedicated session when the host permits it.
