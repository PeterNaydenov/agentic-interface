import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { call } from '../../../skills/use-agentic-interface/scripts/call.mjs'
import { launch, pair } from './browser.js'

async function open(t) {
  const { page, url, errors } = await launch(t)
  t.after(() => assert.deepEqual(errors, []))
  await page.goto(url)
  await pair(page, url)
  const connected = page.getByText('Agent connected', { exact: true })
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  const read = (name, input = {}) => invoke('read', 'todos.' + name, input)
  const run = (name, input) => invoke('run', 'todos.' + name, input, 'direct')
  const reload = async () => {
    await page.reload()
    await connected.waitFor()
    assert.equal((await invoke('overview')).tab, tab)
  }
  return { page, url, read, run, invoke, reload }
}

const titles = ['Step 1', 'Step 2', 'Step 3', 'Go to training', 'Step 4', 'Step 5']
const database = () => JSON.parse(readFileSync(process.env.TODO_DATA, 'utf8'))

test('ordered creation makes one save and one insert, keeps a draft and rejects key conflicts', async (t) => {
  const { page, read, run, reload } = await open(t)
  const initial = await read('items')
  // Simulate the original array-only file, including its identity and order.
  writeFileSync(process.env.TODO_DATA, JSON.stringify(initial))
  const mutationId = randomUUID()
  let writes = 0
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().endsWith('/api/todos')) writes++
  })
  await page.getByRole('button', { name: 'New todo' }).click()
  await page.getByLabel('Title').fill('Private draft')
  await page.evaluate(() => {
    window.inserts = 0
    new MutationObserver((changes) => window.inserts += changes.length)
      .observe(document.querySelector('#list ul'), { childList: true })
  })
  for (const invalid of [[], ['ok', '  '], Array(101).fill('test'), [42]]) {
    assert.equal((await run('createMany', { mutationId, titles: invalid })).code, 'invalid')
  }
  assert.equal(writes, 0)
  assert.deepEqual(await read('receipt', { mutationId }), { status: 'unknown', mutationId })
  const response = await run('createMany', { mutationId, titles })
  assert.equal(response.status, 'succeeded')
  assert(response.evidence.verified && response.evidence.visible)
  const { ids } = response.result
  assert.equal(new Set(ids).size, titles.length)
  assert.equal(writes, 1)
  assert.equal(await page.evaluate(() => window.inserts), 1)
  assert.equal(await page.getByLabel('Title').inputValue(), 'Private draft')
  assert.deepEqual((await page.locator('#list .title').allTextContents()).slice(0, 6), titles)
  assert.deepEqual(database().items.slice(6), initial)
  const duplicate = await run('createMany', { mutationId, titles: titles.map((title) => ' ' + title) })
  assert.deepEqual(duplicate.result, { mutationId, ids, replayed: true })
  assert.equal((await run('createMany', { mutationId, titles: ['different'] })).code, 'mutation_conflict')
  assert.equal((await read('changes')).events.length, 1)
  await reload()
  assert.deepEqual((await read('items')).map((row) => row.id), [...ids, ...initial.map((row) => row.id)])
})

test('lost creation reply is resolved after reload using the original receipt, without another write', async (t) => {
  const { page, read, run, reload } = await open(t)
  await run('create', { title: 'Step 3' })
  const initial = await read('items')
  const mutationId = randomUUID()
  let committed
  let writes = 0
  await page.route('**/api/todos', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    writes++
    const response = await route.fetch()
    committed = await response.json()
    await route.abort()
  })
  const response = await run('createMany', { mutationId, titles })
  assert.equal(response.status, 'unknown')
  assert.equal((await run('create', { title: 'blocked' })).code, 'reconcile')
  await reload()
  assert.deepEqual(await read('receipt', { mutationId }),
    { status: 'committed', mutationId, ids: committed.ids })
  const rows = await read('items')
  assert.deepEqual(rows.slice(0, 6).map(({ id }) => id), committed.ids)
  assert.deepEqual(rows.slice(6), initial)
  assert.equal(writes, 1)
})

async function highlight(page, count) {
  await page.evaluate((count) => {
    const titles = document.querySelectorAll('#list .title')
    const selection = window.getSelection()
    selection.removeAllRanges()
    if (!count) return
    const range = document.createRange()
    range.setStart(titles[0].firstChild, 0)
    range.setEnd(titles[count - 1].firstChild, titles[count - 1].textContent.length)
    selection.addRange(range)
  }, count)
}

