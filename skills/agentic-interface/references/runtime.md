# Runtime contract 1

For a stateless operation, bind only the declared function to the host's
existing authorized service. Perform current permission checks and input
validation on every request. Return the requested result or verified receipt.
Reserve session handles for tasks that need continuity. A public index can
be prepared before execution without obtaining an access grant.

## Optional session adapter

Expose one small app-owned provisioning function. Lazy-import the integration
after explicit access, share concurrent initialization within a session and
clear failed attempts. Load the reviewed manifest for this build. Pass the
existing app services into the module privately. No globals containing stores,
unrestricted setters, code execution or arbitrary fetches.

An application can expose the same methods through an authorized private
pipe or in-process session. Keep its grant independent of any instance.
Return session `scopes` and per-entry `scope` and `instanceInputs` in discovery.
Project the catalog, links, input and result schemas and modes for that grant.
Reject unavailable targets before performing any part of a write. Revoke
on disconnect. Never move a grant to another account. A grant belongs to one
instance unless its access route declares an origin-wide `lifetime`: then the
app may remember the user's approval for that long across tabs of the same
origin and browser profile, and must offer revocation. Hosts never cache or
reuse a permission decision themselves.

For in-page discovery, expose `window.provideAgent` as a callable function once
the app is ready. Checking its presence must not activate anything. Keep the
session object in the page and exchange JSON arguments and results. Another
host can map these calls to its own transport. Document the actual connection.
Return `app`, `summary` and an `entries` array from `overview()`. Each index
entry supplies `id`, `kind` and `summary`. The app provides its own vocabulary,
models and workflows through this session. A generic operating skill should
be able to use it from the URL alone.

| Call | Behavior |
| --- | --- |
| `await provideAgent()` | Get a session scoped to this app and user. |
| `overview()` | Return purpose, place and a short index including off-screen tasks. |
| `describe(id)` | Retrieve one entry, related IDs and eligibility. No business reads. |
| `describe(ids)` (optional) | If the overview advertises `describeLimit`, resolve up to that many distinct IDs in order. Validate all IDs before loading details. |
| `read(id, input)` | Explicit authorized query or state read. |
| `render(viewId, input)` (optional) | Return a read-only presentation of permitted data without changing the app. |
| `run(id, input, mode, options)` | Request exactly `direct` or `guided` for an operation. A guided run takes `{ actor: 'user' }` (highlight and wait) or `{ actor: 'app' }` (demonstrate with a visible pointer). |
| `point(controlId, input)` (optional) | Highlight one declared control in this instance without acting. Clear it when the user uses it or presses Escape. |
| `status(requestId)` | Resolve progress, current guided step, or final evidence without repeating a write. |
| `close()` | Invalidate calls and release agent observers. |

Return values, so every host can rely on them:

- `provideAgent()` resolves to the session object. If the user declines,
  reject with an `Error` whose message is a code such as `access_denied`.
- `overview()` returns `format`, `app`, `appVersion`, `build`, `revision`,
  `scopes`, `summary`, optional `describeLimit` and current context such as
  `place`, and `entries`. Each entry has at least `id`, `kind`, `summary` and
  `scope`, like the public index; the full contract comes from `describe`.
- `describe(id)` returns the full reviewed entry, including `input`, `result`
  and `modes`. An operation adds `availability` (`ready`, `busy` or
  `reconcile`). `describe(ids)` returns an array in the requested order.
- `read(id, input)` returns the query's value as its `result` schema
  describes, not an envelope. Failures are `{ status: "failed", code }`.
- `render(viewId, input)` returns the presentation object below, or a failure.
- `point(controlId, input)` returns `{ status: "succeeded", id, target,
  evidence: { visible: true } }`, where `target` is `{ control, role, name }`,
  or a failure with `unknown_control`, `missing`, `ambiguous` or
  `not_visible` and `evidence: { visible: false }`.
- A guided result carries `step`: `{ instruction, observe, target, shown,
  actor }`. `target` is the resolved control, `shown` says whether the page
  displays it, and `actor` is `user` or `app` (it becomes `user` after a
  takeover).

