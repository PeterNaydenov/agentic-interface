// Reviewed dispatch registry. Each manifest key maps to one function here.
// Writes go through the same save path as the form and checkboxes
// (useTodos().commit), so the server validates them and every open view
// refreshes through the ordinary event stream.
import { flushSync } from 'react-dom'
import { moveAfter, resolveTitles } from '../../server/model.js'
import { matches, renderList, renderRow } from './render.jsx'

export const fail = (code, detail) => Object.assign(new Error(code), { code, detail })
export const fill = (text, values) => text?.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (all, key) =>
  values[key] === undefined ? all : String(values[key]))

// Yield to React without timers, which background tabs throttle.
const tick = () => new Promise((resolve) => {
  const channel = new MessageChannel()
  channel.port1.onmessage = () => { channel.port1.close(); resolve() }
  channel.port2.postMessage(0)
})
export async function until(test, ms = 1000) {
  const end = performance.now() + ms
  for (;;) {
    if (test()) return true
    if (performance.now() > end) return false
    await tick()
  }
}

export const rowOf = (id) => id && document.querySelector('#list li[data-id="' + CSS.escape(id) + '"]')
export const pressedFilter = () =>
  document.querySelector('nav[aria-label="Filter tasks"] [aria-pressed="true"]')?.textContent

const replace = (saved, current) => {
  const byId = new Map([].concat(saved).map((row) => [row.id, row]))
  return current.map((row) => byId.get(row.id) ?? row)
}

function mondayOf(now) {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
  return date
}
const day = (date) => date.toISOString().slice(0, 10)

