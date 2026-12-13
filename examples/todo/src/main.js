import { shortcuts, pluginKey } from '@peter.naydenov/shortcuts'
import TodoList from './TodoList.morph'
import TodoRow from './TodoRow.morph'
import TodoForm from './TodoForm.morph'
import { calendarDay, filtered } from './model.js'
import { createList } from './list.js'

const element = (selector) => document.querySelector(selector)
const editor = element('#editor')
const add = element('#new')
const alert = element('[role=alert]')
const nav = element('nav')
const list = createList(render)
const keys = shortcuts()
const filter = () => nav.querySelector('[aria-pressed=true]').textContent
const now = new Date()
element('time').textContent = now.toLocaleDateString('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC'
})

function due(date) {
  if (!date) return ''
  if (date === calendarDay(now)) return 'Today'
  if (date === calendarDay(now, 1)) return 'Tomorrow'
  return new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function render() {
  const items = list.items()
  const done = items.filter((item) => item.completed).length
  element('#progress').textContent = done + ' of ' + items.length + ' completed'
  element('progress').max = items.length || 1
  element('progress').value = done
  const rows = filtered(items, filter()).map((item) =>
    TodoRow('render', {
      ...item,
      date: due(item.dueDate)
    })
  )
  element('#list').innerHTML = rows.length
    ? TodoList('render', {})
    : '<p class="empty">No tasks in this view.</p>'
  if (rows.length) element('#list ul').innerHTML = rows.join('')
}

function openEditor() {
  if (add.disabled) return
  editor.innerHTML = TodoForm('render', {})
  add.disabled = true
  keys.changeContext('editor')
  element('#title').focus()
  element('#cancel').onclick = () => closeEditor()
  element('form').onsubmit = async (event) => {
    event.preventDefault()
    const form = event.target
    const input = { title: form.elements.title.value }
    for (const control of form.elements) control.disabled = true
    const pending = list.createTodo(input)
    form.dispatchEvent(new CustomEvent('saving', { bubbles: true, detail: { input, pending } }))
    try {
      await pending
      form.elements.title.disabled = false
      alert.textContent = ''
      closeEditor()
    } catch (error) {
      for (const control of form.elements) control.disabled = false
      showError(error)
    }
  }
}

function showError(error) {
  alert.textContent = ['unknown', 'reconcile'].includes(error.code)
    ? 'Save uncertain. Reload and check your list before trying again.'
    : 'Could not save this task. Check your list and try again.'
}

function closeEditor() {
  if (element('#title')?.disabled) return
  editor.replaceChildren()
  add.disabled = false
  keys.changeContext('list')
  add.focus()
}

keys.enablePlugin(pluginKey)
keys.load({ list: { 'key: n': openEditor }, editor: { 'key: esc': closeEditor } })
add.onclick = openEditor
nav.onclick = ({ target }) => {
  if (!target.matches('button') || !list.items()) return
  for (const button of nav.children) button.setAttribute('aria-pressed', button === target)
  render()
}
element('#list').onchange = async ({ target }) => {
  const id = target.closest('li').dataset.id
  const input = { id, completed: target.checked }
  target.disabled = true
  const pending = list.setCompleted(input)
  target.dispatchEvent(new CustomEvent('saving', { bubbles: true, detail: { input, pending } }))
  try {
    await pending
    alert.textContent = ''
  } catch (error) {
    render()
    showError(error)
  }
}

try {
  await list.load()
  add.disabled = false
  keys.changeContext('list')
} catch {
  alert.textContent = 'Could not load your list. Reload to try again.'
}

// The only agent entry point on the normal page.
let session
window.provideAgent = () => {
  if (!list.items()) return Promise.reject(new Error('list_unavailable'))
  if (!session) {
    if (
      !window.confirm(
        'Allow an agent to read and change this personal list until you close the session or leave the page?'
      )
    ) {
      return Promise.reject(new Error('access_denied'))
    }
    const release = () => {
      session = undefined
    }
    session = import('../agent/runtime.js')
      .then((module) => module.connect(list, filter, release))
      .catch((error) => {
        release()
        throw error
      })
  }
  return session
}
