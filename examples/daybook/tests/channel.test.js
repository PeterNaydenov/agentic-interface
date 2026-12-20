import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { WebSocket } from 'ws'
import { call, timedCall } from '../../../skills/use-agentic-interface/scripts/call.mjs'
import { idle, launch, pair } from './browser.js'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const connect = (page) => pair(page)

test('one opt-in tab handles repeated commands and direct saves without a form', async (t) => {
  const { page, url, errors } = await launch(t)
  const requests = []
  const sockets = []
  page.on('request', (req) => requests.push(req.url()))
  page.on('websocket', (ws) => sockets.push(ws.url()))
  await page.goto(url)
  await page.waitForFunction(() => !!window.provideAgent)
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
  assert.equal(sockets.length, 0)
  assert(!requests.some((url) => /channel-|runtime-|manifest-/.test(url)))
  assert(await page.locator('#channel').isHidden())
  assert.equal((await call(url, null, 'connect')).status, 'waiting_for_user')
  await button(page, 'Cancel').click()
  await idle(page)
  assert.equal(sockets.length, 0)
  assert(!requests.some((url) => /channel-|runtime-|manifest-/.test(url)))
  await connect(page)
  const cli = async (...args) => {
    const { stdout } = await promisify(execFile)(process.execPath, [
      '../../skills/use-agentic-interface/scripts/call.mjs', url, ...args
    ])
    return JSON.parse(stdout)
  }
  const { value: { tab }, timing: setup } = await cli('["overview"]', '--timing')
  assert(tab)
  for (const key of ['processMs', 'roundTripMs', 'approvalMs', 'connectMs', 'bridgeMs', 'browserMs'])
    assert(Number.isFinite(setup[key]) && setup[key] >= 0, key)
  assert.equal((await cli('["overview"]', tab)).tab, tab)
  const invoke = (...args) => call(url, tab, ...args)
  assert.equal((await invoke('overview')).app, 'daybook')
  assert.equal((await invoke('describe', 'todos.create')).availability, 'ready')
  assert.equal((await invoke('constructor')).code, 'unsupported_method')
  const other = await page.context().newPage()
  await other.goto(url)
  await idle(other)
  // A second request reuses the approved tab and prompts nowhere.
  assert.equal((await call(url, null, 'connect')).tab, tab)
  assert.equal(await other.getByRole('dialog').count(), 0)
  await page.bringToFront()
  const pick = (filter) => invoke('run', 'todos.filter', { filter }, 'direct')
  assert.equal((await pick('Open')).status, 'succeeded')
  assert.equal(await page.getByRole('checkbox').count(), 5)
  assert.equal(await other.getByRole('checkbox').count(), 7)
  const title = 'Go to training'
  await page.evaluate(() => {
    window.editorChanges = 0
    new MutationObserver(() => window.editorChanges++).observe(document.querySelector('#editor'), { childList: true })
  })
  const { value: task, timing } = await timedCall(url, tab, 'run', 'todos.create', { title }, 'direct')
  for (const key of ['operationMs', 'apiMs', 'serverMs', 'stateMs', 'domMs', 'waitMs', 'browserMs'])
    assert(Number.isFinite(timing[key]) && timing[key] >= 0, key)
  assert(timing.roundTripMs >= timing.bridgeMs)
  assert.match(await page.locator('#connection summary').textContent(), /todos.create/)
  assert.doesNotMatch(await page.locator('#connection').textContent(), /Go to training/)
  assert.equal(task.status, 'succeeded')
  assert(task.evidence.saved && task.evidence.verified)
  assert.equal(await page.evaluate(() => window.editorChanges), 0)
  assert.equal(await page.getByRole('checkbox', { name: title }).count(), 1)
  assert.equal((await invoke('read', 'todos.items', { filter: 'Open' }))[0].id, task.result.id)
  const compact = await invoke('render', 'views.todoRow', { id: task.result.id })
  assert.equal(compact.text, '[ ] Go to training')
  assert.doesNotMatch(compact.html, /<header|data-id=/)
  assert.doesNotMatch(compact.css, /data:image/)
  assert(!requests.some((url) => url.includes('snapshot-')))
  assert.equal((await invoke('overview')).filter, 'Open')
  assert.equal((await pick('All')).status, 'succeeded')
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal(sockets.length, 1)
  assert.equal(requests.filter((url) => url.includes('manifest-')).length, 1)
  await button(page, 'Disconnect this tab').click()
  await idle(page)
  await assert.rejects(invoke('overview'), { code: 'ENOENT' })
  await connect(other)
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal((await pick('Completed')).code, 'wrong_tab')
  assert.equal((await call(url, null, 'overview')).filter, 'All')
  await button(other, 'Revoke agent access').click()
  await idle(other)
  await assert.rejects(invoke('overview'), { code: 'ENOENT' })
  assert.deepEqual(errors, [])
})

