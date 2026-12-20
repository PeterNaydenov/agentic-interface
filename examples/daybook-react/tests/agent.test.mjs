// Page-hook sessions: approval, direct commands, guided runs, point, render,
// change tracking and selection, against the production build.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, connectPage, openPage, origin, resetList, startApp, waitStatus, waitStep } from './harness.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

// The operating skill's handshake, verbatim apart from the session variable.
const handshake = async () => {
  const agent = await window.provideAgent()
  const methods = ['overview', 'describe', 'read', 'run', 'status', 'close']
  if (!methods.every(key => typeof agent?.[key] === 'function')) {
    return { connected: false, reason: 'Incompatible session' }
  }
  const info = await agent.overview()
  if (!Array.isArray(info?.entries)) return { connected: false, reason: 'No task index' }
  return { connected: true, app: info.app, summary: info.summary,
    scopes: info.scopes, format: info.format, appVersion: info.appVersion,
    build: info.build, revision: info.revision,
    describeLimit: info.describeLimit, place: info.place, filter: info.filter,
    views: typeof agent.render === 'function' ? info.entries
      .filter(item => item.kind === 'view' && item.renderable)
      .map(({ id, summary }) => ({ id, summary })) : [],
    tasks: info.entries.filter(item => ['query', 'state', 'operation'].includes(item.kind))
      .map(({ id, kind, summary, direct, scope, instanceInputs }) => ({
        id, kind, summary, ...(direct && { direct }), ...(scope && { scope }),
        ...(instanceInputs && { instanceInputs })
      })) }
}

test('approval is asked once, shared by tabs for its lifetime and revocable', async () => {
  await resetList(['One'])
  const first = await openPage(app.browser)
  const denied = first.page.evaluate(() => window.provideAgent().then(() => 'granted', (error) => error.code))
  const dialog = first.page.getByRole('dialog', { name: 'Allow an agent in this tab?' })
  await dialog.getByText('Approval lasts 30 minutes').waitFor()
  await dialog.getByRole('button', { name: 'Not now' }).click()
  assert.equal(await denied, 'denied')

  const pending = first.page.evaluate(handshake)
  await dialog.getByRole('button', { name: 'Allow' }).click()
  const info = await pending
  assert.equal(info.connected, true)
  assert.equal(info.app, 'daybook')
  assert.deepEqual(info.scopes, ['application', 'instance'])
  assert.deepEqual(info.views.map((view) => view.id), ['views.todoRow', 'views.todoList'])
  assert.ok(info.tasks.find((task) => task.id === 'todos.create').direct.input)
  assert.equal(await first.page.locator('#agent-status').textContent(), 'Agent connected')

  // Another tab of the same browser reuses the grant without a prompt.
  const second = await first.context.newPage()
  await second.goto(origin + '/')
  await second.getByRole('button', { name: 'New todo' }).waitFor()
  assert.equal(await second.evaluate(async () => {
    window.__agent = await window.provideAgent()
    return (await window.__agent.overview()).app
  }), 'daybook')
  assert.equal(await second.locator('#invite[open]').count(), 0)

  // Disconnect in one tab revokes the shared grant; the other session closes.
  await connectPage(first.page)
  await first.page.getByRole('button', { name: 'Disconnect' }).click()
  assert.equal(await first.page.locator('.agent-link').count(), 0)
  assert.equal((await agent(first.page, 'overview')).code, 'closed')
  assert.equal((await agent(second, 'overview')).code, 'closed')
  await second.waitForFunction(() => !document.querySelector('#agent-status'))
  await first.context.close()
})

