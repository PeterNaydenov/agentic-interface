export function exact(input, ...keys) {
  return (
    !!input &&
    typeof input === 'object' &&
    !Array.isArray(input) &&
    Object.keys(input).length === keys.length &&
    keys.every((key) => Object.hasOwn(input, key))
  )
}

export function validTitle(input) {
  return exact(input, 'title') && typeof input.title === 'string' && !!input.title.trim()
}

export function validChange(input) {
  return (
    exact(input, 'id', 'completed') &&
    typeof input.id === 'string' &&
    typeof input.completed === 'boolean'
  )
}

export function validTargets(values) {
  return Array.isArray(values) && values.length > 0 && values.length <= 100 &&
    new Set(values).size === values.length &&
    Array.from(values).every((value) => typeof value === 'string' && value.trim())
}

export function validMove(input) {
  return exact(input, 'id', 'afterId') && validTargets([input.id, input.afterId])
}

// Work in saved list order even when a filter hides one of the rows.
export function moveAfter(items, { id, afterId }) {
  const from = items.findIndex((item) => item.id === id)
  const anchor = items.findIndex((item) => item.id === afterId)
  if (from < 0 || anchor < 0 || from === anchor) return null
  if (from === anchor + 1) return items
  const next = items.slice()
  next.splice(from, 1)
  next.splice(from < anchor ? anchor : anchor + 1, 0, items[from])
  return next
}

export function validDueDate(value) {
  if (value === null) return true
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && calendarDay(date) === value
}

export function validBatch(input, method = 'PATCH') {
  const fields = ['ids']
  if (input && Object.hasOwn(input, 'expected')) {
    if (!Array.isArray(input.expected) || input.expected.length !== input.ids?.length ||
        !input.expected.every((row) => Array.isArray(row) && row.length === 3 &&
          validTitle({ title: row[0] }) && typeof row[1] === 'boolean' && validDueDate(row[2]))) return false
    fields.push('expected')
  }
  if (method === 'PATCH') {
    if (input && Object.hasOwn(input, 'dueDate')) {
      if (!validDueDate(input.dueDate)) return false
      fields.push('dueDate')
    } else {
      if (typeof input?.completed !== 'boolean') return false
      fields.push('completed')
    }
  } else if (method !== 'DELETE') return false
  return (exact(input, ...fields) ||
    (exact(input, ...fields, 'titles') && validTargets(input.titles) &&
      input.titles.length === input.ids?.length)) &&
    validTargets(input.ids)
}

// Exact titles are a convenience only. Never choose between duplicate names.
export function resolveTitles(items, titles) {
  const index = new Map()
  for (const { title, id } of items) index.set(title, index.has(title) ? null : id)
  return titles.map((title) => index.get(title))
}

export function calendarDay(now, delta = 0) {
  const date = new Date(now)
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

export function matchesFilter(item, filter) {
  return filter === 'All' || item.completed === (filter === 'Completed')
}

export function filtered(items, filter) {
  if (filter === 'All') return items
  return items.filter((item) => matchesFilter(item, filter))
}

export function validKey(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
}

export function validCreation(input) {
  return exact(input, 'mutationId', 'titles') && validKey(input.mutationId) &&
    Array.isArray(input.titles) && input.titles.length > 0 && input.titles.length <= 100 &&
    Array.from(input.titles).every((title) => validTitle({ title }))
}

export const validReceipt = (input) => exact(input, 'mutationId') && validKey(input.mutationId)
export const validRestore = (input) => exact(input, 'recoveryId') && validKey(input.recoveryId)

// Compare only the targeted records, in selection order.
export const expectedValues = ({ title, completed, dueDate }) => [title, completed, dueDate]

export function validTop(input) {
  return (exact(input, 'id') && validTargets([input.id])) || validTitle(input)
}

// Both adapters use these checks before invoking the shared application.
export const validators = {
  createTodo: validTitle,
  createMany: validCreation,
  restore: validRestore,
  receipt: validReceipt,
  moveAfter: validMove,
  moveToTop: validTop,
  setCompleted: validChange,
  deleteMany: (input) => validBatch(input, 'DELETE'),
  setDueDate: (input) => validBatch(input) && 'dueDate' in input,
  setCompletedMany: (input) => validBatch(input) && 'completed' in input
}
