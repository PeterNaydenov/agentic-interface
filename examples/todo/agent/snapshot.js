import TodoSnapshot from './TodoSnapshot.morph'
import { taskView } from '../src/task-view.js'
import hills from '../src/hills.svg?raw'
import listStyles from '../src/task-list.css?inline'
import snapshotStyles from './snapshot.css?inline'

// Only trusted, packaged art and styles enter the stylesheet.
const css = [
  '.daybook-snapshot{--daybook-hills:url("data:image/svg+xml;base64,' + btoa(hills) + '")}',
  listStyles,
  snapshotStyles
].join('\n')

export function snapshot(items, filter, selected) {
  const now = new Date()
  const date = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const scope = selected ? 'selected ' : filter === 'All' ? '' : filter.toLowerCase() + ' '
  const heading = items.length + ' ' + scope + (items.length === 1 ? 'task' : 'tasks')
  const template = document.createElement('template')
  template.innerHTML = TodoSnapshot('render', { heading, date })
  const card = template.content.firstElementChild
  const list = taskView(items, now)
  const lines = [heading]
  for (const row of list.querySelectorAll('li')) {
    row.removeAttribute('data-id')
    const checkbox = row.querySelector('input')
    checkbox.disabled = true
    const due = row.querySelector('.due').textContent
    lines.push(
      (checkbox.checked ? '[x] ' : '[ ] ') +
        row.querySelector('.title').textContent +
        (due ? ' — ' + due : '')
    )
  }
  card.querySelector('.daybook-tasks').append(list)
  return { format: 'html', readOnly: true, html: card.outerHTML, css, text: lines.join('\n') }
}
