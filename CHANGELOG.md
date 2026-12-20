# Changelog

Changes are grouped by repository release. The resource format has its own
version. See the [migration guide](MIGRATION.md) for compatibility.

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