test('direct create and complete persist and survive a reload', async () => {
  await resetList(['Existing'])
  const { page, context } = await openPage(app.browser)
  await connectPage(page)
  const created = await agent(page, 'run', 'todos.create', { title: '  Buy stamps  ' }, 'direct')
  assert.equal(created.status, 'succeeded')
  assert.equal(created.result.title, 'Buy stamps')
  assert.deepEqual(created.evidence, { saved: true, verified: true, visible: true })
  assert.equal(created.sequence, 1)
  const done = await agent(page, 'run', 'todos.setCompleted', { id: created.result.id, completed: true }, 'direct')
  assert.equal(done.status, 'succeeded')
  assert.equal(done.result.completed, true)
  assert.equal(done.sequence, 2)
  const bad = await agent(page, 'run', 'todos.setCompleted', { id: created.result.id }, 'direct')
  assert.equal(bad.status, 'failed')
  assert.equal(bad.code, 'invalid')
  assert.equal((await agent(page, 'run', 'todos.items', {}, 'direct')).code, 'not_operation')
  assert.equal((await agent(page, 'run', 'todos.create', { title: 'x' }, 'magic')).code, 'unsupported_mode')

  await page.reload()
  const row = page.getByRole('checkbox', { name: 'Buy stamps' })
  await row.waitFor()
  assert.equal(await row.isChecked(), true)
  await connectPage(page) // Same grant, no prompt.
  const items = await agent(page, 'read', 'todos.items', { filter: 'Completed' })
  assert.deepEqual(items.result.map((item) => item.title), ['Buy stamps'])
  await context.close()
})

test('guided create with actor user highlights each control and waits', async () => {
  await resetList(['Pay rent'])
  const { page, context } = await openPage(app.browser)
  await connectPage(page)
  const missing = await agent(page, 'run', 'todos.create', {}, 'guided', { actor: 'user' })
  assert.equal(missing.code, 'invalid')
  const started = await agent(page, 'run', 'todos.create', { title: 'Pay rent' }, 'guided', { actor: 'user' })
  assert.equal(started.status, 'waiting_for_user')
  assert.equal(started.step.index, 0)
  assert.equal(started.step.shown, true)
  assert.deepEqual(started.step.target, { role: 'button', name: 'New todo' })
  await page.locator('[data-agentic-guide=ring]').waitFor()
  assert.equal(await page.locator('[data-agentic-guide=callout]').textContent(), 'Choose New todo to open the form.')
  await page.getByRole('button', { name: 'New todo' }).click()
  const typing = await waitStep(page, started.requestId, 1)
  assert.deepEqual(typing.step.target, { role: 'textbox', name: 'Title' })
  await page.getByRole('textbox', { name: 'Title' }).fill('Pay rent')
  await waitStep(page, started.requestId, 2)
  assert.equal(await page.locator('[data-agentic-guide=callout]').textContent(), 'Choose Save to add the task.')
  await page.getByRole('button', { name: 'Save' }).click()
  const finished = await waitStatus(page, started.requestId, ['succeeded', 'failed', 'cancelled'])
  assert.equal(finished.status, 'succeeded')
  assert.equal(finished.actor, 'user')
  // Correlated with this submission, not the older task of the same title.
  const items = await agent(page, 'read', 'todos.items', {})
  assert.equal(items.result.filter((item) => item.title === 'Pay rent').length, 2)
  assert.equal(finished.result.id, items.result[0].id)
  assert.equal(finished.evidence.verified, true)
  assert.deepEqual(finished.steps.map((step) => step.shown), [true, true, true, true])
  const changes = await agent(page, 'read', 'todos.changes', { after: 0 })
  assert.deepEqual(changes.result.changes.map(({ source, operation }) => [source, operation]), [['ui', 'todos.create']])
  await context.close()
})

test('guided create with actor app demonstrates through the real controls', async () => {
  await resetList(['Walk the dog'])
  const { page, context } = await openPage(app.browser)
  await connectPage(page)
  const started = await agent(page, 'run', 'todos.create', { title: 'Plant tulips' }, 'guided', { actor: 'app' })
  assert.equal(started.status, 'pending')
  assert.equal(started.actor, 'app')
  await page.locator('[data-agentic-guide=cursor]').waitFor()
  const finished = await waitStatus(page, started.requestId, ['succeeded', 'failed', 'cancelled', 'waiting_for_user'])
  assert.equal(finished.status, 'succeeded')
  assert.equal(finished.actor, 'app')
  assert.equal(finished.result.title, 'Plant tulips')
  assert.deepEqual(finished.evidence, { saved: true, verified: true, visible: true })
  assert.equal(finished.steps.length, 4)
  assert.ok(finished.steps.every((step) => step.shown))
  await page.getByRole('checkbox', { name: 'Plant tulips' }).waitFor()
  assert.equal(await page.locator('[data-agentic-guide=ring]').count(), 0, 'no border while demonstrating')
  await context.close()
})