test('local approval is independent of the 30-minute browser API grant', async (t) => {
  const { page, url } = await launch(t)
  await page.clock.install()
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  page.once('dialog', (dialog) => dialog.accept())
  await page.evaluate(async () => { window.browserAgent = await window.provideAgent() })
  await page.clock.fastForward(31 * 60000)
  assert.equal(await page.evaluate(async () => (await window.browserAgent.overview()).code), 'closed')
  assert.equal((await call(url, tab, 'overview')).app, 'daybook')
  await button(page, 'Revoke agent access').click()
  await idle(page)
})

test('same tab survives reload, rejects foreign origins and respects close', async (t) => {
  const { page, url } = await launch(t)
  await page.goto(url)
  const foreign = new WebSocket(new URL('/__agent/tab', url.replace('http:', 'ws:')), {
    origin: 'https://other.invalid'
  })
  await new Promise((resolve, reject) => {
    foreign.once('open', () => reject(Error('Unexpected connection')))
    foreign.once('error', resolve)
  })
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  await page.reload()
  await page.getByText('Agent connected', { exact: true }).waitFor()
  assert.equal((await call(url, tab, 'overview')).tab, tab)
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal((await call(url, tab, 'close')).status, 'closed')
  await idle(page)
  await page.reload()
  await idle(page)
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
})

test('disconnect during a save reports uncertainty without resubmitting', async (t) => {
  const { page, url } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  let writes = 0
  const started = Promise.withResolvers()
  const resume = Promise.withResolvers()
  await page.route('**/api/todos', async (route) => {
    writes++
    const response = await route.fetch()
    started.resolve()
    await resume.promise
    await route.fulfill({ response })
  })
  const title = 'Only once'
  const result = call(url, tab, 'run', 'todos.create', { title }, 'direct')
  await started.promise
  await button(page, 'Disconnect this tab').click()
  assert.equal((await result).status, 'unknown')
  resume.resolve()
  await page.getByRole('checkbox', { name: title }).waitFor()
  assert.equal(writes, 1)
  await assert.rejects(call(url, tab, 'overview'), { code: 'ENOENT' })
})

test('dev agent requests approval in the visible tab and only approval opens the bridge', async (t) => {
  const { page, url, errors } = await launch(t, { dev: true })
  const requests = []
  page.on('request', (req) => requests.push(req.url()))
  await page.goto(url)
  await page.waitForFunction(() => !!window.provideAgent)
  await page.setViewportSize({ width: 360, height: 640 })
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert(await page.locator('header #channel').isHidden())
  const invite = () => call(url, null, 'connect')
  assert.equal((await invite()).status, 'waiting_for_user')
  await page.getByRole('dialog').waitFor()
  assert(await page.evaluate(() => document.querySelector('#invite').scrollWidth <= innerWidth))
  assert(!requests.some((r) => /agent\/(channel|runtime|manifest)/.test(r)))
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
  assert.equal((await invite()).status, 'waiting_for_user')
  await button(page, 'Allow connection').click()
  await page.getByText('Agent connected', { exact: true }).waitFor()
  const info = await invite()
  assert.equal(info.app, 'daybook')
  assert.equal((await invite()).tab, info.tab)
  await page.reload()
  const restored = await call(url, info.tab, 'overview')
  assert.equal(restored.tab, info.tab)
  await page.getByText('Agent connected', { exact: true }).waitFor()
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.equal(await page.getByRole('dialog').count(), 0)
  await button(page, 'Disconnect this tab').click()
  await idle(page)
  assert.deepEqual(errors, [])
})

