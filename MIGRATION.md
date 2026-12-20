# Migration guide

## Compatibility

| Repository | Skill metadata | Resource format | Example build |
| --- | --- | --- | --- |
| 0.2.0 (2026-12-20) | 0.2.0 | 1 | daybook-0.2.0 |
| 0.1.0 (2026-12-20) | 0.1.0 | 1 | daybook-0.1.0 |

The repository and skill use semantic versions. Until 1.0, minor releases
can include breaking changes. Patch releases preserve compatibility. The
integer `format` changes when existing readers cannot interpret the resources.
The app's `build` identifies one compatible set of code and knowledge files.
A change to a task's meaning or required inputs merits a new ID or an explicit
migration for existing clients.

## Updating to 0.2.0

The resource format stays 1, so existing manifests and public indexes keep
working. Replace both skill folders as a unit.

- Hosts that use the operating skill's handshake now get
  `{ connected: false, reason }` when the user declines, instead of an
  exception. `call.mjs` adds `socketDirectory` to `not_connected`; tests that
  compare that error exactly need the extra field.
- Apps that offer the local tab connection can check their server against the
  new [local-bridge reference](skills/agentic-interface/references/local-bridge.md).
- Run `check.mjs --index` on your built public index. It now also verifies
  that `revision` is the hash of the index content.
- Review the new “cost per item” guidance and scaling check, especially for
  lists that redraw fully on a filter or sort change.

## Starting with 0.1.0

0.1.0 is the first release. There is no earlier version to migrate from.
If you built an experiment from an earlier draft, compare it with the
[format 1 schema](skills/agentic-interface/references/manifest.schema.json).
Put entries under `entries`, declare a `scope` on every callable entry, give
models stable IDs and distinguish a saved record from the result of a
command. Move source evidence outside served assets. Wire each binding to a
reviewed app function and test real outcomes.

## Updating a project that already uses the skill

1. Record your current skill version, app build, public IDs and local edits.
   Keep the existing code and resources available together for rollback.
2. Read the [changelog](CHANGELOG.md) between your versions. Diff the new
   `skills/agentic-interface` directory against your installed copy. Merge
   deliberate local edits and update the references and checker together.
3. Ask the development agent to review affected evidence and regenerate
   only the entries and bindings that changed. Check model fields, permissions,
   guides and error codes against actual behavior.
4. Choose a new app build ID. Match it in the runtime, manifest and split
   files. Validate and test before deploying them as one set. Retain the old
   hashed assets while active sessions may still need them.
5. On failure roll back the app and matching resources together. Keep user
   records intact. Reverting code does not reverse completed operations.
