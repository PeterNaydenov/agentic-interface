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

export function calendarDay(now, delta = 0) {
  const date = new Date(now)
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

export function filtered(items, filter) {
  if (filter === 'All') return items
  return items.filter((item) => item.completed === (filter === 'Completed'))
}