test('one direct batch saves three changes and shows only the final list', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const rows = await call(url, tab, 'read', 'todos.items', {})
  const titles = rows.slice(1, 4).map((item) => item.title)
  const ids = rows.slice(1, 4).map((item) => item.id)
  const writes = []
  page.on('request', (req) => {
    if (req.method() === 'PATCH') writes.push(req.postDataJSON())
  })
  await button(page, 'New todo').click()
  await page.getByLabel('Title').fill('Keep my draft')
  // One update pass: every DOM change of the batch lands in a single
  // observer callback, with no intermediate list in between.
  await page.evaluate(() => {
    window.renders = 0
    new MutationObserver(() => window.renders++)
      .observe(document.querySelector('#list'), { childList: true, subtree: true })
  })
  const { value, timing } = await timedCall(url, tab, 'run', 'todos.setCompletedMany',
    { titles, completed: true, filter: 'Completed' }, 'direct')
  assert.equal(value.status, 'succeeded')
  assert.deepEqual(value.result, { ids, completed: true, filter: 'Completed' })
  assert.deepEqual(value.evidence, { saved: true, verified: true, visible: true })
  assert(timing.apiMs >= 0 && timing.waitMs >= 0)
  assert.deepEqual(writes, [{ ids, completed: true, titles }])
  assert.equal(await page.evaluate(() => window.renders), 1)
  assert.equal(await page.getByLabel('Title').inputValue(), 'Keep my draft')
  assert.equal(await page.locator('#progress').textContent(), '5 of 7 completed')
  assert.deepEqual(await page.locator('#list .title').allTextContents(),
    [...titles, ...rows.slice(-2).map((item) => item.title)])
  await page.reload()
  await page.waitForFunction(() => !!window.provideAgent)
  assert.equal(await page.locator('#list input:checked').count(), 5)
  assert.deepEqual(errors, [])
})

test('slow batch returns a pending receipt and completes once without overriding manual navigation', async (t) => {
  const { page, url } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  const ids = (await invoke('read', 'todos.items', {})).slice(0, 3).map((row) => row.id)
  const release = Promise.withResolvers()
  let writes = 0
  await page.route('**/api/todos', async (route) => {
    writes++
    await release.promise
    await route.continue()
  })
  const input = { ids, completed: true, filter: 'Completed' }
  const task = await invoke('run', 'todos.setCompletedMany', input, 'direct')
  assert.equal(task.status, 'pending')
  assert.equal((await invoke('run', 'todos.setCompletedMany', input, 'direct')).code, 'busy')
  await button(page, 'Open').click()
  release.resolve()
  await page.waitForFunction(() => document.querySelector('#progress').textContent === '5 of 7 completed')
  const receipt = await invoke('status', task.requestId)
  assert.equal(receipt.code, 'display_unverified')
  assert.deepEqual(receipt.evidence, { saved: true, verified: true, visible: false })
  assert.equal((await invoke('overview')).filter, 'Open')
  assert.equal(writes, 1)
})

test('batch delete removes only exact targets, saves a recovery copy and preserves the tab', async (t) => {
  const { readFileSync } = await import('node:fs')
  const { page, url, errors } = await launch(t)
  const file = process.env.TODO_DATA
  await page.goto(url)
  await connect(page)
  const { tab, entries } = await call(url, null, 'overview')
  assert(entries.find((entry) => entry.id === 'todos.deleteMany').direct.input.properties.ids)
  const invoke = (...args) => call(url, tab, ...args)
  const remove = (selection) => invoke('run', 'todos.deleteMany', selection, 'direct')
  const rows = await invoke('read', 'todos.items', {})
  const ids = rows.slice(0, 5).map((row) => row.id)
  let writes = 0
  page.on('request', (req) => { if (req.method() === 'DELETE') writes++ })
  assert.equal((await remove({ titles: [rows[0].title] })).code, 'ambiguous')
  assert.equal((await remove({ ids: [...ids, 'gone'] })).code, 'missing')
  for (const bad of [{ ids: [] }, { ids: [ids[0], ids[0]] }, { ids, titles: ['a'] }, { id: ids[0] }])
    assert.equal((await remove(bad)).code, 'invalid')
  assert.equal(writes, 0)
  await button(page, 'New todo').click()
  await page.getByLabel('Title').fill('Still here')
  const sibling = await page.locator('#list li').last().elementHandle()
  const receipt = await remove({ ids })
  assert.equal(receipt.status, 'succeeded')
  assert.deepEqual(receipt.evidence, { saved: true, verified: true, visible: true })
  assert.deepEqual(receipt.result.deletedIds, ids)
  assert.equal(writes, 1)
  const persisted = JSON.parse(readFileSync(file))
  assert.deepEqual(persisted.removed[receipt.result.recoveryId].rows,
    rows.slice(0, 5).map((item, index) => ({ index, item })))
  assert.deepEqual(persisted.items, rows.slice(5))
  assert.deepEqual(await invoke('read', 'todos.items', {}), rows.slice(5))
  assert.equal(await page.locator('#progress').textContent(), '2 of 2 completed')
  assert(await sibling.evaluate((node) => node.isConnected))
  assert.equal(await page.getByLabel('Title').inputValue(), 'Still here')
  assert.equal((await remove({ ids })).code, 'missing')
  assert.equal(writes, 1)
  assert.equal((await remove({ titles: rows.slice(5).map((row) => row.title) })).status, 'succeeded')
  assert.equal(await page.locator('#list .empty').count(), 1)
  assert.deepEqual(errors, [])
})