test('a real click hands a demonstration to the user', async () => {
  await resetList([])
  const { page, context } = await openPage(app.browser)
  await connectPage(page)
  const started = await agent(page, 'run', 'todos.create', { title: 'Take over' }, 'guided', { actor: 'app' })
  await waitStep(page, started.requestId, 1)
  await page.getByRole('textbox', { name: 'Title' }).click()
  const waiting = await waitStatus(page, started.requestId, ['waiting_for_user', 'succeeded'])
  assert.equal(waiting.status, 'waiting_for_user')
  assert.equal(waiting.takenOver, true)
  await page.getByRole('textbox', { name: 'Title' }).fill('Take over')
  await page.getByRole('button', { name: 'Save' }).click()
  const finished = await waitStatus(page, started.requestId, ['succeeded', 'failed', 'cancelled'])
  assert.equal(finished.status, 'succeeded')
  assert.equal(finished.result.title, 'Take over')
  await context.close()
})

test('guided setCompleted and filter with both actors', async () => {
  const [first] = await resetList(['Done soon', 'Later'])
  const { page, context } = await openPage(app.browser)
  await connectPage(page)
  // The task is hidden by the Completed filter, so the guide selects All first.
  await page.getByRole('button', { name: 'Completed' }).click()
  const run = await agent(page, 'run', 'todos.setCompleted', { id: first.id, completed: true }, 'guided', { actor: 'app' })
  const done = await waitStatus(page, run.requestId, ['succeeded', 'failed', 'cancelled'])
  assert.equal(done.status, 'succeeded')
  assert.equal(done.result.completed, true)
  assert.deepEqual(done.steps.map((step) => step.control), ['list.filter', 'list.taskCheckbox', 'list.taskCheckbox'])
  // Already in the requested state: nothing to walk through.
  const again = await agent(page, 'run', 'todos.setCompleted', { id: first.id, completed: true }, 'guided', { actor: 'user' })
  assert.equal(again.status, 'succeeded')
  assert.equal(again.evidence.already, true)

  const user = await agent(page, 'run', 'todos.setCompleted', { id: first.id, completed: false }, 'guided', { actor: 'user' })
  assert.equal(user.status, 'waiting_for_user')
  assert.equal(user.step.control, 'list.taskCheckbox')
  await page.getByRole('checkbox', { name: 'Done soon' }).uncheck()
  assert.equal((await waitStatus(page, user.requestId, ['succeeded', 'failed', 'cancelled'])).result.completed, false)

  const filter = await agent(page, 'run', 'todos.filter', { filter: 'Open' }, 'guided', { actor: 'app' })
  const filtered = await waitStatus(page, filter.requestId, ['succeeded', 'failed', 'cancelled'])
  assert.equal(filtered.status, 'succeeded')
  assert.equal(await page.getByRole('button', { name: 'Open' }).getAttribute('aria-pressed'), 'true')
  const direct = await agent(page, 'run', 'todos.filter', { filter: 'Completed' }, 'direct')
  assert.deepEqual(direct.evidence, { verified: true, visible: true })
  assert.equal(await page.getByRole('button', { name: 'Completed' }).getAttribute('aria-pressed'), 'true')
  await context.close()
})

test('point highlights one control and clears when it is used or on Escape', async () => {
  await resetList(['Read a book'])
  const { page, context } = await openPage(app.browser)
  await connectPage(page)
  const shown = await agent(page, 'point', 'list.new', {})
  assert.deepEqual(shown, { status: 'succeeded', control: 'list.new', target: { role: 'button', name: 'New todo' }, shown: true })
  await page.locator('[data-agentic-guide=ring]').waitFor()
  await page.getByRole('button', { name: 'New todo' }).click()
  await page.locator('[data-agentic-guide=ring]').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Cancel' }).click()

  assert.equal((await agent(page, 'point', 'list.filter', { filter: 'Open' })).shown, true)
  await page.keyboard.press('Escape')
  await page.locator('[data-agentic-guide=ring]').waitFor({ state: 'detached' })
  const [item] = (await agent(page, 'read', 'todos.items', {})).result
  assert.equal((await agent(page, 'point', 'list.taskCheckbox', { id: item.id })).shown, true)
  assert.equal((await agent(page, 'point', 'list.title', {})).code, 'missing', 'the form is closed')
  assert.equal((await agent(page, 'point', 'list.nope', {})).code, 'unknown_id')
  await context.close()
})

