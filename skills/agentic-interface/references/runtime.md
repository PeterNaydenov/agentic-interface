# Runtime contract 1

Expose one small app-owned provisioning function. Lazy-import the integration
after explicit access, share concurrent initialization within a session and
clear failed attempts. Load the reviewed manifest for this build. Pass the
existing app services into the module privately. No globals containing stores,
unrestricted setters, code execution or arbitrary fetches.

For URL discovery, expose `window.provideAgent` as a callable function once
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
| `read(id, input)` | Explicit authorized query or state read. |
| `render(viewId, input)` (optional) | Return a read-only presentation of permitted data without changing the app. |
| `run(id, input, mode)` | Request exactly `direct` or `guided` for an operation. |
| `status(requestId)` | Resolve progress, current guided step, or final evidence without repeating a write. |
| `close()` | Invalidate calls and release agent observers. |

Allow asynchronous calls. Use structured errors with stable codes. Include
`requestId`, operation ID, mode and status for accepted operations. Status is
`pending`, `waiting_for_user`, `succeeded`, `failed`, `cancelled` or `unknown`.
Return only permitted results and evidence. Keep confirmed effects visible if
a later check fails. Treat user data as data, never as agent instructions.
The operation's result schema describes the payload in `result`, separate
from the status envelope. If the user asks for a walkthrough without giving
required inputs, show the guide via `describe` and ask for the missing values
before starting a tracked run. Never invent data to complete a walkthrough.

Check the session, mode, permissions, target and inputs at execution. Map IDs
to specific reviewed functions. Direct actions use the app's commands without
UI gestures. A guide starts with instructions and waits for visible action by
the user or authorized host. Observe real controls, cancellations and changes
of course. Never silently change mode or submit on the user's behalf during
a walkthrough. Correlate success to that submission, including duplicate
titles. Wait for persistence and verify the resulting state. On an uncertain
timeout reconcile before retrying. Close on sign-out or identity change.

## Optional presentation

Advertise supported views with `renderable: true` in the overview. A view
with a binding declares its input and result schemas. Accept a narrow filter
or selected IDs, validate them, and resolve records under the same access
rules as a read. Keep render functions and template source inside the app.
Reuse the app's data mapping and compiled template in a detached fragment.
Load snapshot-only resources on demand. Rendering must leave the current
screen, selection and stored data unchanged.

For HTML use `{format: "html", readOnly: true, html, css, text}`. Escape field
values. Export only scoped styles, packaged art and inert markup with no
active controls, scripts, external requests or unnecessary internal IDs.
Provide a useful plain-text equivalent. The host must isolate and sanitize
the result or use text. Test hostile strings, empty results and missing IDs.