test('moveAfter moves the same row in either direction and persists order across reloads', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab, entries } = await call(url, null, 'overview')
  assert(entries.find((entry) => entry.id === 'todos.moveAfter').direct.input.properties.afterId)
  const invoke = (...args) => call(url, tab, ...args)
  const read = () => invoke('read', 'todos.items', {})
  const move = (id, afterId) => invoke('run', 'todos.moveAfter', { id, afterId }, 'direct')
  const visible = () => page.locator('#list li').evaluateAll((rows) => rows.map((row) => row.dataset.id))
  const original = await read()
  const ids = original.map((row) => row.id)
  const row = await page.locator('#list li').first().elementHandle()
  let writes = 0
  page.on('request', (req) => { if (req.method() === 'PATCH') writes++ })
  assert.equal((await move(ids[0], ids[0])).code, 'invalid')
  assert.equal((await move(ids[0], 'gone')).code, 'missing')
  assert.equal((await move('gone', ids[0])).code, 'missing')
  assert.equal(writes, 0)
  await button(page, 'New todo').click()
  await page.getByLabel('Title').fill('Keep this draft')
  const receipt = await move(ids[0], ids[5])
  assert.equal(receipt.status, 'succeeded')
  assert.deepEqual(receipt.evidence, { saved: true, verified: true, visible: true })
  assert.equal(writes, 1)
  assert.deepEqual(await read(), [...original.slice(1, 6), original[0], original[6]])
  assert.deepEqual(await visible(), [...ids.slice(1, 6), ids[0], ids[6]])
  assert(await row.evaluate((node) => node.isConnected))
  assert.equal(await page.getByLabel('Title').inputValue(), 'Keep this draft')
  assert.equal((await move(ids[0], ids[5])).status, 'succeeded')
  await button(page, 'Cancel').click()
  await button(page, 'Open').click()
  assert.equal((await move(ids[0], ids[1])).status, 'succeeded')
  assert.deepEqual(await visible(), [ids[1], ids[0], ...ids.slice(2, 5)])
  assert.equal((await move(ids[0], ids[6])).status, 'succeeded')
  assert.deepEqual(await visible(), [...ids.slice(1, 5), ids[0]])
  await page.reload()
  await page.waitForFunction(() => !!window.provideAgent)
  assert.deepEqual(await visible(), [...ids.slice(1), ids[0]])
  assert.deepEqual(errors, [])
})

test('one deadline save updates six labels in place and preserves other fields', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  const read = () => invoke('read', 'todos.items', {})
  const set = (input) => invoke('run', 'todos.setDueDate', input, 'direct')
  const initial = await read()
  const ids = initial.slice(0, 6).map((item) => item.id)
  const row = await page.locator('#list li').first().elementHandle()
  let patches = 0
  page.on('request', (req) => { if (req.method() === 'PATCH') patches++ })
  for (const dueDate of ['2026-02-29', '2026-13-01', '2026-12-18T12:00Z', '', 0])
    assert.equal((await set({ ids, dueDate })).code, 'invalid')
  const dueDate = '2032-02-29'
  assert.equal((await set({ titles: [initial[0].title], dueDate })).code, 'ambiguous')
  assert.equal((await set({ ids, dueDate, completed: true })).code, 'invalid')
  assert.equal((await set({ ids: [...ids, 'missing'], dueDate })).code, 'missing')
  assert.equal(patches, 0)
  const receipt = await set({ ids, dueDate })
  assert.equal(receipt.status, 'succeeded')
  assert.deepEqual(receipt.result, { ids, dueDate })
  assert(receipt.evidence.saved && receipt.evidence.verified)
  assert.equal(patches, 1)
  assert(await row.evaluate((node) => node.isConnected))
  const expected = initial.map((item, i) => i < 6 ? { ...item, dueDate } : item)
  assert.deepEqual(await read(), expected)
  assert.deepEqual((await page.locator('#list .due').allTextContents()).slice(0, 6), Array(6).fill('Feb 29'))
  assert.equal((await set({ titles: [initial[1].title], dueDate: null })).status, 'succeeded')
  expected[1].dueDate = null
  assert.deepEqual(await read(), expected)
  await page.reload()
  await page.waitForFunction(() => !!window.provideAgent)
  assert.equal(await page.locator('#list .due').first().textContent(), 'Feb 29')
  assert.equal(await page.locator('#list .due').nth(1).textContent(), '')
  assert.deepEqual(errors, [])
})

