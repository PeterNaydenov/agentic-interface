# Changelog

Changes are grouped by repository release. The resource format has its own
version. See the [migration guide](MIGRATION.md) for compatibility.

## 0.2.0 (2026-12-20)

### Added

- [Daybook in plain React](examples/daybook-react/README.md): the same app,
  made agent-ready by a fresh agent from the two skills alone. It publishes the
  same task catalog, so the same agents and scripts work with both versions.
- A [benchmark](examples/benchmark/README.md) that builds both apps and
  compares size, load, memory, interactions and agent operations with 7, 1,000
  and 10,000 tasks. Runs are saved, and `--compare` reports every metric before
  and after a change. Root scripts `setup:all`, `test:react` and `bench`.
- A [local tab connection reference](skills/agentic-interface/references/local-bridge.md)
  in the integration skill: socket names and directory, request format,
  timeouts, the connection request, tab identity and a security checklist.
  Until now the protocol was only defined by the operating skill's client.
- A [public index schema](skills/agentic-interface/references/public-index.schema.json)
  and `check.mjs --index`, which also verifies that `revision` hashes the
  index content.
- The runtime reference documents the return value of every session method,
  what `visible` and `sequence` mean, how an approval `lifetime` relates to
  grants, the WebMCP browser API and how to render previews with React, Vue
  or Svelte components.
- The resource reference explains how item controls are found, treats guides
  as states (a step is skipped when its outcome is already true) and lists
  the fields of the public index per entry kind.
- The performance reference has a “cost per item” section: helpers created
  once outside per-row code, one row per changed record, rows reused by key
  on view switches, one update per batch and fewer template text nodes.
  Verification adds a scaling check with about 10 and 1,000 records and
  structural tests for rows touched, update passes and kept rows.

### Changed

- The operating skill's handshake reports a declined approval as
  `{ connected: false, reason }` instead of failing.
- `call.mjs` adds `socketDirectory` to `not_connected`, so a different
  `TMPDIR` between the agent and the app is easy to spot.
- Daybook uses Morph 4.1.0. Its date labels share one formatter instead of
  building one per row, a filter switch keeps the rows both views share and
  renders only the missing ones in one pass, and a batch of new tasks is one
  render. New tests check that one change touches one row and that a filter
  switch keeps shared rows.
- Daybook uses vite-plugin-morph 0.8.0 with `template.collapseWhitespace`, so
  template indentation no longer becomes text nodes in every task row.
- Daybook uses Data Pool 2.5.0 in freeze mode: a save copies only the changed
  tasks and reads share the frozen list instead of copying it. The agent's
  filter check reads the DOM only, without forcing a layout of the whole list.

## 0.1.0 (2026-12-20)

First public release.

### Added

- Portable `agentic-interface` skill for new applications and retrofits,
  with references for architecture, resources, runtime, verification,
  performance and the library ecosystem.
- Portable `use-agentic-interface` skill for URL discovery, session
  verification and task execution using the connected app's own catalog.
  Cache, local-tab and timing details live in separate references.
- Format 1 manifests, linked guides, public data models, source evidence
  tracking and a Node checker. The generation record hashes installed library
  skills, so a skill update flags the entries that relied on it.
- Application and instance scopes in format 1. Every callable entry declares
  its scope, so headless use is never inferred.
- Bindings and checks are opaque runtime keys. The browser runtime refuses to
  start unless every published key has an implementation.
- Standard result envelope, evidence fields and error codes in the runtime
  reference.
- Guided runs can demonstrate a task with `{ actor: 'app' }`: a visible
  pointer moves to each control and clicks or types through the real
  interface, then rests on the result. The caption travels with the pointer,
  one pointer serves consecutive demonstrations, and it fades out afterwards.
  The pointer keeps following its control when the layout shifts, such as when
  the form closes after a save.
  The user can take over at any time.
  Guide steps declare `action` (`press`, `type`, `show`).
- Guided steps highlight the real control in the page with the instruction
  beside it, using a portable, dependency-free presenter in the integration
  skill's `assets/guide.js`. Places declare their `controls`, guide steps
  target them, and the checker verifies every target. The optional
  `point(controlId)` session method highlights one control without a guide.
- `run` and `status` results report `sequence`, the tab's change counter, so
  an agent notices changes the user made in the page between requests. The
  operating skill answers state questions from a fresh read.
- A connected tab reconnects at once when it becomes visible again or the
  network returns. Editing agent resources during `npm run dev` updates the
  connected tab without restarting the dev server.
- Typed `access` routes in the manifest and public index, validated by the
  schema and the discovery helper. Routes can only point at their own origin.
  `routeTarget` refuses loopback, link-local and newly private addresses for
  public origins.
- Public URL discovery, optional in-page and WebMCP catalog preparation and a
  standalone weekly query. Session-based adapters remain optional.
- Versioned public knowledge with browser HTTP caching and conditional
  discovery across host restarts. The optional Node cache keeps releases side
  by side and expires a version after 30 days without use.
- Daybook reference app with a persistent local backend, optional browser
  session, direct and guided operations, and a query without a screen.
- A standalone Node example with private, read-only-by-default sessions and
  optional web views. It narrows the reviewed manifest mechanically and
  reports `format` and `revision` in its overview.
- Live updates across Daybook tabs with independent navigation and drafts.
- Direct filter selection in the user's current tab, with a separate guided
  walkthrough and read-only chat view.
- Daybook batch operations: complete or reopen several tasks and select the
  final view in one command, delete by ID or exact unique title with a
  recovery copy, set or clear due dates, move a task to the top or directly
  below another.
- Ordered creation with durable mutation receipts and lookup after a lost
  response.
- Highlighted task context, guarded batch edits, session change history,
  read-only deletion previews and one-use restore within 24 hours.
- Optional `render(viewId, input)` for app-styled, read-only snapshots and
  text alternatives. A named Morph placeholder supplies both new rows and
  chat previews.
- Optional local connection for macOS and Linux that keeps commands in one
  approved tab across requests. The agent requests access and the app shows
  the approval dialog in visible tabs, over its existing update stream, in
  development and preview builds. While connected, the header shows the
  state and **Disconnect this tab**. An approved tab can reconnect after
  socket loss or reload. When the app's code or published knowledge changes,
  the connected tab reloads itself once and keeps its link, without a new
  prompt and never over an unsaved draft. The footer revokes both this link
  and the separate 30-minute browser API grant.
- Optional WebMCP discovery with a revocable weekly count for browser sessions.
- In-tab session timings and optional per-call timing reports from the client.
- Performance guidance in both skills, plus reproducible transport, action
  dispatch, component and six-task benchmarks with isolated, optional
  comparison packages.
- Tests for contracts, operating instructions, production builds in a
  browser, recovery, scopes, caching and discovery, including required
  scopes, a catalog with several hundred entries and outdated-tab reloads.
- A repository with no dependencies of its own. Daybook in
  `examples/daybook` is a separate project with its own dependencies, Node
  runner and tests. Root scripts install, run and test it. The checker uses
  `ajv` from the project it checks.
- A user guide in the README and a repository guide for technical details.

### Limitations

Daybook is a single-user local example. A production integration must supply
its own identity, authorization and host connection. The skill requires a
development agent to inspect each project and produce its bindings.
