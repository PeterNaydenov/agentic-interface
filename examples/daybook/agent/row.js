import { taskRow } from '../src/task-view.js'
import listStyles from '../src/task-list.css?inline'
import compactStyles from './row.css?inline'

export const rowStyles = listStyles + '\n' + compactStyles

// Use only detached nodes. Keep live task IDs and interactive controls out of chat.
export function readOnlyRow(row) {
  row.removeAttribute('data-id')
  const checkbox = row.querySelector('input')
  checkbox.disabled = true
  const due = row.querySelector('.due').textContent
  return (checkbox.checked ? '[x] ' : '[ ] ') +
    row.querySelector('.title').textContent + (due ? ' — ' + due : '')
}

export function rowSnapshot(item) {
  const row = taskRow(item)
  const text = readOnlyRow(row)
  const html = '<div class="daybook-snapshot"><div class="daybook-tasks"><ul>' +
    row.outerHTML + '</ul></div></div>'
  return { format: 'html', readOnly: true, html, css: rowStyles, text }
}