test('temporary transport loss preserves the pin and draft and never replays a save', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.addInitScript(() => {
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args)
        if (this.url.endsWith('/__agent/tab')) window.transport = this
      }
    }
  })
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  await button(page, 'New todo').click()
  await page.getByLabel('Title').fill('Stay here')
  const sent = Promise.withResolvers()
  const resume = Promise.withResolvers()
  let writes = 0
  await page.route('**/api/todos', async (route) => {
    writes++
    const response = await route.fetch()
    sent.resolve()
    await resume.promise
    await route.fulfill({ response })
  })
  const save = invoke('run', 'todos.create', { title: 'Save once' }, 'direct')
  await sent.promise
  await page.evaluate(() => window.transport.close(4010))
  assert.equal((await save).status, 'unknown')
  const read = invoke('overview')
  resume.resolve()
  assert.equal((await read).tab, tab)
  await page.getByText('Agent connected', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('Title').inputValue(), 'Stay here')
  await page.getByRole('checkbox', { name: 'Save once' }).waitFor()
  assert.equal(writes, 1)
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.evaluate(() => window.transport.close(4010))
  await button(page, 'Disconnect this tab').click()
  await idle(page)
  await page.reload()
  await idle(page)
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
  assert.deepEqual(errors, [])
})

test('a copied tab and a fresh visit cannot resume a closed connection', async (t) => {
  const { page, url } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const popup = page.waitForEvent('popup')
  await page.evaluate(() => { window.open(location.href) })
  const other = await popup
  await idle(other)
  await page.close()
  await other.reload()
  await idle(other)
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
  await connect(other)
  assert.equal((await call(url, tab, 'run', 'todos.filter', { filter: 'Open' }, 'direct')).code, 'wrong_tab')
  assert.equal((await call(url, null, 'overview')).filter, 'All')
  await button(other, 'Revoke agent access').click()
  await other.reload()
  await idle(other)
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
})

test('leaving the app clears the pin even after back navigation and reload', async (t) => {
  const { page, url } = await launch(t)
  await page.goto(url)
  await connect(page)
  await page.goto('about:blank')
  await page.goBack()
  await page.waitForFunction(() => !!window.provideAgent)
  await page.reload()
  await page.waitForFunction(() => !!window.provideAgent)
  await idle(page)
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
})

// Serve the first manifest with different text, as a tab opened before an
// app update would hold. The server publishes the current revision.
async function outdatedOnce(page) {
  await page.route('**/manifest*.json', async (route) => {
    const response = await route.fetch()
    const manifest = await response.json()
    manifest.summary += ' Earlier wording.'
    await route.fulfill({ response, json: manifest })
  }, { times: 1 })
}

test('an outdated tab reloads itself once and keeps its approved link', async (t) => {
  const { page, url, errors } = await launch(t)
  const current = (await (await fetch(new URL('/.well-known/agentic-interface.json', url))).json()).revision
  await page.goto(url)
  await outdatedOnce(page)
  await page.waitForFunction(() => !!window.provideAgent)
  assert.equal((await call(url, null, 'connect')).status, 'waiting_for_user')
  const reloaded = page.waitForEvent('load')
  await button(page, 'Allow connection').click()
  await reloaded
  await page.getByText('Agent connected', { exact: true }).waitFor()
  const info = await call(url, null, 'overview')
  assert.equal(info.revision, current)
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal((await call(url, info.tab, 'run', 'todos.filter', { filter: 'Open' }, 'direct')).status, 'succeeded')
  assert.deepEqual(errors, [])
})

test('an outdated tab with a draft keeps the draft and asks the user to reload', async (t) => {
  const { page, url } = await launch(t)
  await page.goto(url)
  await page.waitForFunction(() => !!window.provideAgent)
  await outdatedOnce(page)
  await button(page, 'New todo').click()
  await page.getByLabel('Title').fill('Unsaved idea')
  assert.equal((await call(url, null, 'connect')).status, 'waiting_for_user')
  await button(page, 'Allow connection').click()
  await page.getByText('Save or cancel your draft, then reload this tab.', { exact: false }).waitFor()
  assert.equal(await page.getByLabel('Title').inputValue(), 'Unsaved idea')
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
  await button(page, 'Cancel').click()
  await page.reload()
  await page.getByText('Agent connected', { exact: true }).waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal((await call(url, null, 'overview')).app, 'daybook')
})

