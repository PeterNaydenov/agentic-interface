# Daybook (React)

Daybook rebuilt with plain React 19 and Vite 8. A local JSON backend in
`server/` is mounted under `/api/todos` in dev and preview.

```sh
npm ci
npm run dev        # http://127.0.0.1:5174/
npm run build && npm run preview
npm run check      # validate agent knowledge and evidence
npm test           # build, then Playwright (Chromium) tests
```

Set `TODO_DATA=/path/list.json` to use another data file. Tests always use a
temporary one.

## Agent integration

An optional agentic interface lets an assistant read and change the list,
walk the user through the real controls, or show read-only snapshots. It keeps
the public contract of the published Daybook catalog (same IDs, kinds, scopes
and inputs), so the same agents and the `use-agentic-interface` skill work here.

**Knowledge.** `agent/manifest.json` (plus guides in `agent/guides/`) is the
reviewed source. `evidence.json` is the private generation record, outside
public assets and denied by the dev server. `server/agent-index.js` projects an
allowlisted public index (`agent/project.js`) and serves it at
`/.well-known/agentic-interface.json` in dev and preview; the build emits it to
`dist/.well-known/`. Guide bodies, place controls and bindings stay behind a
session.

**Access routes.**
- `page-hook`: `await window.provideAgent()` asks the user in the tab. Approval
  lasts 30 minutes across tabs of this browser. **Disconnect** in the header
  revokes it everywhere. `provideAgent.discover()` returns the public index.
- `local-bridge`: `node skills/use-agentic-interface/scripts/call.mjs
  http://127.0.0.1:5174/ '["connect"]'` asks every visible tab over the
  existing todo event stream. After approval, the server forwards each call
  from a Unix socket in `$TMPDIR/agentic-<uid>/` to the approved tab over its
  own event stream (`server/agent-bridge.js`, `src/agent/bridge.js`). The link
  survives a reload of that tab and ends on Disconnect, tab closure or server
  restart.
- `webmcp`: when `navigator.modelContext` exists, an `agentic_interface` tool
  returns the public index for `{ "prepare": true }`. Knowledge only.

**Runtime.** Ordinary visitors load only `src/agent/host.js`, a small inert
provisioner. Everything else (`src/agent/*`, knowledge, guide presenter, bridge
transport) is a lazy chunk loaded after an explicit request. Direct commands
go through `useTodos().commit`, the same save path as the form, and return
`saved`, `verified` (fresh read) and `visible` (this tab) evidence plus the
tab's change `sequence`. Guided runs for `todos.create`, `todos.setCompleted`
and `todos.filter` accept `{ actor: 'user' }` (highlight and wait) or
`{ actor: 'app' }` (a visible pointer operates the real controls; any real
click or key press hands over to the user). `point(controlId)` highlights one
control from `places.list`. `render` returns inert HTML from the app's own row
component with the scoped `task-list.css`.

No runtime dependencies were added.
