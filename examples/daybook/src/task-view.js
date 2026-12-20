import TodoList from './TodoList.morph'
import { calendarDay } from './model.js'

export function due(date, now = new Date()) {
  if (!date) return ''
  if (date === calendarDay(now)) return 'Today'
  if (date === calendarDay(now, 1)) return 'Tomorrow'
  return new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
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

export function taskView(items, now = new Date()) {
  if (!items.length) return detached('<p class="empty">No tasks in this view.</p>')
  return detached(TodoList('render', { items: items.map((item) => rowData(item, now)) }))
}