test('a tab that is still outdated after one reload stops instead of looping', async (t) => {
  const { page, url } = await launch(t)
  await page.goto(url)
  await page.route('**/manifest*.json', async (route) => {
    const response = await route.fetch()
    const manifest = await response.json()
    manifest.summary += ' Always earlier.'
    await route.fulfill({ response, json: manifest })
  })
  let loads = 0
  page.on('load', () => loads++)
  await page.waitForFunction(() => !!window.provideAgent)
  assert.equal((await call(url, null, 'connect')).status, 'waiting_for_user')
  await button(page, 'Allow connection').click()
  await page.getByText('Daybook was updated. Reload this tab to reconnect.', { exact: true }).waitFor()
  assert.equal(loads, 1)
  await assert.rejects(call(url, null, 'overview'), { code: 'ENOENT' })
})

test('a change made in the page between agent requests is visible through the change counter', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab, sequence: start } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  const rows = await invoke('read', 'todos.items', { filter: 'Open' })
  const first = await invoke('run', 'todos.setCompleted', { id: rows[0].id, completed: true }, 'direct')
  assert.equal(first.status, 'succeeded')
  assert.equal(first.sequence, start + 1)
  // The user completes another task in the page. Nothing is sent to the agent.
  await page.getByRole('checkbox', { name: rows[1].title }).first().check()
  await page.waitForFunction(() => !document.querySelector('#list input:disabled'))
  const second = await invoke('run', 'todos.setCompleted', { id: rows[2].id, completed: true }, 'direct')
  assert.equal(second.sequence, first.sequence + 2)
  assert.equal((await invoke('status', second.requestId)).sequence, second.sequence)
  const { events } = await invoke('read', 'todos.changes', { after: first.sequence })
  assert.deepEqual(events.map(({ source, ids }) => [source, ids]),
    [['ui', [rows[1].id]], ['agent', [rows[2].id]]])
  assert.equal((await invoke('overview')).sequence, second.sequence)
  assert.deepEqual(errors, [])
})

test('a waiting reconnect runs at once when the tab becomes visible again', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.addInitScript(() => {
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args)
        if (this.url.endsWith('/__agent/tab')) window.transport = this
      }
    }
  })
  await page.clock.install()
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  // Freeze timers, as a browser nearly does in a background tab.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
  await page.evaluate(() => window.transport.close(4010))
  await page.getByText('Reconnecting…', { exact: true }).waitFor()
  await new Promise((resolve) => setTimeout(resolve, 600))
  assert.equal(await page.locator('#agent-status').textContent(), 'Reconnecting…')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.getByText('Agent connected', { exact: true }).waitFor()
  assert.equal((await call(url, tab, 'overview')).tab, tab)
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.deepEqual(errors, [])
})

// The ring must surround the control the user should use next.
async function highlighted(page) {
  return page.evaluate(() => {
    const ring = document.querySelectorAll('[data-agentic-guide=ring]')
    const callout = document.querySelector('[data-agentic-guide=callout]')
    if (ring.length !== 1 || !callout) return { count: ring.length }
    const box = ring[0].getBoundingClientRect()
    const target = [...document.querySelectorAll('[aria-describedby]')]
      .find((node) => node.getAttribute('aria-describedby').split(' ').includes(callout.id))
    const inner = target?.getBoundingClientRect()
    return {
      count: 1, text: callout.textContent, role: callout.getAttribute('role'),
      surrounds: !!inner && box.left <= inner.left && box.top <= inner.top &&
        box.right >= inner.right && box.bottom >= inner.bottom,
      target: target && (target.id || target.textContent.trim() || target.closest('li')?.dataset.id)
    }
  })
}

