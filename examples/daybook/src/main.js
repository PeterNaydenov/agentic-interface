import { installProvisioner } from './provision.js'
import { shortcuts, pluginKey } from '@peter.naydenov/shortcuts'
import { due, taskRow, taskRows, taskView } from './task-view.js'
import TodoForm from './TodoForm.morph'
import { filtered, matchesFilter } from './model.js'
import { createList } from './list.js'

const element = (selector) => document.querySelector(selector)
const editor = element('#editor')
const add = element('#new')
const alert = element('[role=alert]')
const nav = element('nav')
const list = createList(render)
const keys = shortcuts()
const filter = {
  current: () => nav.querySelector('[aria-pressed=true]').textContent,
  select(name) {
    const target = [...nav.children].find((button) => button.textContent === name)
    const items = list.items()
    if (!target || !items || name === filter.current()) return
    // Keep the rows both views share. Only the difference is rendered.
    reconcileRows(filtered(items, name))
    for (const button of nav.children) button.setAttribute('aria-pressed', button === target)
  }
}
const now = new Date()
element('time').textContent = now.toLocaleDateString('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC'
})

function render(changed, destination) {
  const items = list.items()
  if (changed?.afterId || changed?.position === 'top') {
    const visible = filtered(items, filter.current())
    const position = visible.findIndex((item) => item.id === changed.id)
    if (position < 0) return
    const rows = element('#list ul')
    const row = rows?.querySelector('li[data-id="' + CSS.escape(changed.id) + '"]')
    if (!row) return renderRows(items, filter.current())
    const next = visible[position + 1]
    const before = next ? rows.querySelector('li[data-id="' + CSS.escape(next.id) + '"]') : null
    if (row.nextElementSibling === before) return
    if (rows.moveBefore) rows.moveBefore(row, before)
    else rows.insertBefore(row, before)
    return
  }
  const done = items.reduce((count, item) => count + Number(item.completed), 0)
  element('#progress').textContent = done + ' of ' + items.length + ' completed'
  element('progress').max = items.length || 1
  element('progress').value = done
  const name = filter.current()
  if (destination && destination !== name) return filter.select(destination)
  if (!changed) return renderRows(items, name)
  if (changed.sync) return reconcileRows(filtered(items, name))
  if (changed.rows) {
    if (name === 'Completed') return
    const rows = element('#list ul')
    if (!rows) return renderRows(items, name)
    // A batch of new tasks is one render, not one per task.
    rows.prepend(...taskRows(changed.rows))
    return
  }
  if (changed.deletedIds) {
    const removed = new Set(changed.deletedIds)
    const rows = element('#list ul')
    if (!rows) return
    for (const row of [...rows.children]) if (removed.has(row.dataset.id)) row.remove()
    if (!rows.childElementCount) renderRows(items, name)
    return
  }
  if (Array.isArray(changed)) {
    // Apply inserts in list order so each new row has its final position.
    const ids = new Set(changed.map((row) => row.id))
    for (const item of items) if (ids.has(item.id)) updateRow(item, items, name)
  } else updateRow(changed, items, name)
}

function updateRow(changed, items, name) {
  const rows = element('#list ul')
  const matches = matchesFilter(changed, name)
  if (!rows) {
    if (matches) renderRows(items, name)
    return
  }
  const row = rows.querySelector('li[data-id="' + CSS.escape(changed.id) + '"]')
  if (!matches) {
    row?.remove()
    if (!rows.childElementCount) renderRows(items, name)
  } else if (row) {
    // Keep the focused control and update only the fields that changed.
    const label = row.querySelector('.due')
    const date = due(changed.dueDate)
    if (label.textContent !== date) label.textContent = date
    const checkbox = row.querySelector('input')
    checkbox.checked = changed.completed
    checkbox.disabled = false
  } else {
    // A task can enter the current filter anywhere in the saved list.
    let index = 0
    for (const item of items) {
      if (item.id === changed.id) break
      if (matchesFilter(item, name)) index++
    }
    rows.insertBefore(taskRow(changed), rows.children[index] ?? null)
  }
}

// Reconcile by ID so an unrelated update preserves focus and text selection.
// Existing rows are reused, missing rows are rendered together in one pass.
function reconcileRows(visible) {
  const rows = element('#list ul')
  if (!rows || !visible.length) {
    element('#list').replaceChildren(taskView(visible))
    return
  }
  const byId = new Map([...rows.children].map((row) => [row.dataset.id, row]))
  const wanted = new Set(visible.map((item) => item.id))
  for (const [id, row] of byId) {
    if (!wanted.has(id)) {
      row.remove()
      byId.delete(id)
    }
  }
  const fresh = new Set(taskRows(visible.filter((item) => !byId.has(item.id))))
  for (const row of fresh) byId.set(row.dataset.id, row)
  let next = rows.firstElementChild
  for (const item of visible) {
    const row = byId.get(item.id)
    if (!fresh.has(row)) {
      const title = row.querySelector('.title')
      if (title.textContent !== item.title) title.textContent = item.title
      const label = row.querySelector('.due')
      const date = due(item.dueDate)
      if (label.textContent !== date) label.textContent = date
      row.querySelector('input').checked = item.completed
    }
    if (row === next) {
      next = row.nextElementSibling
      continue
    }
    if (row.isConnected && rows.moveBefore) rows.moveBefore(row, next)
    else rows.insertBefore(row, next)
  }
}

function renderRows(items, name) {
  element('#list').replaceChildren(taskView(filtered(items, name)))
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
  if (target.matches('button')) filter.select(target.textContent)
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
    target.checked = !input.completed
    target.disabled = false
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

installProvisioner(list, filter, element('#revoke'))