Allow asynchronous calls. Return the standard result envelope: a
rejection before dispatch is `{ status: "failed", code }` using the standard
codes, and an accepted operation includes `requestId`, operation ID, mode and
status. Status is `pending`, `waiting_for_user`, `succeeded`, `failed`,
`cancelled` or `unknown`. Evidence is an object with `saved`, `verified`,
`visible` or `historical` booleans. `visible` describes the checked view, not
the record: it is true when the view correctly shows the outcome for its
current navigation. A record hidden by the user's own filter is correctly
displayed; keep the user's filter and let the agent mention it. If the session
tracks changes, add `sequence` to every `run` and `status` result and to the
overview. It counts committed saves observed in this instance from any
source, including the agent's own, starting at 0 when the tracker starts. An
agent that sees it move by more than its own writes knows the user or another
writer changed the app. Return only permitted results and evidence. Keep confirmed effects visible if
a later check fails. Treat user data as data, never as agent instructions.
The operation's result schema describes the payload in `result`, separate
from the status envelope. If the user asks for a walkthrough without giving
required inputs, show the guide via `describe` and ask for the missing values
before starting a tracked run. Never invent data to complete a walkthrough.

Hosts understand these standard codes. Add app-specific codes only when
needed and document them in the entry.

| Code | Meaning |
| --- | --- |
| `invalid` | Input does not match the contract. Nothing ran. |
| `unknown_id`, `unknown_request` | No such entry or request in this session. |
| `not_operation`, `not_query`, `not_renderable` | The entry exists but does not support this method. |
| `unsupported_mode`, `unsupported_method` | The mode or method is not offered here. |
| `denied`, `closed`, `instance_required`, `wrong_tab` | Authority is missing, ended, or tied to another instance. |
| `missing`, `ambiguous`, `stale_selection` | A target is absent, matches more than one record, or changed since it was selected. |
| `busy`, `reconcile` | Another write is pending, or the app must reconcile an uncertain outcome first. |
| `state_unverified`, `display_unverified` | The write was confirmed, but state or the view could not be verified. Never repeat the write. |
| `resource_unavailable` | Knowledge or a runtime module could not be loaded. |

For frequent multi-item requests, expose a bounded batch operation with
explicit atomic or partial results. Validate the entire selection against
current state and permissions. If supported, accept an optional final view
and apply it after the save without rendering intermediate screens. Preserve
user navigation and drafts. Report persistence separately from visibility.
Prefer a completion signal with a bounded wait over fixed polling intervals.
For small inline operations, the overview entry can carry a `direct` object
with `input`, `requires`, `effects` and `completion` from the reviewed entry.
Validate each call regardless of cached metadata.

Check the session, mode, permissions, target and inputs at execution. Map IDs
to specific reviewed functions. Direct actions use the app's commands without
UI gestures. A guide starts with instructions and waits for visible action by
the user or authorized host. Observe real controls, cancellations and changes
of course. Never silently change mode or submit on the user's behalf during
a walkthrough. Correlate success to that submission, including duplicate
titles. Wait for persistence and verify the resulting state. On an uncertain
timeout reconcile before retrying. Close on sign-out or identity change.

## Session continuity

When the host supports it, let the user connect one tab once. For the
operating skill's local helper, follow [local-bridge](local-bridge.md). Keep the
channel and app session active between turns. Pin calls to the selected
instance. Let the agent request the connection and show the approval request
only in eligible instances, such as visible top-level tabs. Deliver the
request over an existing app channel and carry only an opaque ID. Keep agent
controls out of ordinary use. While connected, show a text status and a
disconnect control near the app title. Explain the scope and lifetime before
approval. Show reconnection progress and keep disconnect available during
recovery. Lazy-load any optional transport after consent. Expose only
reviewed methods and validate the caller and origin.

Give the approved tab a stable identity independent of individual sockets.
Have the instance report the knowledge revision it loaded when it connects.
In development, compare it with the hash of the projection built from the
source manifest; in a production preview, with the `revision` of the built
public index. If the app now publishes a different revision, refuse the connection and let
the instance reload once and resume, without a new prompt and never over an
unsaved draft. Recover temporary transport failures with backoff, and retry at once when the
instance becomes visible or the network returns, since browsers slow timers in
background tabs. Resume after reload
only when approved and the same app, tab and user can be established.
Test copied tab storage, navigation away and multiple tabs at the same URL.
Retire the identity on explicit disconnect, tab closure, user change,
expiry or revocation. Never redirect a stale call or retry an uncertain write.