test('a guide highlights the real control for each step and clears when done', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  assert.equal((await highlighted(page)).count, 0)
  const walk = await invoke('run', 'todos.filter', { filter: 'Completed' }, 'guided')
  assert.equal(walk.status, 'waiting_for_user')
  assert.deepEqual(walk.step.target, { control: 'list.filter', role: 'button', name: 'Completed' })
  assert.equal(walk.step.shown, true)
  assert.deepEqual(await highlighted(page),
    { count: 1, text: 'Click Completed to show those tasks.', role: 'status', surrounds: true, target: 'Completed' })
  await button(page, 'Completed').click()
  assert.equal((await invoke('status', walk.requestId)).status, 'succeeded')
  assert.equal((await highlighted(page)).count, 0)
  assert.equal(await page.locator('[aria-describedby*="agentic-guide"]').count(), 0)

  const create = await invoke('run', 'todos.create', { title: 'Buy coffee' }, 'guided')
  assert.equal(create.step.target.name, 'All')
  await button(page, 'All').click()
  assert.equal((await highlighted(page)).target, 'new')
  await button(page, 'New todo').click()
  assert.deepEqual(await highlighted(page),
    { count: 1, text: 'Type “Buy coffee” in Title.', role: 'status', surrounds: true, target: 'title' })
  await page.getByLabel('Title').fill('Buy coffee')
  assert.equal((await highlighted(page)).target, 'Save')
  assert.equal((await invoke('status', create.requestId)).step.target.name, 'Save')
  await button(page, 'Save').click()
  await page.getByRole('checkbox', { name: 'Buy coffee' }).waitFor()
  const saved = await invoke('status', create.requestId)
  assert.equal(saved.status, 'succeeded')
  // The guide ends by pointing at the new task in the list.
  assert.deepEqual(await highlighted(page),
    { count: 1, text: 'Here is “Buy coffee” in your list.', role: 'status', surrounds: true, target: saved.result.id })
  await page.keyboard.press('Escape')
  assert.equal((await highlighted(page)).count, 0)
  assert.deepEqual(errors, [])
})

// Wait for a guided request to leave `pending` while the app demonstrates.
async function settle(invoke, requestId, until = (s) => s.status !== 'pending') {
  for (let i = 0; i < 80; i++) {
    const state = await invoke('status', requestId)
    if (until(state)) return state
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw Error('Guide did not settle')
}

test('a demonstration moves a visible pointer and operates the real controls to create a task', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  await button(page, 'Completed').click()
  let posts = 0
  page.on('request', (req) => { if (req.method() === 'POST' && req.url().endsWith('/api/todos')) posts++ })
  const pointerSeen = page.waitForSelector('[data-agentic-guide=cursor]')
  // Record whether a border ever appears. The pointer alone guides the eye.
  await page.evaluate(() => {
    window.rings = 0
    new MutationObserver(() => { window.rings += document.querySelectorAll('[data-agentic-guide=ring]').length })
      .observe(document.body, { childList: true })
  })
  const demo = await invoke('run', 'todos.create', { title: 'Buy coffee' }, 'guided', { actor: 'app' })
  assert(['pending', 'succeeded'].includes(demo.status))
  await pointerSeen
  const done = await settle(invoke, demo.requestId)
  assert.equal(done.status, 'succeeded')
  assert.deepEqual(done.evidence, { saved: true, verified: true, visible: true })
  assert.equal(posts, 1)
  // It went through the real interface: All, the form and Save.
  assert.equal(await page.locator('nav [aria-pressed=true]').textContent(), 'All')
  assert.equal(await page.locator('#editor form').count(), 0)
  assert.equal(await page.getByRole('checkbox', { name: 'Buy coffee' }).count(), 1)
  assert.equal(await page.evaluate(() => window.rings), 0)
  // The pointer glides to the new task and rests there with its caption.
  const caption = page.locator('[data-agentic-guide=caption]')
  await page.waitForFunction(() => document.querySelector('[data-agentic-guide=caption]')?.textContent ===
    'Here is “Buy coffee” in your list.')
  // Wait until the pointer has settled, then check where it rests. The form
  // above the list closes after the save, so the row moves up meanwhile.
  await new Promise((resolve) => setTimeout(resolve, 1500))
  const rest = await page.evaluate((id) => {
    const tip = document.querySelector('[data-agentic-guide=cursor]').getBoundingClientRect()
    const rows = [...document.querySelectorAll('#list li')]
    const under = rows.find((row) => {
      const box = row.getBoundingClientRect()
      return tip.top >= box.top && tip.top <= box.bottom
    })
    return { under: under?.dataset.id, first: rows[0].dataset.id, formOpen: !!document.querySelector('#editor form') }
  }, done.result.id)
  assert.deepEqual(rest, { under: done.result.id, first: done.result.id, formOpen: false })
  assert.equal(await caption.getAttribute('role'), 'status')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('[data-agentic-guide=cursor]').count(), 0)
  assert.equal((await invoke('run', 'todos.filter', { filter: 'Open' }, 'direct', { actor: 'app' })).code, 'invalid')
  assert.deepEqual(errors, [])
})

