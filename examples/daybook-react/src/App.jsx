import { useEffect, useRef, useState } from 'react'
import { useTodos } from './todos.js'
import { TaskItem, matches } from './task-view.jsx'
import { useAgentHost } from './agent/host.js'
import mark from './mark.svg'

const FILTERS = ['All', 'Open', 'Completed']
const today = new Date().toLocaleDateString('en-US', {
  weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC'
})

function message(error) {
  return ['unknown', 'reconcile'].includes(error.code)
    ? 'Save uncertain. Reload and check your list before trying again.'
    : 'Could not save this task. Check your list and try again.'
}

function TaskRow({ item, setCompleted, onError }) {
  const [pending, setPending] = useState()
  async function change(event) {
    const completed = event.target.checked
    setPending(completed)
    try {
      await setCompleted(item.id, completed)
      onError('')
    } catch (error) {
      onError(message(error))
    } finally {
      setPending(undefined)
    }
  }
  return <TaskItem item={item} checked={pending ?? item.completed}
    disabled={pending !== undefined} onChange={change} />
}

function TaskForm({ createTodo, onClose, onError }) {
  const [saving, setSaving] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const title = event.target.elements.title.value
    setSaving(true)
    try {
      await createTodo(title)
      onError('')
      onClose(true)
    } catch (error) {
      setSaving(false)
      onError(message(error))
    }
  }
  return (
    <form onSubmit={submit}>
      <label htmlFor="title">Title</label>
      <input id="title" type="text" name="title" required pattern=".*\S.*" autoComplete="off"
        placeholder="What needs doing?" autoFocus disabled={saving} />
      <button type="button" id="cancel" disabled={saving} onClick={() => onClose()}>Cancel</button>
      <button className="primary" disabled={saving}>Save</button>
    </form>
  )
}

export function App() {
  const watch = useRef()
  const { items, failed, createTodo, setCompleted, commit } = useTodos(watch)
  const [filter, setFilter] = useState('All')
  const [editing, setEditing] = useState(false)
  const [alert, setAlert] = useState('')
  // The optional agent integration reads the current state through this ref
  // and renders nothing until an agent is approved or asks for approval.
  const services = useRef({})
  Object.assign(services.current, { items, filter, setFilter, editing, commit })
  const agent = useAgentHost(watch, services)
  const add = useRef()
  const closing = useRef(false)

  function close(force) {
    // Keep the form while a save is in flight.
    if (!force && document.getElementById('title')?.disabled) return
    closing.current = true
    setEditing(false)
  }

  useEffect(() => {
    if (!editing && closing.current) {
      closing.current = false
      add.current?.focus()
    }
  }, [editing])

  useEffect(() => {
    function onKey(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (editing) {
        if (event.key === 'Escape') close()
      } else if (event.key.toLowerCase() === 'n' && items && !event.target.closest?.('input, textarea')) {
        event.preventDefault()
        setEditing(true)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [editing, items])

  const done = items?.reduce((count, item) => count + Number(item.completed), 0) ?? 0
  const visible = items?.filter((item) => matches(item, filter))

  return (
    <main>
      <header>
        <div>
          <div className="brand"><img src={mark} alt="" width="32" height="32" />Daybook</div>
          <time>{today}</time>
        </div>
        {agent}
      </header>
      <section className="banner" aria-label="Task progress">
        <h1>My tasks</h1>
        <div id="progress">{items ? done + ' of ' + items.length + ' completed' : ''}</div>
        <progress aria-label="Completed tasks" value={done} max={items?.length || 1} />
      </section>
      <section aria-label="Personal list">
        <div className="toolbar">
          <nav aria-label="Filter tasks">
            {FILTERS.map((name) => (
              <button key={name} aria-pressed={name === filter} onClick={() => setFilter(name)}>{name}</button>
            ))}
          </nav>
          <button id="new" className="primary" ref={add} disabled={!items || editing}
            onClick={() => setEditing(true)}>
            <span aria-hidden="true">＋</span>New todo
          </button>
        </div>
        <div id="editor">
          {editing && <TaskForm createTodo={createTodo} onClose={close} onError={setAlert} />}
        </div>
        <div role="alert">{failed ? 'Could not load your list. Reload to try again.' : alert}</div>
        <div id="list" className="daybook-tasks" aria-live="polite">
          {visible && (visible.length
            ? <ul aria-label="Tasks">
                {visible.map((item) => (
                  <TaskRow key={item.id} item={item} setCompleted={setCompleted} onError={setAlert} />
                ))}
              </ul>
            : <p className="empty">No tasks in this view.</p>)}
        </div>
      </section>
      <footer>
        <span><kbd>N</kbd> New todo</span>
        <span>Personal list</span>
      </footer>
    </main>
  )
}
