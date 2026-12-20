import TodoSnapshot from './TodoSnapshot.morph'
import { taskView } from '../src/task-view.js'
import hills from '../src/hills.svg?raw'
import headerStyles from './snapshot.css?inline'
import { readOnlyRow, rowStyles } from './row.js'

// Only trusted, packaged art and styles enter the stylesheet.
const css = [
  '.daybook-snapshot{--daybook-hills:url("data:image/svg+xml;base64,' + btoa(hills) + '")}',
  rowStyles,
  headerStyles
].join('\n')

export function snapshot(items, filter, selected, deleting = false) {
  const now = new Date()
  const date = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const scope = selected ? 'selected ' : filter === 'All' ? '' : filter.toLowerCase() + ' '
  const heading = (deleting ? 'Deletion preview · ' : '') + items.length + ' ' + scope + (items.length === 1 ? 'task' : 'tasks')
  const template = document.createElement('template')
  template.innerHTML = TodoSnapshot('render', { heading, date })
  const card = template.content.firstElementChild
  const list = taskView(items, now)
  const lines = [heading, ...Array.from(list.querySelectorAll('li'), readOnlyRow)]
  card.querySelector('.daybook-tasks').append(list)
  return { format: 'html', readOnly: true, html: card.outerHTML, css, text: lines.join('\n') }
}