test('the user takes over a demonstration by touching the page and finishes the step', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  const demo = await invoke('run', 'todos.create', { title: 'Pack lunch' }, 'guided', { actor: 'app' })
  // Wait until the app has opened the form, then the user starts typing.
  await page.getByLabel('Title').waitFor()
  await page.getByLabel('Title').click()
  const mine = await settle(invoke, demo.requestId, (s) => s.status === 'waiting_for_user')
  assert.equal(mine.step.actor, 'user')
  assert.equal(await page.locator('[data-agentic-guide=cursor]').count(), 0)
  await page.getByLabel('Title').fill('Pack lunch')
  assert.equal((await invoke('status', demo.requestId)).step.target.name, 'Save')
  await button(page, 'Save').click()
  assert.equal((await settle(invoke, demo.requestId)).status, 'succeeded')
  assert.deepEqual(errors, [])
})

test('consecutive demonstrations reuse one resting pointer, which fades out afterwards', async (t) => {
  const { page, url } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  const first = await invoke('run', 'todos.filter', { filter: 'Completed' }, 'guided', { actor: 'app' })
  assert.equal((await settle(invoke, first.requestId)).status, 'succeeded')
  // It stays over the last control instead of disappearing.
  const mark = await page.evaluate(() => {
    const cursor = document.querySelector('[data-agentic-guide=cursor]')
    cursor.dataset.mark = 'same'
    return cursor.style.opacity
  })
  assert.equal(mark, '1')
  const second = await invoke('run', 'todos.filter', { filter: 'All' }, 'guided', { actor: 'app' })
  assert.equal((await settle(invoke, second.requestId)).status, 'succeeded')
  assert.equal(await page.locator('[data-agentic-guide=cursor][data-mark=same]').count(), 1)
  assert.equal(await page.locator('[data-agentic-guide=caption]').textContent(), 'Click All to show those tasks.')
  await page.locator('[data-agentic-guide=cursor]').waitFor({ state: 'detached', timeout: 7000 })
})

test('a demonstration of a filter clicks the real button and respects reduced motion', async (t) => {
  const { page, url } = await launch(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  const demo = await invoke('run', 'todos.filter', { filter: 'Completed' }, 'guided', { actor: 'app' })
  const done = await settle(invoke, demo.requestId)
  assert.equal(done.status, 'succeeded')
  assert.equal(await page.locator('nav [aria-pressed=true]').textContent(), 'Completed')
  assert.equal(await page.getByRole('checkbox').count(), 2)
})

test('point highlights one declared control without acting and clears on use', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await connect(page)
  const { tab } = await call(url, null, 'overview')
  const invoke = (...args) => call(url, tab, ...args)
  const place = await invoke('describe', 'places.list')
  assert(place.controls.some((control) => control.id === 'list.new'))
  const before = await invoke('read', 'todos.items', {})
  const shown = await invoke('point', 'list.new')
  assert.deepEqual(shown, { status: 'succeeded', id: 'list.new',
    target: { control: 'list.new', role: 'button', name: 'New todo' }, evidence: { visible: true } })
  assert.equal((await highlighted(page)).text, 'Opens the form for a new task. Shortcut: N.')
  await button(page, 'New todo').click()
  assert.equal((await highlighted(page)).count, 0)
  await button(page, 'Cancel').click()

  // An item control is found only inside that record's row, even for repeated titles.
  const duplicate = before.find((row) => before.filter((other) => other.title === row.title).length > 1)
  assert((await invoke('point', 'list.complete', { id: duplicate.id, text: 'This one' })).status, 'succeeded')
  assert.deepEqual(await highlighted(page),
    { count: 1, text: 'This one', role: 'status', surrounds: true, target: duplicate.id })
  await page.keyboard.press('Escape')
  assert.equal((await highlighted(page)).count, 0)

  assert.equal((await invoke('point', 'list.filter', { filter: 'Open' })).target.name, 'Open')
  assert.equal((await invoke('point', 'list.title')).code, 'not_visible')
  assert.equal((await invoke('point', 'list.filter')).code, 'invalid')
  assert.equal((await invoke('point', 'list.filter', { filter: 'Open', extra: 'x' })).code, 'invalid')
  assert.equal((await invoke('point', 'list.complete', { id: 'gone' })).code, 'missing')
  assert.equal((await invoke('point', 'todos.create')).code, 'unknown_control')
  assert.deepEqual(await invoke('read', 'todos.items', {}), before)
  assert.deepEqual(errors, [])
})
