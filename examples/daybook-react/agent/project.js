// Projections of the reviewed manifest. Shared by the build plugin (public
// index) and the lazy agent runtime (live overview), so both always agree.
// Bindings, check keys, guide bodies and place controls never leave here
// except through `describe` in an approved session.

// The published catalog. Places and guides stay behind a session.
export const PUBLIC = [
  'models.list', 'models.todo', 'views.todoRow', 'views.todoList', 'todos.context', 'todos.changes',
  'todos.receipt', 'todos.items', 'todos.countDueThisWeek', 'todos.create', 'todos.createMany',
  'todos.setCompleted', 'todos.setCompletedMany', 'todos.deleteMany', 'todos.restore',
  'todos.moveToTop', 'todos.moveAfter', 'todos.setDueDate', 'todos.filter'
]

// Replace index stubs with their detail files, rejecting stale or mismatched ones.
export function resolve(manifest, files) {
  return manifest.entries.map((stub) => {
    if (!stub.file) return stub
    const part = files[stub.file]
    const entry = part?.entry
    if (!entry || part.build !== manifest.build || entry.file ||
        ['id', 'kind', 'summary', 'scope'].some((key) => entry[key] !== stub[key]))
      throw Object.assign(Error('resource_unavailable'), { code: 'resource_unavailable' })
    return entry
  })
}

// One index entry: identity plus the contract a host needs to act at once.
export function indexEntry(entry) {
  const item = { id: entry.id, kind: entry.kind, summary: entry.summary }
  if (entry.scope) item.scope = entry.scope
  if (entry.kind === 'model') item.schema = entry.schema
  if (entry.kind === 'view' && entry.binding) item.renderable = true
  if (entry.kind === 'query' || entry.kind === 'state') item.input = entry.input
  if (entry.kind === 'operation') {
    if (entry.instanceInputs) item.instanceInputs = entry.instanceInputs
    if (entry.modes.direct) {
      const { input, requires, effects, completion } = entry
      item.direct = { input, requires, effects, completion }
    }
  }
  return item
}

export function publicIndex(manifest, entries) {
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const { format, app, appVersion, build, summary, access } = manifest
  return {
    format, app, appVersion, build, summary, access,
    entries: PUBLIC.filter((id) => byId.has(id)).map((id) => indexEntry(byId.get(id)))
  }
}
