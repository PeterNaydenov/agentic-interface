// Read-only snapshots rendered with the app's own row component into a
// detached root. The live screen, selection and stored data stay untouched.
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { TaskItem, due, matches } from '../task-view.jsx'
import taskCss from '../task-list.css?inline'

// Snapshot-only additions, scoped like the shared list styles.
const extra = `
.daybook-tasks { font: 16px/1.5 system-ui, sans-serif; color: #233d35 }
.daybook-tasks h2 { margin: 0; font: 500 26px/1.2 Georgia, serif; letter-spacing: -.6px }
.daybook-tasks .summary { margin: 4px 0 0; font-size: 14px; color: #657369 }
.daybook-tasks .deleting .title { color: #963817; text-decoration: line-through }
.daybook-tasks .warning { margin: 6px 0 0; font-size: 14px; color: #963817; font-weight: 600 }
`
const css = taskCss + extra

function markup(element) {
  const container = document.createElement('div')
  const root = createRoot(container)
  flushSync(() => root.render(element))
  const html = container.innerHTML
  root.unmount()
  return html
}

const line = (item) => '[' + (item.completed ? 'x' : ' ') + '] ' + item.title + (item.dueDate ? ' — ' + due(item.dueDate) : '')

export function renderRow(item) {
  return {
    format: 'html', readOnly: true, css,
    html: markup(<div className="daybook-tasks"><ul aria-label="Task"><TaskItem item={item} snapshot /></ul></div>),
    text: line(item)
  }
}

// rows: records to show in order. heading: list title. all: the full list for totals.
export function renderList({ rows, heading, all, preview }) {
  const done = all.filter((item) => item.completed).length
  const summary = done + ' of ' + all.length + ' completed'
  const warning = preview === 'delete' ? 'Preview only: ' + rows.length + (rows.length === 1 ? ' task' : ' tasks') + ' would be deleted.' : ''
  const html = markup(
    <div className="daybook-tasks">
      <h2>{heading}</h2>
      <p className="summary">{summary}</p>
      {warning && <p className="warning">{warning}</p>}
      {rows.length
        ? <ul aria-label="Tasks">
            {rows.map((item, index) => (
              <TaskItem key={index} item={item} snapshot className={preview === 'delete' ? 'deleting' : undefined} />
            ))}
          </ul>
        : <p className="empty">No tasks in this view.</p>}
    </div>
  )
  const text = [heading + ' (' + summary + ')', warning, ...(rows.length ? rows.map(line) : ['No tasks in this view.'])]
    .filter(Boolean).join('\n')
  return { format: 'html', readOnly: true, html, css, text }
}

export { matches }