test('render returns escaped, inert snapshots and leaves the screen unchanged', async () => {
  const hostile = '<img src=x onerror="window.__pwned=1">"&\''
  const [item] = await resetList([hostile, 'Plain'])
  const { page, context } = await openPage(app.browser)
  await connectPage(page)
  await page.getByRole('button', { name: 'Open' }).click()
  const before = await page.locator('main').innerHTML()
  const row = await agent(page, 'render', 'views.todoRow', { id: item.id })
  assert.equal(row.status, 'succeeded')
  assert.equal(row.result.format, 'html')
  assert.equal(row.result.readOnly, true)
  assert.ok(row.result.html.includes('&lt;img'))
  // Parse inertly and inspect every element and attribute.
  const parsed = await page.evaluate((html) => {
    const template = document.createElement('template')
    template.innerHTML = html
    return [...template.content.querySelectorAll('*')].map((node) =>
      [node.tagName.toLowerCase(), ...[...node.attributes].map((attribute) => attribute.name)].join(' '))
  }, row.result.html)
  assert.deepEqual(parsed, ['div class', 'ul aria-label', 'li', 'label', 'input disabled type', 'span class', 'span class'])
  assert.ok(row.result.css.includes('.daybook-tasks'))
  assert.equal(row.result.text, '[ ] ' + hostile)
  const list = await agent(page, 'render', 'views.todoList', { ids: [item.id], preview: 'delete' })
  assert.ok(list.result.text.includes('would be deleted'))
  assert.equal((await agent(page, 'render', 'views.todoList', { filter: 'Completed' })).result.text.split('\n')[1], 'No tasks in this view.')
  assert.equal((await agent(page, 'render', 'views.todoRow', { id: 'missing' })).code, 'missing')
  assert.equal((await agent(page, 'render', 'todos.items', {})).code, 'not_renderable')
  assert.equal(await page.locator('main').innerHTML(), before)
  assert.equal(await page.evaluate(() => window.__pwned), undefined)
  assert.equal((await agent(page, 'read', 'todos.items', {})).result.length, 2)
  await context.close()
})

