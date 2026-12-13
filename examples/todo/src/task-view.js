import TodoList from './TodoList.morph'
import TodoRow from './TodoRow.morph'
import { calendarDay } from './model.js'

function due(date, now) {
  if (!date) return ''
  if (date === calendarDay(now)) return 'Today'
  if (date === calendarDay(now, 1)) return 'Tomorrow'
  return new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

// Render into a detached fragment. Only the caller decides where it belongs.
export function taskView(items, now = new Date()) {
  const template = document.createElement('template')
  template.innerHTML = items.length
    ? TodoList('render', {})
    : '<p class="empty">No tasks in this view.</p>'
  const list = template.content.firstElementChild
  if (items.length) {
    list.innerHTML = items
      .map((item) => TodoRow('render', { ...item, date: due(item.dueDate, now) }))
      .join('')
  }
  return list
}
