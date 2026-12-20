# Local tab connection (`local-bridge`)

Read this when a local agent should operate one approved tab of an app served
from `localhost` or `127.0.0.1`. The operating skill's
[`scripts/call.mjs`](../../use-agentic-interface/scripts/call.mjs) is the
client. This page is the contract it expects from the app's server. How the
server talks to the tab (a WebSocket, an existing stream) is the app's choice.

## Sockets

The helper talks to Unix domain sockets on the same machine, never to an HTTP
route of the web server.

- **Directory.** `join(os.tmpdir(), 'agentic-' + uid)`. The server creates it
  with mode `0700`. The helper refuses a directory that is not owned by the
  user or is readable by others (`unsafe_socket_directory`). Keep each socket
  path under 104 bytes.
- **Names.** `invite-<port>.sock` receives connection requests.
  `<hostname>-<port>.sock` serves the approved tab, where `hostname` is
  `localhost` or `127.0.0.1` exactly as the tab's origin spells it. The agent
  must use the same spelling as the tab.
- **Same temporary directory.** The server and the agent must resolve the same
  `os.tmpdir()`. An agent in a sandbox with a different `TMPDIR` gets
  `not_connected` even though the tab is linked. Say so in the app's docs.
- **Lifecycle.** Create the tab socket only while a tab is approved and
  connected, and remove it when the link ends. `connect` relies on this: it
  falls back to the invite socket only when the tab socket is missing. On
  start, remove a leftover socket file only after a probe connection is
  refused and the file belongs to the same user.

## Requests

Each call is one HTTP `POST /` over the socket. The body is JSON:
`{ tab, method, args, timed, origin }`. Limit its size (64 KiB is ample). Reply
with one JSON value. When `timed` is true, wrap it as `{ value, timing }`, with
durations in milliseconds under names of your choice (for example `bridgeMs`,
`browserMs`). The helper adds `startedAt` and `roundTripMs`.

The helper gives up after 15 seconds. Answer every request well before that.
A short save may wait briefly for its final state, so a familiar request
completes in one host call. Return a guided run or a slow operation as
`pending` or `waiting_for_user` at once. The agent follows up with `status`.
If the tab does not answer in time, reply
`{ status: "unknown", code: "connection_lost" }`. Never claim a failure for a
command that may have been dispatched.

### Asking for a connection (invite socket)

`connect` arrives on the invite socket with `tab: null` and no `args`.

1. Accept only `method: "connect"` with an `origin` of this server's own port
   on `127.0.0.1` or `localhost`. Otherwise reply `{ code: "invalid" }`.
2. If a tab is already linked or another request is pending, reply
   `{ status: "failed", code: "busy" }`.
3. Broadcast an opaque invitation ID on the app's existing update stream (for
   example a named server-sent event). Send no task data and no commands.
4. Let eligible tabs (visible, top level, not linked) acknowledge with a
   same-origin `POST`. Reply `{ status: "waiting_for_user" }` at the first
   acknowledgement, or `{ status: "failed", code: "no_visible_tab" }` after
   about 1.5 seconds without one.
5. The tab shows the approval dialog. On approval it opens its channel to the
   server, and the server creates the tab socket. Tell the other tabs to close
   their dialogs.

### Operating the tab (tab socket)

- `overview` with `tab: null` returns the overview plus `tab`, the link ID. If
  the server can hold several linked tabs, reply `instance_required` instead
  and let the agent ask the user which tab to use.
- Every other call must carry the linked `tab`. Otherwise reply
  `{ status: "failed", code: "wrong_tab" }`.
- Forward `overview`, `describe`, `read`, `render`, `run`, `point` and `status`
  to the tab's session object. Reply `unsupported_method` for anything else.
- `close` ends the link: reply `{ status: "closed" }`, disconnect the tab and
  remove the tab socket.
- If the tab's channel is down, reply `{ status: "failed", code: "closed" }`.

### Tab identity and reloads

Derive the link ID from a secret the tab keeps, for example the SHA-256 of the
origin and a random value in `sessionStorage`. Never put the secret in a URL
or a reply. A reload of the same tab may present the secret again and resume
without a new prompt. A new tab, a navigation or a copied `sessionStorage`
must not: accept a resume only when the navigation type is `reload` in a top
level window. While the tab reloads, the tab socket disappears for a moment.
The helper retries a missing socket for about 1.5 seconds when a `tab` is
given, so a reload usually needs no action from the agent.

When the tab connects or resumes, have it send the knowledge `revision` it
loaded. Compare it with the revision the server publishes now: in
development, the hash of the projection built from the source manifest; in
a production preview, the `revision` of the built public index file. On a
mismatch, refuse the channel and let the tab reload once and resume (see
Session continuity in [runtime](runtime.md)).

## Security checklist

- Bind the web server and the tab channel to loopback. Check the `Origin`
  header and the remote address on the channel upgrade.
- The invitation stream carries only an opaque ID. Approval happens only in
  the tab, by the user.
- Limit message sizes, time out idle handshakes and drop a tab that stops
  answering heartbeats.
- Any program running as the same OS user can use an approved tab. Explain
  this in the approval dialog.
