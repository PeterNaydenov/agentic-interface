import { randomUUID } from 'node:crypto'
import pkg from '../package.json' with { type: 'json' }
import manifest from '../agent/manifest.json' with { type: 'json' }
import { commands, validFilter } from '../agent/commands.js'
import { countDueThisWeek } from '../agent/weekly.js'
import { exact, filtered, resolveTitles, validReceipt, validTargets } from '../src/model.js'
import { publicIndex } from '../agent/catalog.js'

const failed = (code) => ({ status: 'failed', code })

// Implementations keyed by the manifest's opaque binding names.
const queries = {
  items: (app, input) => exact(input) || validFilter(input)
    ? filtered(app.items(), input.filter ?? 'All') : failed('invalid'),
  weekly: countDueThisWeek,
  receipt: (app, input) => validReceipt(input) ? app.execute('receipt', input) : failed('invalid')
}

// Narrow the reviewed manifest mechanically. An application connection drops
// instance-only inputs, results, guided modes and links. It adds no text.
function catalog(write) {
  if (manifest.format !== 1 || manifest.app !== 'daybook' ||
      manifest.appVersion !== pkg.version || manifest.build !== 'daybook-' + pkg.version)
    throw Error('incompatible_manifest')
  const available = manifest.entries.filter((entry) => {
    if (entry.scope !== 'application') return false
    if (entry.kind === 'query' && !Object.hasOwn(queries, entry.binding)) throw Error('incompatible_binding')
    return ['model', 'query'].includes(entry.kind) ||
      (write && entry.kind === 'operation' && Object.hasOwn(commands, entry.id))
  })
  const ids = new Set(available.map((entry) => entry.id))
  const entries = new Map()
  for (const entry of structuredClone(available)) {
    for (const field of ['related', 'queries', 'operations', 'views']) {
      if (!entry[field]) continue
      entry[field] = entry[field].filter((id) => ids.has(id))
      if (!entry[field].length) delete entry[field]
    }
    if (entry.kind === 'operation') {
      const command = commands[entry.id]
      if (command.binding !== entry.modes.direct?.binding || command.check !== entry.completion.check)
        throw Error('incompatible_binding')
      delete entry.modes.guided
      for (const field of entry.instanceInputs ?? []) {
        delete entry.input.properties[field]
        if (entry.input.oneOf)
          entry.input.oneOf = entry.input.oneOf.filter((choice) => !choice.required.includes(field))
        if (entry.result?.properties) delete entry.result.properties[field]
      }
      delete entry.instanceInputs
    }
    entries.set(entry.id, entry)
  }
  return entries
}

// Return the public result only. Never return storage envelopes, backups or private digests.
function project(name, saved, input) {
  switch (name) {
    case 'createTodo': return { id: saved.id, title: saved.title }
    case 'createMany': return { mutationId: saved.mutationId, ids: saved.ids, replayed: saved.replayed }
    case 'restore': return { restoredIds: saved.restoredIds }
    case 'setCompleted': return { id: saved.id, completed: saved.completed }
    case 'setCompletedMany': return { ids: input.ids, completed: input.completed }
    case 'setDueDate': return { ids: input.ids, dueDate: input.dueDate }
    case 'deleteMany':
    case 'moveToTop':
    case 'moveAfter': return saved
    default: throw Error('unknown_binding')
  }
}

function verified(name, rows, result) {
  const byId = new Map(rows.map((item, index) => [item.id, { item, index }]))
  const inOrder = (ids) => ids.every((id, i) => byId.has(id) &&
    (!i || byId.get(ids[i - 1]).index < byId.get(id).index))
  switch (name) {
    case 'createTodo': return byId.get(result.id)?.item.title === result.title
    case 'createMany': return inOrder(result.ids)
    case 'restore': return inOrder(result.restoredIds)
    case 'setCompleted': return byId.get(result.id)?.item.completed === result.completed
    case 'setCompletedMany': return result.ids.every((id) => byId.get(id)?.item.completed === result.completed)
    case 'setDueDate': return result.ids.every((id) => byId.get(id)?.item.dueDate === result.dueDate)
    case 'deleteMany': return result.deletedIds.every((id) => !byId.has(id))
    case 'moveToTop': return rows[0]?.id === result.id
    case 'moveAfter': return byId.get(result.id)?.index === byId.get(result.afterId)?.index + 1
    default: return false
  }
}

