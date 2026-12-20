import TodoList from './TodoList.morph'
import { calendarDay } from './model.js'

// Create the formatter once. Building one per row dominated large redraws.
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function due(date, now = new Date()) {
  if (!date) return ''
  if (date === calendarDay(now)) return 'Today'
  if (date === calendarDay(now, 1)) return 'Tomorrow'
  return shortDate.format(new Date(date))
}

function rowData(item, now) {
  return { ...item, date: due(item.dueDate, now) }
}

function detached(html) {
  const template = document.createElement('template')
  template.innerHTML = html
  return template.content.firstElementChild
}

// The same named placeholder supplies both live inserts and read-only previews.
export function taskRow(item, now = new Date()) {
  return detached(TodoList('snippets:rows', { items: [rowData(item, now)] }))
}

// Several new rows from one render and one parse, in the given order.
export function taskRows(items, now = new Date()) {
  if (!items.length) return []
  const template = document.createElement('template')
  template.innerHTML = TodoList('snippets:rows', { items: items.map((item) => rowData(item, now)) })
  return [...template.content.children]
}

export function taskView(items, now = new Date()) {
  if (!items.length) return detached('<p class="empty">No tasks in this view.</p>')
  return detached(TodoList('render', { items: items.map((item) => rowData(item, now)) }))
}
