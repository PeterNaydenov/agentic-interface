import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { calendarDay, expectedValues, moveAfter, resolveTitles, validators } from './src/model.js'

function seed(now) {
  const monday = -((now.getUTCDay() + 6) % 7)
  return [
    ['Pick up coffee beans', 0],
    ['Send the project brief', 0],
    ['Book train tickets', 1],
    ['Plan the weekend hike', monday + 7],
    ['Water the plants', null],
    ['Pick up coffee beans', monday - 1, true],
    ['Organize desk', 0, true]
  ].map(([title, day, completed = false]) => ({
    id: randomUUID(),
    listId: 'personal',
    title,
    completed,
    dueDate: day === null ? null : calendarDay(now, day)
  }))
}

function task(title) {
  return { id: randomUUID(), listId: 'personal', title: title.trim(), completed: false, dueDate: null }
}

const digest = (values) => createHash('sha256').update(JSON.stringify(values)).digest('hex')
const order = (items) => digest(items.map((item) => item.id))

// Local, single-list fixture. Only the server chooses IDs and list membership.
function problem(status, code) {
  return Object.assign(new Error(code), { status, code })
}

export function createDaybook(file) {
  const instance = randomUUID()
  const listeners = new Set()
  let revision = 0
  const version = () => instance + '/' + revision

  // Read legacy lists without a migration step. A single rename commits rows,
  // receipt keys and undo data together. The public GET still returns rows only.
  function load() {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(data) ? { items: data, receipts: {}, removed: {} } : data
  }

  function persist(data) {
    for (const [key, undo] of Object.entries(data.removed)) {
      if (undo.expiresAt <= Date.now()) delete data.removed[key]
    }
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file + '.tmp', JSON.stringify(data), { mode: 0o600, flush: true })
    renameSync(file + '.tmp', file)
    revision++
    for (const listener of listeners) {
      // A broken subscriber cannot turn a committed write into a failed save.
      try { listener(version()) } catch { listeners.delete(listener) }
    }
  }
  if (!existsSync(file)) persist({ items: seed(new Date()), receipts: {}, removed: {} })

  // One writer per store. Validation and atomic replacement run without an await.
  function execute(name, input) {
    if (!Object.hasOwn(validators, name) || !validators[name](input)) throw problem(400, 'invalid')
    const data = load()
    const { items, receipts, removed } = data
    if (name === 'receipt') {
      const { mutationId } = input
      const receipt = receipts[mutationId]
      return receipt ? { status: 'committed', mutationId, ids: receipt.ids }
        : { status: 'unknown', mutationId }
    }
    if (name === 'moveToTop') {
      const id = input.id ?? resolveTitles(items, [input.title])[0]
      if (id === null) throw problem(409, 'ambiguous')
      const index = items.findIndex((row) => row.id === id)
      if (index < 0) throw problem(404, 'missing')
      if (index > 0) {
        items.unshift(...items.splice(index, 1))
        persist(data)
      }
      return { id, position: 'top' }
    }
    if (name === 'moveAfter') {
      const next = moveAfter(items, input)
      if (!next) throw problem(404, 'missing')
      if (next !== items) persist({ ...data, items: next })
      return input
    }
    if (name === 'createMany') {
      const { mutationId } = input
      const titles = input.titles.map((title) => title.trim())
      const hash = digest(['personal', 'createMany', titles])
      const prior = receipts[mutationId]
      if (prior) {
        if (prior.hash !== hash) throw problem(409, 'mutation_conflict')
        return { mutationId, ids: prior.ids, replayed: true }
      }
      const rows = titles.map(task)
      const ids = rows.map((row) => row.id)
      items.unshift(...rows)
      receipts[mutationId] = { hash, ids }
      persist(data)
      return { mutationId, ids, rows, replayed: false }
    }
    if (name === 'restore') {
      const undo = removed[input.recoveryId]
      if (!undo || undo.expiresAt <= Date.now()) throw problem(404, 'restore_unavailable')
      if (order(items) !== undo.remainingOrder) throw problem(409, 'restore_conflict')
      for (const { index, item } of undo.rows) items.splice(index, 0, item)
      delete removed[input.recoveryId]
      persist(data)
      return { restoredIds: undo.rows.map(({ item }) => item.id), items }
    }
    const batch = !!input.ids
    let item
    if (name === 'createTodo') {
      item = task(input.title)
      items.unshift(item)
    } else {
      const ids = batch ? input.ids : [input.id]
      const byId = new Map(items.map((row) => [row.id, row]))
      const targets = ids.map((id) => byId.get(id))
      if (targets.includes(undefined)) throw problem(404, 'missing')
      if (input.titles && resolveTitles(items, input.titles).some((id, i) => id !== ids[i]))
        throw problem(409, 'stale_selection')
      if (input.expected && JSON.stringify(input.expected) !== JSON.stringify(targets.map(expectedValues)))
        throw problem(409, 'stale_selection')
      if (name === 'deleteMany') {
        const deleting = new Set(ids)
        const recoveryId = randomUUID()
        data.items = items.filter((item) => !deleting.has(item.id))
        removed[recoveryId] = {
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
          remainingOrder: order(data.items),
          rows: items.flatMap((item, index) => deleting.has(item.id) ? [{ index, item }] : [])
        }
        persist(data)
        return { deletedIds: ids, recoveryId }
      }
      const field = Object.hasOwn(input, 'dueDate') ? 'dueDate' : 'completed'
      for (const row of targets) row[field] = input[field]
      item = batch ? targets : targets[0]
    }
    persist(data)
    return item
  }

  const app = {
    items: () => load().items,
    execute,
    version,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async provideAgent(options) {
      // A computed specifier keeps the Node session and its manifest out of
      // Vite's config bundle, so editing agent resources never restarts dev.
      const { connectApplication } = await import(new URL('./node/session.js', import.meta.url).href)
      return connectApplication(app, options)
    }
  }
  return app
}
