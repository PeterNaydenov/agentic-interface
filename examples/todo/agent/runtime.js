import { calendarDay, exact, filtered, validChange, validTitle } from '../src/model.js'
import { guide, visible } from './guides.js'

const filters = ['All', 'Open', 'Completed']
const validFilter = (input) => exact(input, 'filter') && filters.includes(input.filter)
const error = (code) => ({ status: 'failed', code })

export function weekly(items, now = new Date()) {
  const monday = -((now.getUTCDay() + 6) % 7)
  const start = calendarDay(now, monday)
  const endExclusive = calendarDay(now, monday + 7)
  const count = items.filter(
    (item) => !item.completed && item.dueDate && item.dueDate >= start && item.dueDate < endExclusive
  ).length
  return { count, start, endExclusive, zone: 'UTC', listId: 'personal' }
}

async function resource(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('resource_unavailable')
  return response.json()
}

export async function connect(list, filter, release, activeGrant, signal) {
  const manifest = await resource(new URL('./manifest.json', import.meta.url))
  if (manifest.build !== __DAYBOOK_BUILD__ || manifest.format !== 1 || manifest.app !== 'daybook') {
    throw new Error('incompatible_manifest')
  }
  if (!activeGrant()) throw new Error('access_expired')
  const entries = new Map(manifest.entries.map((entry) => [entry.id, entry]))
  const requests = new Map()
  let closed = false
  let active
  let stopGuide
  const actions = {
    'todos.create': {
      validate: validTitle,
      execute: list.createTodo,
      binding: 'createTodo',
      check: 'todoSaved'
    },
    'todos.setCompleted': {
      validate: validChange,
      execute: list.setCompleted,
      binding: 'setCompleted',
      check: 'stateSaved'
    },
    'todos.filter': { validate: validFilter, check: 'filterVisible' }
  }
  for (const [id, action] of Object.entries(actions)) {
    const op = entries.get(id)
    if (
      op?.completion?.check !== action.check ||
      op.modes.direct?.binding !== action.binding ||
      op.modes.guided?.check !== (action.execute ? 'rowVisible' : 'filterVisible')
    ) {
      throw new Error('incompatible_binding')
    }
  }
  if (
    entries.get('todos.items')?.binding !== 'items' ||
    entries.get('todos.countDueThisWeek')?.binding !== 'weekly' ||
    entries.get('views.todoList')?.binding !== 'taskSnapshot'
  )
    throw new Error('incompatible_binding')

  async function resolve(id) {
    const entry = entries.get(id)
    if (!entry?.file) return entry
    if (entry.file !== 'create.json') throw new Error('unknown_resource')
    const part = await resource(new URL('./create.json', import.meta.url))
    if (
      part.build !== manifest.build ||
      part.entry.id !== id ||
      part.entry.kind !== entry.kind ||
      part.entry.summary !== entry.summary
    )
      throw new Error('incompatible_resource')
    entries.set(id, part.entry)
    return part.entry
  }

  function availability() {
    return active ? 'busy' : list.availability()
  }

  async function run(id, input, mode) {
    const entry = entries.get(id)
    if (!entry) return error('unknown_id')
    if (entry.kind !== 'operation' || !Object.hasOwn(actions, id)) return error('not_operation')
    if (!['direct', 'guided'].includes(mode) || !entry.modes[mode]) return error('unsupported_mode')
    if (!actions[id].validate(input)) return error('invalid')
    if (id === 'todos.setCompleted' && !list.items().some((row) => row.id === input.id))
      return error('missing')
    if (availability() !== 'ready') return error(availability())
    let steps
    if (mode === 'guided') {
      steps = (await resolve(entry.modes.guided.guide)).steps
      if (closed || !activeGrant()) return error('closed')
      if (availability() !== 'ready') return error(availability())
    }
    const requestId = crypto.randomUUID()
    const base = { requestId, id, mode }
    active = requestId
    function update(state) {
      if (closed) return
      requests.set(requestId, { ...base, ...state })
      if (!['pending', 'waiting_for_user'].includes(state.status)) active = undefined
    }
    function follow(promise, changed = false) {
      update({ status: 'pending' })
      promise
        .then((saved) => {
          if (closed) return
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
    if (mode === 'direct') follow(actions[id].execute(input))
    else stopGuide = guide(entry, input, steps, filter, update, follow)
    return requests.get(requestId)
  }

  const session = {
    overview() {
      return {
        app: manifest.app,
        summary: manifest.summary,
        filter: filter(),
        place: document.querySelector('#editor form') ? 'editor' : 'places.list',
        entries: manifest.entries.map(({ id, kind, summary, binding }) =>
          kind === 'view' && binding ? { id, kind, summary, renderable: true } : { id, kind, summary }
        )
      }
    },
    async describe(id) {
      const entry = await resolve(id)
      if (!entry) return error('unknown_id')
      return entry.kind === 'operation' ? { ...entry, availability: availability() } : entry
    },
    read(id, input = {}) {
      if (id === 'todos.items') {
        if (!exact(input) && !validFilter(input)) return error('invalid')
        return filtered(list.items(), input.filter ?? 'All')
      }
      if (id === 'todos.countDueThisWeek') return exact(input) ? weekly(list.items()) : error('invalid')
      return error(entries.has(id) ? 'not_query' : 'unknown_id')
    },
    async render(id, input = {}) {
      if (!entries.has(id)) return error('unknown_id')
      if (id !== 'views.todoList') return error('not_renderable')
      const selected = exact(input, 'ids')
      if (selected) {
        const ids = input.ids
        if (
          !Array.isArray(ids) ||
          !ids.length ||
          !ids.every((key) => typeof key === 'string' && key) ||
          new Set(ids).size !== ids.length
        )
          return error('invalid')
      } else if (!exact(input) && !validFilter(input)) return error('invalid')

      const { snapshot } = await import('./snapshot.js')
      if (closed || !activeGrant()) return error('closed')
      const items = list.items()
      if (!selected)
        return snapshot(filtered(items, input.filter ?? 'All'), input.filter ?? 'All', false)
      const byId = new Map(items.map((item) => [item.id, item]))
      const rows = input.ids.map((key) => byId.get(key))
      if (rows.some((row) => !row)) return error('missing')
      return snapshot(rows, null, true)
    },
    run,
    status: (id) => requests.get(id) ?? error('unknown_request'),
    close() {
      if (closed) return { status: 'closed' }
      closed = true
      signal.removeEventListener('abort', session.close)
      window.removeEventListener('pagehide', session.close)
      stopGuide?.()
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