test('selection context, batch commands, receipts, undo and change tracking', async () => {
  const [a, b, c] = await resetList(['Alpha', 'Beta', 'Gamma'])
  const { page, context } = await openPage(app.browser)
  await connectPage(page)
  // Highlight the text of the first two rows.
  await page.evaluate(() => {
    const titles = document.querySelectorAll('#list .title')
    const range = document.createRange()
    range.setStart(titles[0].firstChild, 0)
    range.setEnd(titles[1].firstChild, 2)
    getSelection().removeAllRanges()
    getSelection().addRange(range)
  })
  const context1 = (await agent(page, 'read', 'todos.context', {})).result
  assert.equal(context1.selection.count, 2)
  assert.deepEqual(context1.selection.titles, ['Alpha', 'Beta'])
  assert.equal(context1.draft, false)
  const batch = await agent(page, 'run', 'todos.setCompletedMany',
    { selection: context1.selection.reference, completed: true, filter: 'Open' }, 'direct')
  assert.equal(batch.status, 'succeeded')
  assert.deepEqual(batch.result.ids, [a.id, b.id])
  assert.equal(batch.evidence.filterSelected, true)
  assert.deepEqual(batch.evidence.hiddenByFilter, [a.id, b.id])
  // The reference is stale after its records change.
  const stale = await agent(page, 'run', 'todos.setCompletedMany', { selection: context1.selection.reference, completed: false }, 'direct')
  assert.equal(stale.code, 'stale_selection')

  const ambiguous = await agent(page, 'run', 'todos.createMany', { mutationId: crypto.randomUUID(), titles: ['Gamma'] }, 'direct')
  assert.equal(ambiguous.status, 'succeeded')
  assert.equal((await agent(page, 'run', 'todos.setDueDate', { titles: ['Gamma'], dueDate: '2030-01-02' }, 'direct')).code, 'ambiguous')
  const due = await agent(page, 'run', 'todos.setDueDate', { ids: [c.id], dueDate: '2030-01-02' }, 'direct')
  assert.equal(due.result.items[0].dueDate, '2030-01-02')

  const mutationId = crypto.randomUUID()
  const many = await agent(page, 'run', 'todos.createMany', { mutationId, titles: ['Delta', 'Epsilon'] }, 'direct')
  const replay = await agent(page, 'run', 'todos.createMany', { mutationId, titles: ['Delta', 'Epsilon'] }, 'direct')
  assert.deepEqual(replay.result, { mutationId, ids: many.result.ids, replayed: true })
  assert.equal(replay.evidence.historical, true)
  assert.equal((await agent(page, 'read', 'todos.receipt', { mutationId })).result.status, 'committed')

  const top = await agent(page, 'run', 'todos.moveToTop', { id: c.id }, 'direct')
  assert.equal(top.evidence.verified, true)
  const moved = await agent(page, 'run', 'todos.moveAfter', { id: a.id, afterId: c.id }, 'direct')
  assert.equal(moved.evidence.verified, true)
  const removed = await agent(page, 'run', 'todos.deleteMany', { ids: many.result.ids }, 'direct')
  assert.equal(removed.status, 'succeeded')
  const restored = await agent(page, 'run', 'todos.restore', { recoveryId: removed.result.recoveryId }, 'direct')
  assert.deepEqual(restored.result.restoredIds, many.result.ids)
  assert.equal((await agent(page, 'read', 'todos.countDueThisWeek', {})).result.count, 0)

  // A user change in the page and a write from another client both move the sequence.
  const known = restored.sequence
  await page.getByRole('button', { name: 'All' }).click()
  await page.getByRole('checkbox', { name: 'Delta' }).check()
  await fetch(origin + '/api/todos', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ id: c.id, completed: true }) })
  await page.waitForFunction(() => document.querySelector('#progress').textContent.startsWith('4 of'))
  const changes = (await agent(page, 'read', 'todos.changes', { after: known })).result
  assert.deepEqual(changes.changes.map((change) => change.source), ['ui', 'external'])
  assert.deepEqual(changes.changes[1].ids, [c.id])
  assert.equal((await agent(page, 'overview')).sequence, known + 2)
  await context.close()
})

test('describe returns details, eligibility and no bindings', async () => {
  await resetList([])
  const { page, context } = await openPage(app.browser)
  await connectPage(page)
  const one = await agent(page, 'describe', 'todos.create')
  assert.equal(one.entry.modes.guided.guide, 'guides.create')
  assert.deepEqual(one.entry.modes.guided.actors, ['user', 'app'])
  assert.equal(one.entry.eligibility.direct, 'available')
  assert.ok(!JSON.stringify(one).includes('"binding"'))
  const many = await agent(page, 'describe', ['places.list', 'guides.create'])
  assert.equal(many.entries[0].controls.length, 6)
  assert.equal(many.entries[1].steps.length, 4)
  assert.equal((await agent(page, 'describe', ['places.list', 'nope'])).code, 'unknown_id')
  assert.equal((await agent(page, 'status', 'nope')).code, 'unknown_request')
  assert.equal((await agent(page, 'close')).status, 'succeeded')
  assert.equal((await agent(page, 'overview')).code, 'closed')
  await context.close()
})

test('WebMCP tool prepares the public index without a session', async () => {
  const initScript = () => {
    window.__tools = {}
    Object.defineProperty(document, 'modelContext', {
      value: { registerTool: (tool) => { window.__tools[tool.name] = tool }, unregisterTool: () => {} }
    })
  }
  const { page, context, requests } = await openPage(app.browser, { initScript })
  assert.equal(await page.evaluate(() => Object.keys(window.__tools).join()), 'agentic_interface')
  assert.equal(requests.filter((url) => url.includes('agentic-interface.json')).length, 0)
  const index = await page.evaluate(async () =>
    JSON.parse(await window.__tools.agentic_interface.execute({ prepare: true })))
  const published = await (await fetch(origin + '/.well-known/agentic-interface.json')).json()
  assert.deepEqual(index, published)
  assert.deepEqual(await page.evaluate(() => window.provideAgent.discover()), published)
  assert.equal(await page.locator('.agent-link').count(), 0)
  await context.close()
})
