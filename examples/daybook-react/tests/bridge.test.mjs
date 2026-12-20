// Local bridge, driven only through the operating skill's call.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, openPage, resetList, startApp } from './harness.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const dialogOf = (page) => page.getByRole('dialog', { name: 'Connect a local agent?' })

test('connect asks only a visible tab and reports when none is open', async () => {
  const offline = await call(['overview'])
  assert.deepEqual({ ...offline, socketDirectory: undefined },
    { exit: 1, status: 'failed', code: 'not_connected', socketDirectory: undefined })
  assert.match(offline.socketDirectory, /agentic-\d+$/)
  assert.deepEqual(await call(['connect']), { status: 'failed', code: 'no_visible_tab' })
})

test('connect, approve in the tab, then overview, read and run', async () => {
  await resetList(['Pack lunch'])
  const { page, context } = await openPage(app.browser)
  // A dismissal ends the request; nothing is retried automatically.
  const declined = call(['connect'])
  await dialogOf(page).getByRole('button', { name: 'Not now' }).click()
  assert.equal((await declined).status, 'waiting_for_user')
  assert.equal((await call(['overview'])).code, 'not_connected')

  const waiting = call(['connect'])
  await dialogOf(page).getByText('lasts until you disconnect').waitFor()
  assert.equal((await waiting).status, 'waiting_for_user')
  await dialogOf(page).getByRole('button', { name: 'Allow' }).click()
  await page.getByText('Local agent connected').waitFor()

  const overview = await call(['overview'])
  assert.equal(overview.status, 'succeeded')
  assert.equal(overview.app, 'daybook')
  assert.match(overview.tab, /^[0-9a-f-]{36}$/)
  const { tab } = overview
  const again = await call(['connect'])
  assert.equal(again.tab, tab, 'an existing link is reused without a prompt')

  const items = await call(['read', 'todos.items', {}], tab)
  assert.deepEqual(items.result.map((item) => item.title), ['Pack lunch'])
  const created = await call(['run', 'todos.create', { title: 'From the terminal' }, 'direct'], tab)
  assert.equal(created.status, 'succeeded')
  assert.deepEqual(created.evidence, { saved: true, verified: true, visible: true })
  await page.getByRole('checkbox', { name: 'From the terminal' }).waitFor()
  assert.equal(typeof created.sequence, 'number')

  const timed = await call(['read', 'todos.context', {}], tab)
  assert.equal(timed.result.place, 'places.list')

  // Guided over the bridge: start, then follow status.
  const guided = await call(['run', 'todos.filter', { filter: 'Completed' }, 'guided', { actor: 'app' }], tab)
  assert.equal(guided.status, 'pending')
  let status
  for (let i = 0; i < 50; i++) {
    status = await call(['status', guided.requestId], tab)
    if (status.status === 'succeeded') break
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  assert.equal(status.status, 'succeeded')
  assert.equal(await page.getByRole('button', { name: 'Completed' }).getAttribute('aria-pressed'), 'true')

  const point = await call(['point', 'list.new', {}], tab)
  assert.equal(point.shown, true)
  const rendered = await call(['render', 'views.todoRow', { id: created.result.id }], tab)
  assert.equal(rendered.result.text, '[ ] From the terminal')

  // A reload of the same tab resumes the link without a new prompt.
  await page.reload()
  await page.getByRole('button', { name: 'New todo' }).waitFor()
  const resumed = await call(['overview'], tab)
  assert.equal(resumed.status, 'succeeded')
  assert.equal(resumed.tab, tab)
  assert.equal(await dialogOf(page).isVisible(), false)
  await page.getByText('Local agent connected').waitFor()

  assert.equal((await call(['run', 'todos.create', { title: 'x' }, 'direct'], 'not-a-tab')).code, 'wrong_tab')

  // Disconnect in the tab ends the link and removes the socket.
  await page.getByRole('button', { name: 'Disconnect' }).click()
  await page.locator('.agent-link').waitFor({ state: 'detached' })
  const closed = await call(['overview'], tab)
  assert.equal(closed.code, 'not_connected')
  await context.close()
})

test('a copied tab cannot take over a live link', async () => {
  await resetList([])
  const { page, context } = await openPage(app.browser)
  const waiting = call(['connect'])
  await dialogOf(page).getByRole('button', { name: 'Allow' }).click()
  await waiting
  await page.getByText('Local agent connected').waitFor()
  const link = await page.evaluate(() => sessionStorage.getItem('daybook.agent.link'))
  // Simulate duplicated session storage in a second tab.
  const copy = await context.newPage()
  await copy.addInitScript((value) => sessionStorage.setItem('daybook.agent.link', value), link)
  await copy.goto(page.url())
  await copy.waitForFunction(() => !sessionStorage.getItem('daybook.agent.link'))
  assert.equal(await copy.locator('.agent-link').count(), 0)
  const overview = await call(['overview'])
  assert.equal(overview.tab, JSON.parse(link).tab)
  assert.equal((await call(['close'], overview.tab)).status, 'succeeded')
  await page.locator('.agent-link').waitFor({ state: 'detached' })
  await context.close()
})
