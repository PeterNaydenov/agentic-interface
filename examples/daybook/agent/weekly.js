import { calendarDay, exact } from '../src/model.js'

export function weekly(items, now = new Date()) {
  const monday = -((now.getUTCDay() + 6) % 7)
  const start = calendarDay(now, monday)
  const endExclusive = calendarDay(now, monday + 7)
  const count = items.filter(
    (item) => !item.completed && item.dueDate && item.dueDate >= start && item.dueDate < endExclusive
  ).length
  return { count, start, endExclusive, zone: 'UTC', listId: 'personal' }
}

// A host with an existing authorized list can bind just this query.
// It needs no manifest, browser globals, dedicated session or transport.
export function countDueThisWeek(list, input = {}) {
  return exact(input) ? weekly(list.items()) : { status: 'failed', code: 'invalid' }
}
