import askForPromise from 'ask-for-promise'
import { exact, filtered, resolveTitles, validKey, validReceipt, validTargets } from '../src/model.js'
import { knowledge, forget } from './knowledge.js'
import { summaryOf } from './catalog.js'
import { countDueThisWeek, weekly } from './weekly.js'
import { guide, pointer, visible } from './guides.js'
import { commands as actions, validFilter } from './commands.js'
import { trackContext } from './context.js'

export { weekly }

const error = (code) => ({ status: 'failed', code })
const placeholders = (text) => [...(text ?? '').matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map((m) => m[1])

function viewMatches(items, filter) {
  const expected = filtered(items, filter.current())
  const rows = document.querySelectorAll('#list li[data-id]')
  return rows.length === expected.length &&
    expected.every((item, index) => rows[index].dataset.id === item.id)
}

// Check the DOM only. Asking for styles or layout here would force the
// browser to lay out the whole list inside the command, before its own frame.
function filterVisible(filter, name) {
  const view = document.querySelector('#list > *')
  return filter.current() === name && !!view && !view.closest('[hidden]')
}

// Every manifest binding has an implementation and every implementation is
// published. Operations also match their reviewed scope and checks.
function aligned(entries, queries, views, list) {
  const used = { query: new Set(), view: new Set(), operation: new Set() }
  for (const entry of entries) {
    if (entry.kind === 'query') {
      if (!Object.hasOwn(queries, entry.binding)) return false
      used.query.add(entry.binding)
    } else if (entry.kind === 'view' && entry.binding) {
      if (!Object.hasOwn(views, entry.binding)) return false
      used.view.add(entry.binding)
    } else if (entry.kind === 'operation') {
      const action = Object.hasOwn(actions, entry.id) && actions[entry.id]
      if (!action || entry.scope !== action.scope || entry.completion?.check !== action.check ||
          entry.modes.direct?.binding !== action.binding || entry.modes.guided?.check !== action.guidedCheck ||
          (action.scope === 'application' && typeof list[action.binding] !== 'function')) return false
      used.operation.add(entry.id)
    }
  }
  return used.query.size === Object.keys(queries).length &&
    used.view.size === Object.keys(views).length &&
    used.operation.size === Object.keys(actions).length
}

async function resource(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('resource_unavailable')
  return response.json()
}

export async function connect(list, filter, release, activeGrant, signal) {
  const { manifest, index } = await knowledge()
  if (!activeGrant()) throw new Error('access_expired')
  const entries = new Map(manifest.entries.map((entry) => [entry.id, entry]))
  const requests = new Map()
  let closed = false
  let active
  let waiter
  let stopGuide
  // Code supplies implementations keyed by opaque binding names. The reviewed
  // manifest must match them one to one before a session starts.
  const context = trackContext(list, filter)
  // Declared controls let guides and `point` highlight the real UI.
  const controls = new Map(manifest.entries.flatMap((entry) =>
    (entry.controls ?? []).map((control) => [control.id, control])))
  let pointing
  const queries = {
    receipt: (input) => validReceipt(input) ? list.receipt(input) : error('invalid'),
    context: (input) => exact(input) ? context.current() : error('invalid'),
    changes: (input) => exact(input) ||
      (exact(input, 'after') && Number.isSafeInteger(input.after) && input.after >= 0)
      ? context.changes(input.after ?? 0) : error('invalid'),
    items: (input) => exact(input) || validFilter(input)
      ? filtered(list.items(), input.filter ?? 'All') : error('invalid'),
    weekly: (input) => countDueThisWeek(list, input)
  }
  const views = { rowSnapshot: renderRow, taskSnapshot: renderList }
  if (!aligned(manifest.entries, queries, views, list)) {
    context.close()
    forget()
    throw new Error('incompatible_binding')
  }

  async function resolve(id) {
    const entry = entries.get(id)
    if (!entry?.file) return entry
    if (entry.file !== 'create.json') throw new Error('unknown_resource')
    const part = await resource(new URL('./create.json', import.meta.url))
    if (
      part.build !== manifest.build ||
      part.entry.id !== id ||
      part.entry.kind !== entry.kind ||
      part.entry.scope !== entry.scope ||
      part.entry.summary !== entry.summary
    )
      throw new Error('incompatible_resource')
    entries.set(id, part.entry)
    return part.entry
  }

  function availability() {
    return active ? 'busy' : list.availability()
  }

  // Guided runs accept `{ actor: 'app' }` to demonstrate the steps with a
  // visible pointer through the real controls. The default actor is the user.
  async function run(id, input, mode, options = {}) {
    const entry = entries.get(id)
    if (!entry) return error('unknown_id')
    if (entry.kind !== 'operation' || !Object.hasOwn(actions, id)) return error('not_operation')
    if (!['direct', 'guided'].includes(mode) || !entry.modes[mode]) return error('unsupported_mode')
    if (!options || typeof options !== 'object' || Array.isArray(options) ||
        !(exact(options) || (exact(options, 'actor') && ['user', 'app'].includes(options.actor))) ||
        (options.actor && mode !== 'guided')) return error('invalid')
    if (!actions[id].validate(input)) return error('invalid')
    if (id === 'todos.setCompleted' && !list.items().some((row) => row.id === input.id))
      return error('missing')
    if (id === 'todos.moveAfter' &&
        ![input.id, input.afterId].every((key) => list.items().some((row) => row.id === key)))
      return error('missing')
    if (availability() !== 'ready') return error(availability())
    let batch
    const deleting = id === 'todos.deleteMany'
    const dating = id === 'todos.setDueDate'
    const field = dating ? 'dueDate' : 'completed'
    if (deleting || dating || id === 'todos.setCompletedMany') {
      const items = list.items()
      const selection = input.selection && context.resolve(input.selection)
      if (input.selection && !selection) return error('stale_selection')
      const ids = selection?.ids ?? input.ids ?? resolveTitles(items, input.titles)
      if (ids.includes(null)) return error('ambiguous')
      const known = new Set(items.map((item) => item.id))
      if (ids.some((key) => !known.has(key))) return error('missing')
      batch = deleting ? { ids } : { ids, [field]: input[field] }
      if (input.titles) batch.titles = input.titles
      if (selection) batch.expected = selection.expected
    }
    let steps
    if (mode === 'guided') {
      steps = (await resolve(entry.modes.guided.guide)).steps
      if (closed || !activeGrant()) return error('closed')
      if (availability() !== 'ready') return error(availability())
    }
    const requestId = crypto.randomUUID()
    const started = performance.now()
    const timing = {}
    const base = { requestId, id, mode, timing }
    active = requestId
    function update(state) {
      if (closed) return
      timing.operationMs = performance.now() - started
      requests.set(requestId, { ...base, ...state, sequence: context.sequence() })
      if (!['pending', 'waiting_for_user'].includes(state.status)) {
        active = undefined
        waiter?.done()
        waiter = undefined
      }
    }
    function follow(promise, changed = false) {
      update({ status: 'pending' })
      promise
        .then((saved) => {
          if (closed) return
          if (['todos.createMany', 'todos.restore', 'todos.moveAfter', 'todos.moveToTop'].includes(id)) {
            const items = list.items()
            let result
            let verified
            if (id === 'todos.createMany') {
              const { mutationId, ids, replayed } = saved
              result = { mutationId, ids, replayed }
              if (replayed) {
                update({ status: 'succeeded', result, evidence: { saved: true, historical: true } })
                return
              }
              verified = ids.every((key, i) => items[i]?.id === key && items[i].title === input.titles[i].trim())
            } else if (id === 'todos.restore') {
              result = { restoredIds: saved.restoredIds }
              verified = saved.restoredIds.every((key) => items.some((row) => row.id === key))
            } else if (id === 'todos.moveToTop') {
              result = saved
              verified = items[0]?.id === saved.id
            } else {
              const anchor = items.findIndex((row) => row.id === input.afterId)
              verified = anchor >= 0 && items[anchor + 1]?.id === input.id
              result = { id: saved.id, afterId: saved.afterId }
            }
            const evidence = { saved: true, verified, visible: viewMatches(items, filter) }
            if (!verified) update({ ...error('state_unverified'), result, evidence })
            else if (!evidence.visible) update({ ...error('display_unverified'), result, evidence })
            else update({ status: 'succeeded', result, evidence })
            return
          }
          if (batch) {
            const { ids, completed } = batch
            const state = new Map(list.items().map((row) => [row.id, row[field]]))
            const verified = ids.every((key) => deleting ? !state.has(key) : state.get(key) === batch[field])
            const evidence = { saved: true, verified }
            const result = deleting ? saved : dating ? { ids, dueDate: batch.dueDate }
              : { ids, completed, filter: filter.current() }
            if (deleting) {
              const rows = new Set([...document.querySelectorAll('#list li[data-id]')].map((row) => row.dataset.id))
              evidence.visible = ids.every((key) => !rows.has(key)) && filterVisible(filter, filter.current())
            }
            if (input.filter) evidence.visible = filterVisible(filter, input.filter)
            if (!verified) update({ ...error('state_unverified'), result, evidence })
            else if (evidence.visible === false)
              update({ ...error('display_unverified'), result, evidence })
            else update({ status: 'succeeded', result, evidence })
            return
          }
          const current = list.items().find((item) => item.id === saved.id)
          const create = id === 'todos.create'
          const result = create
            ? { id: saved.id, title: saved.title }
            : { id: saved.id, completed: saved.completed }
          const verified =
            current &&
            (create
              ? current.title === input.title.trim() && !current.completed
              : current.id === input.id && current.completed === input.completed)
          const evidence = { saved: true, verified: !!verified }
          if (mode === 'guided') evidence.visible = !!current && visible(current)
          if (changed) update({ status: 'cancelled', code: 'user_changed_input', result, evidence })
          else if (!verified) update({ ...error('state_unverified'), result, evidence })
          else if (evidence.visible === false)
            update({ ...error('display_unverified'), result, evidence })
          else update({ status: 'succeeded', result, evidence })
        })
        .catch(({ code }) =>
          update(
            code === 'unknown'
              ? { status: 'unknown', code: 'reload_and_reconcile' }
              : error(code || 'unexpected')
          )
        )
    }
    if (mode === 'guided') {
      pointing?.clear()
      stopGuide?.()
      stopGuide = guide(entry, input, steps, filter.current, update, follow, controls, options.actor ?? 'user')
    } else if (id === 'todos.filter') {
      try {
        filter.select(input.filter)
        timing.domMs = performance.now() - started
        const shown = filterVisible(filter, input.filter)
        update(shown
          ? { status: 'succeeded', result: input, evidence: { visible: true } }
          : { ...error('display_unverified'), evidence: { visible: false } })
      } catch {
        update({ ...error('display_unverified'), evidence: { visible: false } })
      }
    } else {
      const options = { source: 'agent', timing }
      if (input.filter) {
        const original = filter.current()
        options.selectAfterSave = () =>
          !closed && activeGrant() && filter.current() === original ? input.filter : undefined
      }
      follow(list[actions[id].binding](batch ?? input, options))
    }
    return requests.get(requestId)
  }

  async function renderRow(input) {
    if (!exact(input, 'id') || typeof input.id !== 'string' || !input.id) return error('invalid')
    const { rowSnapshot } = await import('./row.js')
    if (closed || !activeGrant()) return error('closed')
    const item = list.items().find((item) => item.id === input.id)
    return item ? rowSnapshot(item) : error('missing')
  }

  async function renderList(input) {
    const preview = input?.preview === 'delete'
    const extra = preview ? ['preview'] : []
    const bySelection = exact(input, 'selection', ...extra) && validKey(input.selection)
    const selected = exact(input, 'ids', ...extra)
    if (selected) {
      const ids = input.ids
      if (!Array.isArray(ids) || !ids.length || !ids.every((key) => typeof key === 'string' && key) ||
          new Set(ids).size !== ids.length) return error('invalid')
    } else if (!bySelection && !exact(input) && !validFilter(input)) return error('invalid')

    const { snapshot } = await import('./snapshot.js')
    if (closed || !activeGrant()) return error('closed')
    const items = list.items()
    if (!selected && !bySelection)
      return snapshot(filtered(items, input.filter ?? 'All'), input.filter ?? 'All', false)
    const byId = new Map(items.map((item) => [item.id, item]))
    const ids = bySelection ? context.resolve(input.selection)?.ids : input.ids
    if (!ids) return error('stale_selection')
    const rows = ids.map((key) => byId.get(key))
    if (rows.some((row) => !row)) return error('missing')
    return snapshot(rows, null, true, preview)
  }

  async function describe(id) {
    const entry = await resolve(id)
    if (!entry) return error('unknown_id')
    return entry.kind === 'operation' ? { ...entry, availability: availability() } : entry
  }

  const session = {
    overview() {
      return {
        format: manifest.format,
        app: manifest.app,
        appVersion: manifest.appVersion,
        build: manifest.build,
        revision: index.revision,
        scopes: ['application', 'instance'],
        summary: manifest.summary,
        describeLimit: 12,
        ...context.current(),
        entries: manifest.entries.map(summaryOf)
      }
    },
    describe(id) {
      if (!Array.isArray(id)) return describe(id)
      if (id.length > 12 || !validTargets(id)) return error('invalid')
      if (!id.every((key) => entries.has(key))) return error('unknown_id')
      return Promise.all(id.map(describe))
    },
    read(id, input = {}) {
      const entry = entries.get(id)
      if (!entry) return error('unknown_id')
      return entry.kind === 'query' ? queries[entry.binding](input) : error('not_query')
    },
    async render(id, input = {}) {
      const entry = entries.get(id)
      if (!entry) return error('unknown_id')
      return entry.kind === 'view' && Object.hasOwn(views, entry.binding)
        ? views[entry.binding](input) : error('not_renderable')
    },
    run,
    // Point out one declared control in this tab. It never clicks or types.
    // The highlight clears when the user uses that control or presses Escape.
    point(id, input = {}) {
      const control = controls.get(id)
      if (!control) return error('unknown_control')
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          Object.entries(input).some(([key, value]) => !['id', 'text', ...placeholders(control.name)].includes(key) ||
            typeof value !== 'string' || !value.trim() || value.length > 200)) return error('invalid')
      if (placeholders(control.name).some((key) => typeof input[key] !== 'string')) return error('invalid')
      if (control.item && typeof input.id !== 'string') return error('invalid')
      if (control.item && !list.items().some((item) => item.id === input.id)) return error('missing')
      if (active) return error('busy')
      pointing ??= pointer()
      const shown = pointing.show(control, input, input.text ?? control.purpose)
      return shown.shown
        ? { status: 'succeeded', id, target: shown.target, evidence: { visible: true } }
        : { ...error(shown.code === 'ambiguous' ? 'ambiguous' : 'not_visible'), id, evidence: { visible: false } }
    },
    async status(id, wait = false) {
      // Only one save may be active. A timeout returns its pending receipt.
      if (wait === true && requests.get(id)?.status === 'pending') {
        waiter ??= askForPromise().timeout(1500)
        await waiter.promise
      }
      return requests.get(id) ?? error('unknown_request')
    },
    close() {
      if (closed) return { status: 'closed' }
      closed = true
      waiter?.done()
      signal.removeEventListener('abort', session.close)
      window.removeEventListener('pagehide', session.close)
      stopGuide?.()
      pointing?.destroy()
      context.close()
      requests.clear()
      release()
      return { status: 'closed' }
    }
  }

  signal.addEventListener('abort', session.close, { once: true })
  window.addEventListener('pagehide', session.close, { once: true })
  // Never return mutable references to stored metadata, inputs or pending work.
  return Object.freeze(
    Object.fromEntries(
      Object.entries(session).map(([name, call]) => [
        name,
        async (...args) => {
          if (closed || !activeGrant()) return error('closed')
          try {
            const response = await call(...structuredClone(args))
            return (closed || !activeGrant()) && name !== 'close'
              ? error('closed')
              : structuredClone(response)
          } catch {
            return error('resource_unavailable')
          }
        }
      ])
    )
  )
}
