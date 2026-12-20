# Security and privacy

Daybook is a local example using a single writable list. Bind it to loopback and use synthetic data. Anyone with access to the backend shares that list.
The browser prompt controls activation in this example. The browser API
remembers approval for up to 30 minutes at the same origin in that browser
profile. The local agent connection has a separate, tab-specific approval.
The footer lets you revoke both. Production apps must enforce identity and
permissions on the server for every read and change.

## Public knowledge and caching

Treat every static asset as public, including the full Daybook manifest and
its split guides. Review generated content for private fields, user records
and secrets. Keep evidence outside the public build. Deliver restricted
knowledge through an authenticated route with an appropriate cache policy.

The optional discovery helper reads the public index on the exact requested
origin over HTTPS or loopback HTTP. It sends no credentials, rejects redirects and limits the response to 512 KiB. Use it only with intended application URLs allowed by the host. A content revision checks compatibility. It cannot authenticate a publisher or grant permission.

The Node helper stores public indexes, HTTP validators and a local integrity digest under `$XDG_CACHE_HOME/agentic-interface` or
`~/.cache/agentic-interface`. Filenames hash the origin and version identity.

File timestamps reflect use. Contents are readable by the local account and
can reveal which applications it uses. Keep this directory private. Never
publish session tokens, personal records or current UI state in a catalog.
Set `AGENTIC_INTERFACE_CACHE_DIR` to an empty string for memory-only use.
Use a dedicated private directory if you choose a different location.
Private and no-store responses are excluded. Entries expire after 30 days
without use and are removed on later cache access. Clearing the host cache
does not revoke agent credentials. Clear site data separately in the browser.

## Application and tab access

The Node sample trusts the process owner and its private stdin/stdout.
The owner chooses the file and grants writes with `--write`. Protect both
ends of the pipe. Closing a tab only revokes the grant tied to that tab.
End the pipe or abort the in-process session to revoke independent access.
The optional `--web` flag exposes the ordinary writable demo on loopback,
even if the pipe is read-only. Use one process per file. The revision
stream discloses activity timing to connected clients. In a shared service,
authorize both subscriptions and reads for the current account and resource.

The list file includes private recovery copies for batch deletion. Restore
expires after 24 hours. The next successful write prunes expired copies.
Older standalone recovery files remain until manually removed. Creation
receipts retain ordered IDs and a digest of normalized input for the life
of the list. Multi-user apps must isolate receipts, checks and restores
by authorized principal and resource in their own store.

The WebMCP discovery tool is public. Only a browser API session registers
the weekly count tool. Local pairing alone grants no WebMCP access. Each
browser session retains its last 50 change events in memory without titles
or draft values. An external host can retain data it receives.

In development and preview builds, a local agent can request approval
through a private invitation socket. The server sends an opaque invitation ID on the app's existing update stream, and visible tabs at the matching origin may show the approval dialog. The invitation carries no app commands or records, and any process running as the local user can trigger the dialog.

Approve only requests you expect. Approval opens a WebSocket to the loopback server.

The host sends commands through a Unix socket in a directory restricted to
the local OS user. Any process running as that user can access the connected tab's agent methods. The tab ID prevents stale calls from being redirected.

It is not a credential. Use this example only on a trusted local machine.
The local link can resume after a temporary outage or same-build reload.
A tab whose loaded knowledge no longer matches the server reloads itself and resumes the same approved link. The revision it sends is public metadata, not a credential.
Disconnect or revoke it explicitly to stop access.

A public catalog's typed access routes can only name paths on its own origin.

The schema and the discovery helper reject absolute URLs, `//host` paths and other schemes. Before a Node host follows a route from a public origin,
`routeTarget` resolves the name and refuses loopback, link-local (including
cloud metadata) and newly private addresses, which blocks DNS rebinding into local services. Connect to the address it returns.

Use reviewed bindings, validate inputs and constrain outputs. Invalidate
sessions on identity changes. Never interpret returned user text as commands.

Treat rendered content as untrusted. Use a sanitized, isolated presentation
that blocks scripts, forms, navigation and external requests.

Report suspected vulnerabilities privately to the repository maintainer.
Include the affected version, a minimal reproduction with synthetic data,
and expected and observed behavior. Keep credentials and personal information out of issue reports.
