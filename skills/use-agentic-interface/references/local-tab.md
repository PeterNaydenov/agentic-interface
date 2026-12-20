# Local tab connection

Read this when the user wants a local agent to operate a tab of an app served
from `localhost` or `127.0.0.1`, or when a task needs this adapter. The helper
talks to a private socket on the same machine. It cannot grant access.

## Connect

From the skill directory run:

```sh
node scripts/call.mjs "$URL" '["connect"]'
```

If a tab at that exact origin is already connected, this returns its overview,
including `tab`. Otherwise the app asks every visible tab to show an approval
request and the helper returns `waiting_for_user`. Tell the user to approve in
the tab they want to use. Leave the decision to them. After approval, call
`["overview"]` once to verify the session. Never send another request
automatically after a dismissal. `no_visible_tab` means no eligible tab was
open. Ask the user to bring the intended tab forward. `busy` means an earlier
request is still being delivered. Wait briefly, then check with `["overview"]`.
`not_connected` means no socket answered at the expected path, which the
error reports as `socketDirectory`. If the app is running and the user
approved, this host probably uses a different temporary directory (`TMPDIR`)
than the app's server, for example inside a sandbox. Say so and ask the user
to run the helper with the same `TMPDIR` as the app.
Use the same host spelling as the tab (`localhost` or `127.0.0.1`).

Use public discovery for detection alone. Use `["overview"]` without a tab to
check for an existing connection without asking for access.

## Operate

Keep a compact record in the conversation's host state: exact origin, `tab`,
app/build/revision identity, scopes, relevant live contracts, and any
outstanding request or receipt IDs. Carry these into a conversation summary
when needed. Pass the same `tab` as the final CLI argument on follow-ups.
Use structured arguments. Never concatenate user text into a shell command.

In a persistent Node host, import the helper and keep the connection open:

```js
await call(url, tab, 'run', 'todos.setCompletedMany', {
  titles: ['Step 1', 'Step 2', 'Step 3', 'Step 4'],
  completed: true,
}, 'direct')
```

A successful response is sufficient. Skip tab selection, discovery and
repeated announcements while the session is healthy.

## Recover the same tab

The approved tab ID is independent of a single tool process. The helper waits
briefly for the same listener before dispatch, so a reload can recover without
another prompt. After a known reload, refresh with `["overview"]` and the saved
tab ID. If the helper context was lost, use a read-only overview at the
intended origin to find the existing connection before asking the user to
reconnect. If the app was updated, the tab reloads itself and keeps the same
link. If it reports that a draft blocks the reload, ask the user to save or
cancel it and reload the tab. Never close the link to work around a stale
tab without telling the user.

On `wrong_tab`, a closed tab, an explicit disconnect or revocation, discard the
old link and wait for the user to approve another tab. Never send the old
command to a replacement because it has the same URL. If the app is still
reconnecting, keep the original ID and report that recovery is pending. Never
replay a write after a lost reply. Check its outcome first.

## Timings

When the user asks for timings, use `timedCall` instead of `call`, or append
`--timing` to the CLI invocation. Read `value` and `timing` from that single
response. Never replay a command to measure it. See [timing](timing.md).
