# Reducing the wait for an agent action

Start with a recognizable request and its success condition. For “finish
these three items and show the finished list”, success means that all three
changes persisted and the intended tab shows the right list. Time a normal
follow-up on a connected tab separately from first use and approval.

## Find the delay

| What the user experiences | What to measure | First change to try |
| --- | --- | --- |
| Nothing happens for seconds, then the app responds immediately | Time from request to first command, number of model turns and discovery calls | Reuse the approved session and publish small direct contracts in the catalog. |
| The list changes one item at a time | Commands, backend writes, state notifications and renders per request | Offer one validated batch with an optional final destination. |
| A save finishes but the reply comes later | Gap between verified completion and receipt delivery | Wake the waiting caller on completion. Retain a deadline and request ID. |
| A small change rebuilds the whole screen | Changed nodes, layout work, focus, scroll and draft state | Update the affected fragment and totals. Render the final list once if the filter changes. |
| A short answer downloads the whole app | Bytes and requests before activation and per answer | Expose a narrow query or a named view. Load its dependencies on demand. |

Use elapsed times from the same clock. A host can time dispatch through
receipt. The app can time its own validation, API, state and view work.
Server work usually falls inside API time. Adding those durations counts
some work twice. If only tool timestamps are available, report the gap
between the first check and the first action. Leave time before that check
unmeasured. A DOM update alone does not establish when the user saw it.

## Turn repeated work into one command

1. Define a bounded selection, desired end state and optional destination.
   Prefer stable IDs. Support names only if the app can reject ambiguous
   matches and recheck identity at commit. A title lookup can then happen
   inside the operation without sending the entire collection to the agent.
2. Check permission and validity for each target. For an atomic operation,
   validate the full set before committing once. If partial success is
   unavoidable, publish that behavior and return a result for each target.
   Do not combine work across a required confirmation.
3. Apply the saved changes to the existing store together. Notify the view
   once. Preserve the current filter unless the user requested another one.
   If the user navigates during the save, respect the newer choice.
4. Verify saved identities and values. Report the visible destination
   separately. If the screen update fails after a save, the agent can
   repair the view without repeating the write.

Putting several calls in one host invocation saves agent turns. A backend
batch also saves network trips and commits. Running three writes concurrently
can still cause three commits, race on shared state or hit a busy lock.
Use concurrency for independent reads where supported.

## Keep the cost per item flat

An agent command is only as fast as the screen update it triggers, and an
agent uses the same update paths as a person. Problems here hide with a few
records and appear at a thousand. Check every path a command or batch runs:

- **Work done once per row.** Create formatters, collators, regular
  expressions and similar helpers once, outside per-row code. In one
  measured app, `toLocaleDateString` per row (which builds a new
  `Intl.DateTimeFormat` each call) took 30–40% of a full redraw.
- **One record, one row.** A change to one record should touch that record's
  row and the totals, not re-render or re-compare the whole list.
- **Reuse rows by key.** When a filter, sort or batch result shows many of
  the rows already on screen, keep those elements, remove the ones that no
  longer match and render only the missing rows, together, in one pass.
  Rebuilding the list as one string is simpler but redoes work for every
  row that stays.
- **One batch, one update.** Apply all of a batch's changes to the store and
  notify the view once. Render new rows of a batch in one call, not one call
  per row.
- **Fewer nodes.** Template formatting such as line breaks and indentation
  between tags can become text nodes. Remove them in the build when the
  layout does not depend on them.

Profile before optimizing: run the slow interaction with about 1,000 records
and read the functions with the most self time. Application code, the UI
library and the browser's own parsing and layout each need different fixes.

## Use the project's existing tools

Check installed versions and library skills before choosing an implementation.
These are optional examples. The contract works across frameworks.

- **ask-for-promise** can bridge a pending receipt and a completion callback.
  Register the waiter against the request, handle a result that arrived
  before registration, and call `done` on settlement. A timeout can return
  the pending ID for a later status check. Release waiters on disconnect.
  Never treat a deadline as evidence that the write failed.
- **batch-runner** can prepare a set of changes by collecting the results of
  a per-item job. Keep that job free of writes when atomicity is required.
  Submit the validated collection to the app's transaction once.
- **Data Pool** can hold the current collection and reusable compiled
  template functions. Update the collection once per commit. Keep functions
  private and invalidate cached templates when the build changes.
- **Morph** can render a named placeholder for one row or a chat fragment.
  See [the row example](architecture.md#update-only-the-affected-view).
  Prefer the framework's own incremental update when it is cheaper.

## Prove the improvement

Run both paths against disposable data with the same build, permissions,
connection, starting state and final view. Warm both, alternate their order,
reset outside the timed interval and verify the same outcomes. Include
failures in the report. Record sample count, median and 95th percentile.

For example, one local comparison of three saves plus a filter change
against a single batch measured **4.40 ms versus 1.63 ms** at the median
over 30 runs per path. Both used completion notifications. That is about
**2.7×** for dispatch through receipt. It says nothing about time spent
waiting for the agent to issue the command. Remeasure on the target app.

Prefer stable regression tests for redundant calls, writes and renders.
Choose time limits only when the project has a representative environment
and a defined response target. Structural checks hold at any data size:
count the rows a single change touches and the update passes a batch causes,
and check that rows shared by two views survive a switch between them.

Keep a repeatable benchmark that builds the app and measures the same
scenarios on the same machine, and save each run. Rerun it after updating a
UI library, the integration skill or the app, and compare against the saved
run instead of reading two reports side by side.

For a complete host trial, use the same agent, prompt, starting data and
permissions. Timestamp request receipt, first tool dispatch, first observed
change, verified completion and final reply. Count calls, response bytes
and backend commits. Record cold approval and warm follow-ups separately.
Mark unavailable intervals explicitly. Keep browser automation timings
separate from model latency and distinguish DOM notifications from paint.

## Compare implementations fairly

Use the fastest comparable route as the performance target. Compare the
same task, permissions, persistence and verification on the same machine.
Keep comparison SDKs outside the app. Separate dispatcher, transport and
component experiments. Measure the first DOM change separately from the
action reply and from paint. For shared state also time convergence in a
second view. Record how much work each adapter performs and report slower
tails even when the median improves.

## Prepare only on demand

An explicit URL can be enough to prepare a small public task index.
Keep it out of ordinary visits. If the host already has live contracts,
use them immediately. Coalesce concurrent preparation, avoid downloading
the same manifest again on activation and skip network revalidation for
known follow-ups on the same live build. Compare cold discovery, first
authorized action and subsequent actions separately. Include extra initial
bundle bytes and requests when reporting improvements.
