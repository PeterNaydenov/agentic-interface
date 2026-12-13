import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { launch } from './browser.js'

async function open(t) {
  const { page, errors, url } = await launch(t)
  const requests = []
  page.on('request', (req) => requests.push(req.method() + ' ' + new URL(req.url()).pathname))
  t.after(() => assert.deepEqual(errors, []))
  await page.goto(url)
  await page.waitForFunction(() => !!window.provideAgent)
  const connect = async () => {
    page.once('dialog', (dialog) => dialog.accept())
    return page.evaluate(async () => {
      const [a, b] = await Promise.all([window.provideAgent(), window.provideAgent()])
      window.client = a
      return a === b
    })
  }
  const call = (name, ...args) =>
    page.evaluate(([key, args]) => window.client[key](...args), [name, args])
  const finish = async ({ requestId }) => {
    assert(requestId)
    const deadline = Date.now() + 4000
    while (Date.now() < deadline) {
      const current = await call('status', requestId)
      if (current.status !== 'pending') return current
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    assert.fail('Request remained pending: ' + requestId)
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  return { page, requests, connect, call, finish, button }
}

test('ordinary production use, denied access, concurrent activation and teardown', async (t) => {
  const { page, requests, connect, call, button } = await open(t)
  const assets = 'examples/todo/dist/assets/'
  for (const f of readdirSync(assets).filter((f) => /^(index|model)-.*js$/.test(f))) {
    assert.doesNotMatch(
      readFileSync(assets + f, 'utf8'),
      /guides.createTodo|todos.countDueThisWeek|Demo task|models.todo/
    )
  }
  await page.setViewportSize({ width: 360, height: 780 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.keyboard.press('n')
  await page.getByLabel('Title').fill('Review <img src=x>')
  await button('Save').click()
  await page.waitForSelector('form', { state: 'detached' })
  assert.equal(await page.locator('li img').count(), 0)
  await button('Completed').click()
  await page.waitForLoadState('networkidle')
  page.once('dialog', (dialog) => dialog.dismiss())
  assert.equal(await page.evaluate(() => window.provideAgent().catch((e) => e.message)), 'access_denied')
  assert(!requests.some((r) => /runtime-|manifest-|create-/.test(r)))
  assert(await connect())
  assert.equal(requests.filter((r) => r.includes('runtime-')).length, 1)
  assert.equal(requests.filter((r) => r.includes('manifest-')).length, 1)
  const overview = await call('overview')
  assert.equal(overview.filter, 'Completed')
  assert.equal(overview.entries.length, 14)
  assert.equal((await call('describe', 'models.todo')).relationships[0].target, 'models.list')
  assert(!requests.some((r) => r.includes('create-')))
  assert.equal((await call('describe', 'guides.createTodo')).steps.length, 4)
  assert.equal(requests.filter((r) => r.includes('create-')).length, 1)
  assert.equal(requests.filter((r) => r === 'GET /api/todos').length, 1)
  await call('close')
  assert.equal((await call('read', 'todos.items')).code, 'closed')
  assert(await connect())
  assert.equal((await call('read', 'todos.items')).length, 8)
})

test('headless commands honor contracts, do not navigate, and survive reload', async (t) => {
  const { page, connect, call, finish, button, requests } = await open(t)
  await button('Completed').click()
  await connect()
  const run = (input) => call('run', 'todos.create', input, 'direct')
  for (const input of [{ title: ' ' }, { title: 'x', listId: 'other' }, null]) {
    assert.equal((await run(input)).code, 'invalid')
  }
  assert.equal((await call('run', 'other', {}, 'direct')).code, 'unknown_id')
  assert.equal((await call('run', 'todos.filter', { filter: 'All' }, 'direct')).code, 'unsupported_mode')
  assert.equal(
    (await call('run', 'todos.setCompleted', { id: 'gone', completed: true }, 'direct')).code,
    'missing'
  )
  const receipt = await finish(await run({ title: '  Read a book  ' }))
  assert.equal(receipt.status, 'succeeded')
  assert.equal(receipt.result.title, 'Read a book')
  assert.equal(await page.locator('form').count(), 0)
  assert.equal((await call('overview')).filter, 'Completed')
  const input = { id: receipt.result.id, completed: true }
  assert.deepEqual(
    (await finish(await call('run', 'todos.setCompleted', input, 'direct'))).result,
    input
  )
  assert.equal(requests.filter((r) => r.startsWith('POST')).length, 1)
  assert.equal((await call('read', 'todos.countDueThisWeek')).zone, 'UTC')
  await page.reload()
  const checkbox = page.getByRole('checkbox', { name: 'Read a book' })
  await checkbox.waitFor()
  assert(await checkbox.isChecked())
  await connect()
  await checkbox.uncheck()
  await page.locator('li:has-text("Read a book") input:enabled:not(:checked)').waitFor()
  assert(
    (await call('read', 'todos.items', { filter: 'Open' })).some((item) => item.title === 'Read a book')
  )
})

test('guided control flow follows real changes, cancel, takeover and duplicate titles', async (t) => {
  const { page, requests, connect, call, finish, button } = await open(t)
  await connect()
  await button('Completed').click()
  const run = () => call('run', 'todos.create', { title: 'Pick up coffee beans' }, 'guided')
  const first = await run()
  assert.equal(first.step.target, 'All')
  await button('All').click()
  await button('New todo').click()
  await button('Cancel').click()
  assert.equal((await call('status', first.requestId)).status, 'cancelled')
  const guide = await run()
  assert.equal(guide.step.target, 'New todo')
  assert.equal((await run()).code, 'busy')
  await button('New todo').click()
  const title = page.getByLabel('Title')
  await title.fill('   ')
  await button('Save').click()
  assert.equal(requests.filter((r) => r.startsWith('POST')).length, 0)
  await title.fill('Pick up coffee beans')
  assert.equal((await call('status', guide.requestId)).step.target, 'Save')
  await button('Save').click()
  const done = await finish(guide)
  assert.equal(done.evidence.visible, true)
  const rows = await call('read', 'todos.items')
  assert.equal(rows.filter((row) => row.title === done.result.title).length, 3)
  const target = { id: done.result.id, completed: true }
  const change = await call('run', 'todos.setCompleted', target, 'guided')
  await page.locator('li[data-id="' + target.id + '"] input').check()
  assert.deepEqual((await finish(change)).result, target)
  const filter = await call('run', 'todos.filter', { filter: 'Open' }, 'guided')
  await button('Open').click()
  assert.equal((await finish(filter)).status, 'succeeded')
  const other = await run()
  await button('All').click()
  await button('New todo').click()
  await title.fill('User chose another task')
  await button('Save').click()
  assert.equal((await finish(other)).code, 'user_changed_input')
  assert.equal(requests.filter((r) => r.startsWith('POST')).length, 2)
})

test('incompatible resources can be retried without breaking ordinary use', async (t) => {
  const { page, connect, button, call } = await open(t)
  await page.route('**/manifest-*.json', (route) => route.fulfill({ json: { build: 'old' } }), {
    times: 1
  })
  await assert.rejects(connect(), /incompatible_manifest/)
  await button('Open').click()
  await connect()
  await page.route('**/create-*.json', (route) => route.abort(), { times: 1 })
  assert.equal((await call('describe', 'guides.createTodo')).code, 'resource_unavailable')
  assert.equal((await call('describe', 'guides.createTodo')).kind, 'guide')
})

test('failed and uncertain saves cannot be mistaken for success or retried blindly', async (t) => {
  const { page, connect, call, finish } = await open(t)
  await connect()
  const run = () => call('run', 'todos.create', { title: 'Flight' }, 'direct')
  await page.route('**/api/todos', (route) => route.fulfill({ status: 403, json: { code: 'denied' } }), {
    times: 1
  })
  assert.equal((await finish(await run())).code, 'denied')
  await page.route('**/api/todos', (route) => route.abort(), { times: 1 })
  assert.equal((await finish(await run())).status, 'unknown')
  assert.equal((await run()).code, 'reconcile')
})

test('a late save while the filter changes reports the confirmed effect once', async (t) => {
  const { page, connect, call, finish, button, requests } = await open(t)
  await connect()
  const gate = Promise.withResolvers()
  await page.route('**/api/todos', async (route) => {
    await gate.promise
    await route.continue()
  })
  const task = await call('run', 'todos.create', { title: 'Slow' }, 'guided')
  await button('New todo').click()
  await page.getByLabel('Title').fill('Slow')
  await button('Save').click()
  assert.equal((await call('status', task.requestId)).status, 'pending')
  await button('Completed').click()
  gate.resolve()
  const receipt = await finish(task)
  assert.equal(receipt.code, 'display_unverified')
  assert.equal(receipt.evidence.saved, true)
  assert.equal(requests.filter((r) => r.startsWith('POST')).length, 1)
})

test('empty list supports model discovery and new tasks without exposing extra fields', async (t) => {
  const { page, connect, call, finish } = await open(t)
  await page.route('**/api/todos', (route) => route.fulfill({ json: [] }), { times: 1 })
  await page.reload()
  await page.waitForFunction(() => !!window.provideAgent)
  await connect()
  assert.deepEqual(await call('read', 'todos.items'), [])
  assert.equal((await call('describe', 'models.todo')).identity[0], 'id')
  const response = await page.evaluate(async () => {
    const res = await fetch('/api/todos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Other', listId: 'private' })
    })
    return res.status
  })
  assert.equal(response, 400)
  const task = await finish(await call('run', 'todos.create', { title: 'First' }, 'direct'))
  assert.equal(task.status, 'succeeded')
  assert.deepEqual(Object.keys(task.result).sort(), ['id', 'title'])
})

test('incompatible bindings fail activation and page exit releases guided work', async (t) => {
  const { page, connect, call } = await open(t)
  const manifest = JSON.parse(readFileSync('examples/todo/agent/manifest.json'))
  manifest.entries.find((e) => e.id === 'todos.create').modes.direct.binding = 'bad'
  await page.route('**/manifest-*.json', (route) => route.fulfill({ json: manifest }), { times: 1 })
  await assert.rejects(connect(), /incompatible_binding/)
  await connect()
  const guide = await call('run', 'todos.create', { title: 'Stop here' }, 'guided')
  assert.equal(guide.status, 'waiting_for_user')
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  assert.equal((await call('overview')).code, 'closed')
  await connect()
  assert.equal((await call('status', guide.requestId)).code, 'unknown_request')
})

test('render reuses the app templates without changing the filter or exposing live controls', async (t) => {
  const { page, connect, call, button, requests, finish } = await open(t)
  await button('Completed').click()
  await connect()
  const view = (await call('overview')).entries.find((entry) => entry.renderable)
  assert.equal(view.kind, 'view')
  assert.equal((await call('describe', view.id)).binding, 'taskSnapshot')
  const render = (input) => call('render', view.id, input)
  assert.equal((await call('render', 'views.todoRow', {})).code, 'not_renderable')
  assert.equal((await call('render', 'unknown', {})).code, 'unknown_id')
  for (const input of [{ filter: 'bogus' }, { ids: [] }, { ids: ['a', 'a'] }, { html: '<b>' }, null]) {
    assert.equal((await render(input)).code, 'invalid')
  }
  assert(!requests.some((r) => r.includes('snapshot-')))
  const original = await page.locator('#list .title').allTextContents()
  const result = await render({ filter: 'Open' })
  assert.equal(result.readOnly, true)
  assert.equal(result.format, 'html')
  assert.match(result.css, /daybook-tasks/)
  assert.match(result.css, /data:image\/svg\+xml;base64,/)
  assert.doesNotMatch(result.css, /https?:|@import/)
  assert.doesNotMatch(result.html, /data-id=|<script/)
  assert.deepEqual(await page.locator('#list .title').allTextContents(), original)
  assert.equal((await call('overview')).filter, 'Completed')
  assert.equal(requests.filter((r) => r.endsWith('/api/todos')).length, 1)
  const rows = await call('read', 'todos.items', { filter: 'Open' })
  const detached = await page.context().browser().newPage()
  await detached.setContent('<style>' + result.css + '</style>' + result.html)
  assert.deepEqual(
    await detached.locator('.title').allTextContents(),
    rows.map((row) => row.title)
  )
  assert.equal(await detached.locator('input:disabled').count(), rows.length)
  assert.equal(
    await detached
      .locator('li')
      .first()
      .evaluate((e) => getComputedStyle(e).display),
    'flex'
  )
  assert.equal((await render({ ids: ['missing'] })).code, 'missing')
  const title = '<img src=x onerror=alert(1)> & </style>'
  const save = await finish(await call('run', 'todos.create', { title }, 'direct'))
  const selected = await render({ ids: [save.result.id, rows[0].id] })
  await detached.setContent(selected.html)
  assert.deepEqual(await detached.locator('.title').allTextContents(), [title, rows[0].title])
  assert.equal(await detached.locator('img,script,style').count(), 0)
  assert(selected.text.includes(title))
  assert.equal(requests.filter((r) => r.includes('snapshot-')).length, 1)
  await call('close')
  assert.equal((await render({})).code, 'closed')
})