test('live context, preview and change history are scoped to one session and exclude draft text', async (t) => {
  const { page, read, run, invoke, reload } = await open(t)
  const rows = await read('items')
  await page.getByRole('button', { name: 'New todo' }).click()
  await page.getByLabel('Title').fill('Private draft')
  await highlight(page, 2)
  const context = await read('context')
  const { selection } = context
  assert(selection)
  assert.equal(context.selectedCount, 2)
  assert.equal(context.hasDraft, true)
  assert(!JSON.stringify(context).includes('Private'))
  const card = await invoke('render', 'views.todoList', { selection, preview: 'delete' })
  assert(card.text.includes('Deletion preview') && card.text.includes(rows[1].title))
  assert(!card.text.includes(rows[2].title))
  assert.deepEqual(await read('items'), rows)
  await highlight(page, 1)
  assert.equal((await run('deleteMany', { selection })).code, 'stale_selection')
  assert.equal((await invoke('render', 'views.todoList', { selection })).code, 'stale_selection')
  const next = await read('context')
  const done = await run('setCompletedMany', { selection: next.selection, completed: true })
  assert.deepEqual(done.result.ids, [rows[0].id])
  assert.equal((await run('deleteMany', { selection: next.selection })).code, 'stale_selection')
  await page.locator('#list input').nth(1).click()
  await page.waitForFunction(() => !document.querySelectorAll('#list input')[1].disabled)
  const changes = await read('changes')
  assert.deepEqual(changes.events, [
    { sequence: 1, source: 'agent', command: 'setCompletedMany', ids: [rows[0].id] },
    { sequence: 2, source: 'ui', command: 'setCompleted', ids: [rows[1].id] }
  ])
  assert.deepEqual((await read('changes', { after: 1 })).events, changes.events.slice(1))
  assert.equal((await read('changes', { after: -1 })).code, 'invalid')
  await reload()
  assert.deepEqual(await read('changes'), { sequence: 0, events: [], missed: false })
  await highlight(page, 2)
  assert.equal((await run('deleteMany', { selection })).code, 'stale_selection')
})

test('a concurrent edit to a selected record blocks a batch, an unrelated edit does not', async (t) => {
  const { page, read, run, url } = await open(t)
  const sibling = await page.context().newPage()
  await sibling.goto(url)
  const toggle = async (index) => {
    const checkbox = sibling.locator('#list input').nth(index)
    await checkbox.click()
    await sibling.waitForFunction((i) => !document.querySelectorAll('#list input')[i].disabled, index)
  }
  await highlight(page, 2)
  const first = await read('context')
  await toggle(3)
  assert.equal((await run('setDueDate', { selection: first.selection, dueDate: '2026-12-15' })).status, 'succeeded')
  const next = await read('context')
  await toggle(0)
  const before = database()
  assert.equal((await run('deleteMany', { selection: next.selection })).code, 'stale_selection')
  assert.deepEqual(database(), before)
})

test('restore survives reload, preserves later edits and rejects duplicate, expired and conflicting undo', async (t) => {
  const { read, run, reload } = await open(t)
  const rows = await read('items')
  const ids = [rows[3].id, rows[1].id]
  const remove = async () => (await run('deleteMany', { ids })).result.recoveryId
  const recoveryId = await remove()
  await reload()
  await run('setCompleted', { id: rows[0].id, completed: true })
  const restored = await run('restore', { recoveryId })
  assert.deepEqual(restored.result.restoredIds, ids.toReversed())
  assert.equal((await run('restore', { recoveryId })).code, 'restore_unavailable')
  rows[0].completed = true
  assert.deepEqual(await read('items'), rows)
  const second = await remove()
  await run('create', { title: 'Newer work' })
  assert.equal((await run('restore', { recoveryId: second })).code, 'restore_conflict')
  const state = database()
  state.removed[second].expiresAt = Date.now() - 1
  writeFileSync(process.env.TODO_DATA, JSON.stringify(state))
  assert.equal((await run('restore', { recoveryId: second })).code, 'restore_unavailable')
  await run('create', { title: 'Keep both' })
  assert.deepEqual(database().removed, {})
  assert.equal((await read('items'))[1].title, 'Newer work')
})

test('bounded contract lookup preserves order and avoids loading unrelated guides', async (t) => {
  const { page, invoke } = await open(t)
  const requests = []
  page.on('request', (req) => requests.push(req.url()))
  const ids = ['todos.restore', 'models.todo', 'todos.receipt']
  const result = await invoke('describe', ids)
  assert.deepEqual(result.map((entry) => entry.id), ids)
  assert.equal(result[0].availability, 'ready')
  const { describeLimit } = await invoke('overview')
  assert.equal((await invoke('describe', Array.from({ length: describeLimit + 1 },
    (_, i) => String(i)))).code, 'invalid')
  assert.equal((await invoke('describe', ['guides.createTodo', 'no.such.id'])).code, 'unknown_id')
  assert.equal((await invoke('describe', [])).code, 'invalid')
  assert(!requests.some((url) => /create-|api\/todos/.test(url)))
})

test('change history is bounded and reports gaps without returning record content', async () => {
  const { trackContext } = await import('../agent/context.js')
  let record
  const context = trackContext({
    onSave(callback) {
      record = callback
      return () => { record = undefined }
    }
  })
  for (let i = 0; i < 53; i++)
    record({ source: 'ui', command: 'createTodo', ids: [String(i)], title: 'Private' })
  const history = context.changes(0)
  assert.equal(history.events.length, 50)
  assert(history.missed)
  assert.equal(history.events[0].sequence, 4)
  assert(!JSON.stringify(history).includes('Private'))
  assert(!context.changes(3).missed)
  assert.equal(context.changes(52).events.length, 1)
  context.close()
  assert.equal(record, undefined)
  assert.deepEqual(context.changes(0).events, [])
})
