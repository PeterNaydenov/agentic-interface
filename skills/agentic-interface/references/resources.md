# Resource format 1

Use the [schema](manifest.schema.json) as the exact file contract. A small app
can ship a single JSON file. For example, an app that exposes a count can use

```json
{
  "format": 1,
  "app": "inbox",
  "build": "inbox-1",
  "summary": "Inspect the current inbox.",
  "entries": [
    {
      "id": "inbox.count",
      "kind": "query",
      "scope": "application",
      "summary": "Count unread messages in this account without opening them.",
      "binding": "countUnread",
      "input": { "type": "object", "additionalProperties": false },
      "result": { "type": "integer", "minimum": 0 },
      "remote": false
    }
  ]
}
```

Use `scope: "application"` for operations and queries on shared data and
`scope: "instance"` for presentation or transient context. On an application
operation, list optional fields requiring a view in `instanceInputs`. A named
destination screen is one example. Describe each as instance-only in its own
schema description. Project these fields and their schema branches out of the
headless contract mechanically, without rewriting other text. Every operation,
query, state, view, place and guide must declare a scope. The checker rejects
callable entries without one.

Bindings and `check` values are opaque runtime keys, not entry IDs. The
runtime maps each key to a reviewed function and, on activation, refuses to
start unless every published key has an implementation and every
implementation is published.

Give each place a `controls` list: a manifest-unique `id`, ARIA `role`,
accessible `name` (optionally with `{field}` values from a request), `purpose`,
optional `operations` and `item: true` for a control inside one record. Derive
controls from the UI source and keep their names in the published locale.

An item control is found in two steps: first the record's container, by the
`id` in the request or step values (for example the list row with that ID),
then the control by role and name inside it. Omit `name` when the role alone
is unique within one record, such as a row's only checkbox; its accessible
name may be record data such as a title, which is not a request input. The
runtime documents how it finds the container, and the checker requires that
every `{field}` in a name comes from the guide's input or step values.

Give guide steps a `target: { "control": "…", "values": { … } }` and an
`action` for demonstrations: `press`, `type` with `text`, or a final `show`
that points at the saved record. A guide is a list of states, not a script:
the runtime observes the page and presents the first step whose outcome is
not already true. A step such as “choose All” is skipped when the record is
already visible. Write each step's `observe` so that check is possible.
Prefer guides for tasks of two or more steps; use `point` to show a single
control. When an operation must still offer guided mode for one control, use
that step plus a final `show` step.

An entry may instead be an index stub with `id`, `kind`, `summary` and `file`
(e.g. `tasks/save.json`). The relative file holds `{"build":"inbox-1","entry":{…}}`
with matching identity, kind, scope and summary. Resolve only manifest-listed local
JSON paths. Reject stale details. Never evaluate bindings as code or paths.

## Writing entries

- Use JSON Schema draft 7 for `schema`, `input` and `result`. Keep them
  self-contained. Publish the allowed projection, including null semantics,
  units, generated values, defaults and edit rules. Document identity fields
  and links to other models. Keep separate command and saved-record schemas.
- A query declares the read cost via `remote`. A state entry describes a
  local value. Link queries, operations, views and models via `related`.
- An operation describes `requires`, `effects`, accepted `modes` and a
  `completion` check. Direct has a binding. Guided links a guide and a
  visible result check. A guide's steps explain the actual control and
  expected observation. The runtime verifies observations.
- Place, view and technology entries use the summary and optional `details`
  for navigation, data mappings or app-specific library behavior. Record
  versions in technology notes. Keep guidance concise and searchable.
- Select a build ID shared by host and resources. Change it with the release
  or fingerprint the assets. The runtime must reject incompatible data.

## Evidence

Keep a separate JSON file outside the published assets. Include `sources`
keyed by file path relative to the evidence file. Each value has `ids`
(affected entry IDs) and `reason` (what this file verifies). Cover each
entry. Include versions, skill references, uncertainties and decisions in
the record. Track the lockfile and relevant source files. Record hashes with
the checker only after reviewing the diff. Never refresh hashes as a build
step. Re-evaluate the affected entries and all dependents on a change.

## Optional public index

For a single public app per origin, an optional project convention is to
emit `/.well-known/agentic-interface.json` during the build. A browser hook
such as `provideAgent.discover()` or a WebMCP discovery tool can return the
same projection. Avoid automatic fetches. Keep private catalogs behind
existing authorization.

Project a reviewed, allowlisted subset from the source manifest. Use
`format`, `app`, optional `appVersion`, `build`, a content `revision`,
`summary`, optional `access` and `entries`. Publish only models, queries,
operations and views. Each entry has `id`, `kind`, `summary`, `scope` and,
where present, `instanceInputs`. Add per kind:

| Kind | Extra public fields |
| --- | --- |
| model | `schema` |
| query | `input` |
| operation | `direct: { input, requires, effects, completion }` when direct mode exists |
| view | `renderable: true` when the session can render it |

Leave `result` schemas, guides, places, controls, `details`, bindings, split
file paths, live records and credentials out: agents get the full reviewed
entry, including `result`, from `describe` after connecting. A `completion`
object may keep its opaque `check` key; it names a runtime check and reveals
no code. Validate the emitted index with
`node scripts/check.mjs --index dist/.well-known/agentic-interface.json`,
which applies the [public index schema](public-index.schema.json). Copy the manifest's optional typed `access` routes. Each
route has a `type` (`well-known`, `webmcp`, `page-hook` or `local-bridge`),
what it `provides`, its `scopes` when it offers a session, whether it needs
user `approval`, and optional `lifetime`, `network`, `name`, `tool` and
same-origin `url`. List only routes the deployment actually serves. Mark
routes that exist only on the local machine with `network: "loopback"`.
Never put credentials or code in a route, and never point a route at another
origin. The schema rejects absolute URLs and `//host` paths. The projected index is a separate
resource from the source manifest checked above.

Use a content hash for the revision, excluding the hash itself. Revalidate
on a new visit. Include the optional `appVersion` release string in the
manifest, projection and live overview. Match exact origin, app, format,
app version when present, build and revision. Preserve older versions for
rollbacks. Use ETags on stable URLs and immutable caching for fingerprinted
public assets. Hosts can persist multiple catalog versions, expiring each
after 30 days of inactivity and extending only the one used. Exclude private
and no-store responses. Never reuse permission decisions. Make the live
contract authoritative.