export function createCommands(ctx) {
  const state = () => ctx.services.current

  async function api(method, path = '', body) {
    let response
    try {
      response = await fetch('/api/todos' + path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
      })
    } catch {
      throw fail(method === 'GET' ? 'resource_unavailable' : 'unknown')
    }
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw fail(data.code || 'storage')
    return data
  }
  const fetchItems = () => api('GET')

  async function commit(method, input, apply, path) {
    if (!state().items) throw fail('busy', 'The list is still loading.')
    try {
      return await state().commit(method, input, apply, path, 'agent')
    } catch (error) {
      throw fail(error.code || 'unknown')
    }
  }

  // The tab shows each affected record as saved, or hides it per its filter.
  function viewMatches(saved, removed = []) {
    const filter = state().filter
    return saved.every((item) => {
      const row = rowOf(item.id)
      if (!matches(item, filter)) return !row
      return row && row.querySelector('input[type=checkbox]').checked === item.completed &&
        row.querySelector('.title').textContent === item.title
    }) && removed.every((id) => !rowOf(id))
  }

  // Saved by the server; verified by a fresh read; visible in this tab.
  async function finish(result, check, input, saved = [], removed = [], extra = {}) {
    const evidence = { saved: true }
    let items
    try {
      items = await fetchItems()
      evidence.verified = checks[check](result, input, items)
    } catch {
      evidence.verified = false
    }
    evidence.visible = await until(() => viewMatches(saved, removed))
    const hidden = saved.filter((item) => !matches(item, state().filter)).map((item) => item.id)
    if (hidden.length) evidence.hiddenByFilter = hidden
    Object.assign(evidence, extra)
    const code = !evidence.verified ? 'state_unverified' : !evidence.visible ? 'display_unverified' : undefined
    return { result, evidence, ...(code && { code, status: code === 'state_unverified' ? 'failed' : 'succeeded' }) }
  }

  function selectFilter(filter) {
    if (state().filter !== filter) flushSync(() => state().setFilter(filter))
    return pressedFilter() === filter
  }

  // Text highlight across task rows in this tab.
  function highlighted() {
    const selection = getSelection()
    if (!selection || selection.isCollapsed || !selection.rangeCount) return []
    return [...document.querySelectorAll('#list li[data-id]')]
      .filter((row) => selection.containsNode(row, true)).map((row) => row.dataset.id)
  }

  // Re-resolve every target before dispatch. Never fall back to all records.
  async function targets(input) {
    if (input.ids) return { ids: input.ids }
    if (input.titles) {
      const ids = resolveTitles(await fetchItems(), input.titles)
      if (ids.includes(null)) throw fail('ambiguous', 'A title matches more than one task. Use saved IDs.')
      if (ids.includes(undefined)) throw fail('missing', 'No task has one of these titles.')
      return { ids, titles: input.titles }
    }
    const reference = ctx.selections.get(input.selection)
    if (!reference || highlighted().join() !== reference.ids.join())
      throw fail('stale_selection', 'The highlight changed. Read todos.context again.')
    return { ids: reference.ids, expected: reference.expected }
  }
  const guard = ({ titles, expected }) => (titles ? { titles } : expected ? { expected } : {})

  const checks = {
    todoSaved: (result, input, items) =>
      items.some((row) => row.id === result.id && row.title === input.title.trim() && !row.completed),
    groupSaved: (result, input, items) => result.ids.every((id) => items.some((row) => row.id === id)),
    stateSaved: (result, input, items) => items.find((row) => row.id === input.id)?.completed === input.completed,
    batchSaved: (result, input, items) =>
      result.ids.every((id) => items.find((row) => row.id === id)?.completed === input.completed),
    dueDateSaved: (result, input, items) =>
      result.ids.every((id) => items.find((row) => row.id === id)?.dueDate === input.dueDate),
    batchDeleted: (result, input, items) => result.deletedIds.every((id) => !items.some((row) => row.id === id)),
    rowsRestored: (result, input, items) => {
      const positions = result.restoredIds.map((id) => items.findIndex((row) => row.id === id))
      return positions.every((at, index) => at >= 0 && (index === 0 || at > positions[index - 1]))
    },
    firstSaved: (result, input, items) => items[0]?.id === result.id,
    orderSaved: (result, input, items) =>
      items.findIndex((row) => row.id === input.id) === items.findIndex((row) => row.id === input.afterId) + 1,
    filterVisible: (result) => pressedFilter() === result.filter,
    // Guided runs: the user's own submission produced the requested state.
    createVisible: (result, input, items) => checks.todoSaved(result, input, items),
    stateVisible: (result, input, items) => checks.stateSaved(result, input, items),
    filterSelected: (result) => pressedFilter() === result.filter
  }

  const direct = {
    async createTodo(input) {
      const saved = await commit('POST', { title: input.title }, (row, current) => [row, ...current])
      return finish(saved, 'todoSaved', input, [saved])
    },
    async createMany(input) {
      const saved = await commit('POST', input, (data, current) => (data.replayed ? current : [...data.rows, ...current]))
      const result = { mutationId: saved.mutationId, ids: saved.ids, replayed: saved.replayed }
      // A replay proves the original commit only, not the current rows.
      if (saved.replayed) return { result, evidence: { saved: true, historical: true } }
      return finish(result, 'groupSaved', input, saved.rows)
    },
    async setCompleted(input) {
      const saved = await commit('PATCH', { id: input.id, completed: input.completed }, replace)
      return finish(saved, 'stateSaved', input, [saved])
    },
    async setCompletedMany(input) {
      const target = await targets(input)
      const saved = await commit('PATCH', { ids: target.ids, completed: input.completed, ...guard(target) }, replace)
      const extra = {}
      if (input.filter) extra.filterSelected = selectFilter(input.filter)
      const result = { ids: saved.map((row) => row.id), items: saved, ...(input.filter && { filter: input.filter }) }
      return finish(result, 'batchSaved', input, saved, [], extra)
    },
    async setDueDate(input) {
      const target = await targets(input)
      const saved = await commit('PATCH', { ids: target.ids, dueDate: input.dueDate, ...guard(target) }, replace)
      return finish({ ids: saved.map((row) => row.id), items: saved }, 'dueDateSaved', input, saved)
    },
    async deleteMany(input) {
      const target = await targets(input)
      const saved = await commit('DELETE', { ids: target.ids, ...guard(target) },
        (data, current) => current.filter((row) => !data.deletedIds.includes(row.id)))
      return finish({ deletedIds: saved.deletedIds, recoveryId: saved.recoveryId }, 'batchDeleted', input, [], saved.deletedIds)
    },
    async restore(input) {
      const saved = await commit('POST', { recoveryId: input.recoveryId }, (data) => data.items)
      const rows = saved.items.filter((row) => saved.restoredIds.includes(row.id))
      return finish({ restoredIds: saved.restoredIds }, 'rowsRestored', input, rows)
    },
    async moveToTop(input) {
      const saved = await commit('PATCH', input, (data, current) => {
        const at = current.findIndex((row) => row.id === data.id)
        if (at <= 0) return current
        const next = current.slice()
        next.unshift(...next.splice(at, 1))
        return next
      }, '/top')
      return finish({ id: saved.id, position: 'top' }, 'firstSaved', input)
    },
    async moveAfter(input) {
      await commit('PATCH', { id: input.id, afterId: input.afterId }, (data, current) => moveAfter(current, input) ?? current)
      return finish({ id: input.id, afterId: input.afterId }, 'orderSaved', input)
    },
    async filter(input) {
      const visible = selectFilter(input.filter)
      return { result: { filter: input.filter }, evidence: { verified: visible, visible }, ...(!visible && { code: 'display_unverified' }) }
    }
  }

  const queries = {
    async items(input) {
      const items = await fetchItems()
      return input.filter ? items.filter((item) => matches(item, input.filter)) : items
    },
    async context() {
      const ids = highlighted()
      const items = new Map((state().items ?? []).map((item) => [item.id, item]))
      const rows = ids.map((id) => items.get(id)).filter(Boolean)
      let reference = null
      if (rows.length >= 1 && rows.length <= 100) {
        const key = rows.map((row) => row.id).join()
        reference = [...ctx.selections].find(([, value]) => value.ids.join() === key)?.[0]
        if (!reference) {
          reference = crypto.randomUUID()
          ctx.selections.set(reference, {
            ids: rows.map((row) => row.id),
            expected: rows.map(({ title, completed, dueDate }) => [title, completed, dueDate])
          })
          if (ctx.selections.size > 20) ctx.selections.delete(ctx.selections.keys().next().value)
        }
      }
      return {
        place: 'places.list',
        filter: state().filter,
        draft: !!state().editing,
        selection: { count: rows.length, reference, ids: rows.map((row) => row.id), titles: rows.map((row) => row.title) }
      }
    },
    async changes(input) {
      const after = input.after ?? 0
      const oldest = ctx.log[0]?.sequence ?? ctx.sequence + 1
      return {
        sequence: ctx.sequence,
        missed: after < oldest - 1 && after < ctx.sequence,
        changes: ctx.log.filter((change) => change.sequence > after)
      }
    },
    receipt: (input) => api('POST', '/receipt', input),
    async countDueThisWeek() {
      const monday = mondayOf(new Date())
      const next = new Date(monday)
      next.setUTCDate(next.getUTCDate() + 7)
      const [from, to] = [day(monday), day(next)]
      const count = (await fetchItems())
        .filter((item) => !item.completed && item.dueDate && item.dueDate >= from && item.dueDate < to).length
      return { count, from, to }
    }
  }

  const views = {
    async renderRow(input) {
      const item = (await fetchItems()).find((row) => row.id === input.id)
      if (!item) throw fail('missing')
      return renderRow(item)
    },
    async renderList(input) {
      if (input.preview && !input.ids && !input.selection) throw fail('invalid', 'A deletion preview needs ids or selection.')
      const all = await fetchItems()
      let rows
      let heading
      if (input.ids || input.selection) {
        const ids = input.ids ?? (await targets(input)).ids
        const byId = new Map(all.map((item) => [item.id, item]))
        if (ids.some((id) => !byId.has(id))) throw fail('missing')
        rows = ids.map((id) => byId.get(id))
        heading = input.preview === 'delete' ? 'Delete these tasks?' : 'Selected tasks'
      } else {
        const filter = input.filter ?? 'All'
        rows = all.filter((item) => matches(item, filter))
        heading = filter === 'All' ? 'My tasks' : 'My tasks · ' + filter
      }
      return renderList({ rows, heading, all, preview: input.preview })
    }
  }

  return { api, fetchItems, viewMatches, checks, direct, queries, views }
}
