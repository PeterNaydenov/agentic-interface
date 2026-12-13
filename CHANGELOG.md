# Changelog

Changes are grouped by repository release. The resource format has its own
version. See the [migration guide](MIGRATION.md) for compatibility.

## Unreleased

### Changed

- Daybook remembers approval for 30 minutes across tabs and reloads in the
  same browser profile and origin. The footer lets the user revoke it early.

### Added

- Optional `render(viewId, input)` for app-styled, read-only snapshots and
  text alternatives. Daybook supports filters and ordered task IDs.

- Separate `use-agentic-interface` skill for URL discovery, session verification
  and task execution using the connected app's own catalog.
- Tests that exercise the operating instructions and an optional local
  comparison of direct and form-based saves.

## 0.1.0 · 2026-12-13

### Added

- Portable `agentic-interface` skill for new applications and retrofits.
- Format 1 manifests, linked guides, public data models, source evidence
  tracking and a Node checker.
- Daybook reference app with a persistent local backend, optional browser
  session, direct and guided operations, and a query without a screen.
- Contract and production-browser tests, continuous integration and setup
  instructions for both development paths.

### Limitations

Daybook is a single-user local example. A production integration must supply
its own identity, authorization and host connection. The skill requires a
development agent to inspect each project and produce its bindings.
