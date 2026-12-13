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
      "summary": "Count unread messages in this account without opening them.",
      "binding": "countUnread",
      "input": { "type": "object", "additionalProperties": false },
      "result": { "type": "integer", "minimum": 0 },
      "remote": false
    }
  ]
}
```

An entry may instead be an index stub with `id`, `kind`, `summary` and `file`
(e.g. `tasks/save.json`). The relative file holds `{"build":"inbox-1","entry":{…}}`
with matching identity, kind and summary. Resolve only manifest-listed local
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