export function connectApplication(app, { write = false, signal } = {}) {
  const writable = write === true
  const entries = catalog(writable)
  const requests = new Map()
  let closed = false
  const unavailable = (id) => {
    const entry = manifest.entries.find((item) => item.id === id)
    if (!entry) return failed('unknown_id')
    return failed(entry.scope === 'instance' ? 'instance_required' : 'denied')
  }
  const describe = (id) => entries.get(id) ?? unavailable(id)
  const revision = publicIndex(manifest).then((index) => index.revision)

  function run(id, input, mode) {
    if (!entries.has(id)) return unavailable(id)
    if (entries.get(id).kind !== 'operation') return failed('not_operation')
    if (!writable) return failed('denied')
    if (mode !== 'direct') return failed('unsupported_mode')
    if (input && (Object.hasOwn(input, 'selection') || Object.hasOwn(input, 'filter')))
      return failed('instance_required')
    const { binding, validate } = commands[id]
    if (!validate(input)) return failed('invalid')
    if (input.titles && binding !== 'createMany') {
      const ids = resolveTitles(app.items(), input.titles)
      if (ids.includes(null)) return failed('ambiguous')
      if (ids.includes(undefined)) return failed('missing')
      input = { ...input, ids }
    }
    const requestId = randomUUID()
    const receipt = { requestId, id, mode }
    try {
      const saved = app.execute(binding, input)
      receipt.result = project(binding, saved, input)
      if (!saved.replayed && !verified(binding, app.items(), receipt.result)) throw Error('reconcile')
      receipt.status = 'succeeded'
      receipt.evidence = saved.replayed ? { saved: true, historical: true } : { saved: true, verified: true }
    } catch (error) {
      if (error.status) Object.assign(receipt, failed(error.code))
      else Object.assign(receipt, { status: 'unknown', code: 'reconcile' })
    }
    requests.set(requestId, receipt)
    if (requests.size > 100) requests.delete(requests.keys().next().value)
    return receipt
  }

  function close() {
    signal?.removeEventListener('abort', close)
    closed = true
    requests.clear()
    return { status: 'closed' }
  }
  signal?.addEventListener('abort', close, { once: true })
  const methods = {
    async overview() {
      return {
        format: manifest.format, app: manifest.app, appVersion: manifest.appVersion, build: manifest.build,
        revision: await revision, scopes: ['application'], describeLimit: 12,
        summary: writable ? 'Manage the personal list directly.' : 'Read the personal list.',
        entries: [...entries.values()].map(({ id, kind, summary, scope, input, requires, effects, completion }) =>
          kind === 'operation' ? { id, kind, summary, scope, direct: { input, requires, effects, completion } }
            : { id, kind, summary, scope })
      }
    },
    describe(id) {
      if (!Array.isArray(id)) return describe(id)
      if (!validTargets(id) || id.length > 12) return failed('invalid')
      const missing = id.find((key) => !entries.has(key))
      return missing ? unavailable(missing) : id.map(describe)
    },
    read(id, input = {}) {
      if (!entries.has(id)) return unavailable(id)
      const entry = entries.get(id)
      return entry.kind === 'query' ? queries[entry.binding](app, input) : failed('not_query')
    },
    run,
    status: (id) => requests.get(id) ?? failed('unknown_request'),
    close
  }
  return Object.freeze(Object.fromEntries(Object.entries(methods).map(([name, method]) => [
    name, async (...args) => {
      if (closed || signal?.aborted) return failed('closed')
      try {
        return structuredClone(await method(...structuredClone(args)))
      } catch {
        return failed('resource_unavailable')
      }
    }
  ])))
}
