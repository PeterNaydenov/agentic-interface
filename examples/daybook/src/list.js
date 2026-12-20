import dataPool from '@peter.naydenov/data-pool'
import { moveAfter, validators, validTargets } from './model.js'
import { followList } from './sync.js'

function failure(code) {
  return Object.assign(new Error(code), { code })
}

async function request(method, input, timing, path = '') {
  const start = timing && performance.now()
  const response = await fetch('/api/todos' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(10000)
  })
  const data = await response.json()
  if (timing) {
    timing.apiMs = performance.now() - start
    const duration = response.headers.get('Server-Timing')?.match(/todos;dur=([\d.]+)/)
    if (duration) timing.serverMs = Number(duration[1])
  }
  if (!response.ok) throw failure(data.code || 'storage')
  return { data, version: response.headers.get('X-Daybook-Revision'),
    base: response.headers.get('X-Daybook-Base') }
}

export function createList(render) {
  // Freeze mode copies a write once and reuses its unchanged parts; reads share
  // the frozen value. Nothing in Daybook changes data it reads.
  const pool = dataPool({ freeze: true })
  const key = ['items', 'todos']
  const items = () => pool.get(key)
  let busy = false
  let uncertain = false

  const observers = new Set()
  let version
  let flush
  let generation = 0

  async function refresh() {
    const before = generation
    const snapshot = await request('GET')
    // A save may have started while this read was in flight.
    if (busy || generation !== before) return false
    if (snapshot.version === version) return true
    const old = items()
    const rows = snapshot.data
    const byId = new Map(old.map((row) => [row.id, row]))
    const affected = []
    for (const row of rows) {
      const prior = byId.get(row.id)
      if (!prior || prior.title !== row.title || prior.completed !== row.completed ||
          prior.dueDate !== row.dueDate) affected.push(row.id)
      byId.delete(row.id)
    }
    affected.push(...byId.keys())
    version = snapshot.version
    pool.set(key, rows)
    for (const observe of observers) observe({ source: 'external', command: 'sync', ids: affected })
    render({ sync: true })
    return true
  }

  function command(name, method) {
    return async (input, options) => {
      if (!validators[name](input)) throw failure('invalid')
      return save(name, method, input, options)
    }
  }

  async function save(name, method, input, { timing, source = 'ui', selectAfterSave } = {}) {
    if (busy) throw failure('busy')
    if (uncertain) throw failure('reconcile')
    const creating = name === 'createMany'
    const restoring = name === 'restore'
    busy = true
    generation++
    try {
      const { data: saved, version: committed, base } = await request(method, input, timing,
        name === 'moveToTop' ? '/top' : '')
      const stateStart = timing && performance.now()
      const current = items()
      if (creating) {
        if (saved.mutationId !== input.mutationId || !validTargets(saved.ids) ||
            saved.ids.length !== input.titles.length) throw Error('unexpected_receipt')
        // A duplicate refers to the original commit. Its rows may have since been edited or removed.
        if (saved.replayed === true) return saved
        if (saved.replayed !== false || saved.rows.length !== saved.ids.length ||
            saved.rows.some((row, i) => row.id !== saved.ids[i] || row.title !== input.titles[i].trim() ||
              row.listId !== 'personal' || row.completed !== false || row.dueDate !== null))
          throw Error('unexpected_creation_reply')
        pool.set(key, [...saved.rows, ...current])
      } else if (restoring) {
        const ids = new Set(saved.items.map((row) => row.id))
        if (!validTargets(saved.restoredIds) || ids.size !== saved.items.length ||
            saved.restoredIds.some((id) => !ids.has(id))) throw Error('unexpected_restore_reply')
        pool.set(key, saved.items)
      } else if (name === 'moveToTop') {
        const first = current.find((item) => item.id === saved.id)
        if (!first || saved.position !== 'top' || (input.id && saved.id !== input.id) ||
            (input.title && first.title !== input.title)) throw Error('unexpected_top_reply')
        if (first !== current[0]) pool.set(key, [first, ...current.filter((item) => item !== first)])
      } else if (name === 'moveAfter') {
        const next = moveAfter(current, input)
        if (!next || saved.id !== input.id || saved.afterId !== input.afterId)
          throw Error('unexpected_move_reply')
        if (next !== current) pool.set(key, next)
      } else if (method === 'DELETE') {
        if (!Array.isArray(saved.deletedIds) || saved.deletedIds.length !== input.ids.length ||
            saved.deletedIds.some((id, i) => id !== input.ids[i]) || !saved.recoveryId)
          throw Error('unexpected_delete_reply')
        const removed = new Set(saved.deletedIds)
        pool.set(key, current.filter((item) => !removed.has(item.id)))
      } else if (input.ids) {
        const field = Object.hasOwn(input, 'dueDate') ? 'dueDate' : 'completed'
        if (!Array.isArray(saved) || saved.length !== input.ids.length ||
            saved.some((row, i) => row.id !== input.ids[i] || row[field] !== input[field]))
          throw Error('unexpected_batch_reply')
        const changes = new Map(saved.map((row) => [row.id, row]))
        pool.set(key, current.map((item) => changes.get(item.id) ?? item))
      } else {
        pool.set(key, method === 'POST' ? [saved, ...current]
          : current.map((item) => item.id === saved.id ? saved : item))
      }
      // Only acknowledge the revision if our snapshot contained the whole base.
      // Otherwise the queued notification will reconcile a concurrent writer.
      if (base === version || restoring) version = committed
      const renderStart = timing && performance.now()
      const ids = saved.ids ?? saved.deletedIds ?? saved.restoredIds ?? input.ids ?? [saved.id]
      for (const observe of observers) observe({ source, command: name, ids })
      render(restoring ? undefined : saved, selectAfterSave?.())
      if (timing) {
        timing.stateMs = renderStart - stateStart
        timing.domMs = performance.now() - renderStart
      }
      return saved
    } catch (error) {
      if (typeof error.code === 'string') throw error
      uncertain = true
      throw failure('unknown')
    } finally {
      busy = false
      flush?.()
    }
  }

  return {
    items,
    availability: () => (uncertain ? 'reconcile' : busy ? 'busy' : 'ready'),
    async load() {
      const initial = await request('GET')
      pool.set(key, initial.data)
      version = initial.version
      render()
      if (version && typeof EventSource === 'function')
        flush = followList({ current: () => version, busy: () => busy, refresh })
    },
    onSave(observer) {
      observers.add(observer)
      return () => observers.delete(observer)
    },
    receipt: async (input) => (await request('POST', input, undefined, '/receipt')).data,
    createTodo: command('createTodo', 'POST'),
    createMany: command('createMany', 'POST'),
    restore: command('restore', 'POST'),
    moveAfter: command('moveAfter', 'PATCH'),
    moveToTop: command('moveToTop', 'PATCH'),
    setCompleted: command('setCompleted', 'PATCH'),
    deleteMany: command('deleteMany', 'DELETE'),
    setDueDate: command('setDueDate', 'PATCH'),
    setCompletedMany: command('setCompletedMany', 'PATCH')
  }
}