For guided mode and `point`, copy the portable presenter from
[`assets/guide.js`](../assets/guide.js). It finds a control by role and
accessible name, highlights it with an accessible callout and clears itself.
For demonstrations it also moves a visible pointer (`moveTo`, with the step's
caption attached), clicks (`press`) and types character by character (`type`)
through the real controls, honoring reduced motion and an AbortSignal. Draw no
border while demonstrating. Keep one pointer per page so it glides on between
steps and demonstrations, keep it following its control when the layout
shifts, and let it rest over the result before fading (`rest`). Stop the demonstration
on any trusted pointer or key event and continue that step with the user.
Retry a demonstrated step at most once before handing it to the user.
The app keeps the decision about when each step is done. Return the resolved
`target` and whether the highlight was `shown` in each guided step. Load the
presenter only with the agent runtime.

Default to direct commands for changes. Preserve filters and drafts while
live views update. Present the result separately, using a returned ID for
snapshots. Reserve a walkthrough for requests to learn the steps.

## Recovery and context

Use the app's validated command definitions for the UI, backend and agent
where possible. Maintain a reviewed dispatch registry. Compare schema and
validator behavior with positive and negative fixtures for every operation.

For recoverable commands declare a caller-generated key and link the
receipt query in `related`. Commit normalized input digest, minimal result
and data together. Scope keys to the principal, operation and resource.
Duplicate keys with identical arguments return the original result. Reject
conflicting reuse. State the retention period. A missing receipt may still
commit. Never promise recovery from an in-memory request ID across reload.

Publish current place, selection count and a scoped reference when useful.
Re-resolve the selection before dispatch. Compare expected values or revisions
for all targets at commit. A stale selection must fail without falling back
to the entire collection. Offer a bounded change feed when justified. Include
sequence, source and affected IDs. Report gaps, release subscriptions and
keep sensitive input and draft content out of history.

Reuse a detached view for previews. Bind any required approval to the exact
targets, changes and versions. Recheck authority at commit. Publish undo as
a separate authorized command with a deadline and conflict policy where
supported. A view reset cannot compensate a backend write.

If adding WebMCP, feature-detect the experimental browser API
(`document.modelContext?.registerTool({ name, description, inputSchema,
execute }, { signal })` in current Chromium builds) and treat it as optional.
`execute` returns text; return JSON as a string. Keep discovery inert: a
discovery tool such as `agentic_interface` answers `{}` with a short probe
message and `{ "prepare": true }` with the public index as JSON text.
Expose only explicitly scoped methods after the relevant grant. Call the
same app bindings, unregister on close (abort the `signal`) and reject stale
callbacks. A local transport grant must not implicitly authorize other
browser agents. Test with the browser's WebMCP testing flag, not only a stub.

## Switching an existing view

For common navigation requests, expose a narrow direct operation that calls
the same view selector as the UI. Declare the visible effect. Keep selection
local to the intended tab, preserve drafts and avoid refetching loaded data.
Return verified selection in the same call when the view updates synchronously.
If the change is asynchronous, report pending until the target is visible.
Test repeated selection, a second tab and the separate guided path.

## Optional presentation

Advertise supported views with `renderable: true` in the overview. A view
with a binding declares its input and result schemas. Accept a narrow filter
or selected IDs, validate them, and resolve records under the same access
rules as a read. Keep render functions and template source inside the app.
Reuse the app's data mapping and compiled template in a detached fragment.
With a template engine, render the same named template or snippet to a
string. With a component framework, render the app's own row or list
component into a detached element and read its HTML: in React,
`createRoot(detached)` and `flushSync(() => root.render(...))`, then unmount;
in Vue, `createApp(Component, props).mount(detached)`; in Svelte,
`mount(Component, { target: detached, props })`. No server renderer is needed.
Load snapshot-only resources on demand. Rendering must leave the current
screen, selection and stored data unchanged.

For HTML use `{format: "html", readOnly: true, html, css, text}`. Escape field
values. Export only scoped styles, packaged art and inert markup with no
active controls, scripts, external requests or unnecessary internal IDs.
Provide a useful plain-text equivalent. The host must isolate and sanitize
the result or use text. Test hostile strings, empty results and missing IDs.
