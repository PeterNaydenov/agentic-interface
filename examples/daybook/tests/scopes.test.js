import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { chromium } from 'playwright'
import Ajv from 'ajv'
import formats from 'ajv-formats'
import { createDaybook } from '../application.js'
import { startPreview } from '../node/preview.js'
import { call } from '../../../skills/use-agentic-interface/scripts/call.mjs'
import { pair } from './browser.js'

function file(t) {
  const temp = mkdtempSync(join(tmpdir(), 'scopes-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  return join(temp, 'list.json')
}

test('standalone Node starts read-only, needs no tab and exposes only public session methods', (t) => {
  const path = file(t)
  function pipe(write, ...calls) {
    const child = spawnSync(process.execPath, ['node/main.js', ...(write ? ['--write'] : [])], {
      env: { ...process.env, TODO_DATA: path }, encoding: 'utf8', timeout: 5000,
      input: calls.map((item) => typeof item === 'string' ? item : JSON.stringify(item)).join('\n') + '\n'
    })
    assert.equal(child.status, 0, child.stderr)
    return child.stdout.trim().split('\n').map((line) => JSON.parse(line))
  }
  const create = ['run', 'todos.create', { title: 'From Node' }, 'direct']
  const [info, denied, bad, invalid, closed] = pipe(false, ['overview'], create,
    ['constructor'], '{bad json}', ['close'], create)
  assert.deepEqual(info.scopes, ['application'])
  assert(!info.entries.some((item) => item.kind === 'operation'))
  assert.equal(denied.code, 'denied')
  assert.equal(bad.code, 'unsupported_method')
  assert.equal(invalid.code, 'invalid')
  assert.equal(closed.status, 'closed')
  const [saved] = pipe(true, create)
  const [items] = pipe(false, ['read', 'todos.items'])
  assert.equal(items.length, 8)
  assert.equal(items[0].id, saved.result.id)
})

test('application contracts exclude instance targets, including in otherwise valid batches', async (t) => {
  const app = createDaybook(file(t))
  const controller = new AbortController()
  const session = await app.provideAgent({ write: true, signal: controller.signal })
  const info = await session.overview()
  assert(!JSON.stringify(info).includes('todos.context'))
  const entries = new Map()
  for (const { id, scope } of info.entries) {
    assert.equal(scope, 'application')
    const entry = await session.describe(id)
    assert(!entry.modes?.guided)
    entries.set(id, entry)
  }
  for (const entry of entries.values())
    for (const field of ['related', 'queries', 'operations', 'views'])
      for (const id of entry[field] ?? []) assert(entries.has(id))
  const rows = await session.read('todos.items')
  const ids = rows.slice(0, 3).map((row) => row.id)
  const input = { ids, completed: true }
  const operation = 'todos.setCompletedMany'
  const schema = entries.get(operation)
  const ajv = formats(new Ajv())
  const valid = ajv.compile(schema.input)
  assert(valid(input))
  for (const extra of [{ filter: 'Completed' }, { selection: crypto.randomUUID() }]) {
    const combined = { ...input, ...extra }
    assert(!valid(combined))
    assert.equal((await session.run(operation, combined, 'direct')).code, 'instance_required')
  }
  assert.equal((await session.run('todos.filter', { filter: 'Open' }, 'direct')).code, 'instance_required')
  assert.equal((await session.read('todos.context')).code, 'instance_required')
  assert.equal((await session.run('todos.create', { title: 'No' }, 'guided')).code, 'unsupported_mode')
  assert.deepEqual(app.items(), rows)
  const saved = await session.run(operation, input, 'direct')
  assert(ajv.compile(schema.result)(saved.result))
  assert.deepEqual(saved.result, input)
  assert(!Object.hasOwn(saved.evidence, 'visible'))
  saved.result.ids.pop()
  assert.deepEqual((await session.status(saved.requestId)).result.ids, ids)
  const mutationId = crypto.randomUUID()
  const created = await session.run('todos.createMany', { mutationId, titles: ['A', 'B'] }, 'direct')
  controller.abort()
  assert.equal((await session.read('todos.items')).code, 'closed')
  assert.equal((await session.run(operation, input, 'direct')).code, 'closed')
  const next = await app.provideAgent()
  assert.deepEqual((await next.read('todos.receipt', { mutationId })).ids, created.result.ids)
  assert.equal((await next.status(created.requestId)).code, 'unknown_request')
  await next.close()
})

async function shared(t) {
  const app = createDaybook(file(t))
  const server = await startPreview(app)
  const browser = await chromium.launch()
  t.after(async () => {
    await browser.close()
    await server.close()
  })
  const url = server.resolvedUrls.local[0]
  const first = await browser.newPage()
  const other = await browser.newPage()
  const assets = []
  other.on('request', (req) => assets.push(req.url()))
  await Promise.all([first.goto(url), other.goto(url)])
  for (const page of [first, other]) {
    page.setDefaultTimeout(4000)
    await page.waitForFunction(() => !!window.provideAgent)
  }
  return { app, first, other, url, assets }
}

test('one application session and two independent views synchronize changes from every writer', async (t) => {
  const { app, first, other, url, assets } = await shared(t)
  const session = await app.provideAgent({ write: true })
  const run = (id, input) => session.run('todos.' + id, input, 'direct')
  await first.bringToFront()
  await pair(first, url)
  const { tab, scopes } = await call(url, null, 'overview')
  assert.deepEqual(scopes, ['application', 'instance'])
  const invoke = (id, input) => call(url, tab, 'run', 'todos.' + id, input, 'direct')
  await other.getByRole('button', { name: 'Open', exact: true }).click()
  await other.locator('#new').click()
  await other.locator('#title').fill('Independent draft')
  await invoke('filter', { filter: 'Completed' })
  const created = await run('create', { title: 'Shared record' })
  const id = created.result.id
  const row = (page) => page.getByRole('checkbox', { name: 'Shared record' })
  await row(other).waitFor()
  assert.equal(await row(first).count(), 0)
  await row(other).click()
  await row(first).waitFor()
  assert((await session.read('todos.items'))[0].completed)
  await other.locator('#title').focus()
  await invoke('setCompletedMany', { ids: [id], completed: false, filter: 'All' })
  await row(other).waitFor()
  assert.equal(await other.locator('nav [aria-pressed=true]').textContent(), 'Open')
  assert.equal(await other.locator('#title').inputValue(), 'Independent draft')
  assert(await other.locator('#title').evaluate((el) => el === document.activeElement))
  assert(!assets.some((asset) => /runtime-|manifest-|channel-|snapshot-/.test(asset)))
  const changes = await call(url, tab, 'read', 'todos.changes')
  assert(changes.events.some((event) => event.source === 'external' && event.ids.includes(id)))
  await first.close()
  const deleted = await run('deleteMany', { ids: [id] })
  await row(other).waitFor({ state: 'detached' })
  assert.equal(deleted.status, 'succeeded')
  await run('restore', { recoveryId: deleted.result.recoveryId })
  await row(other).waitFor()
  assert.equal(await other.locator('#title').inputValue(), 'Independent draft')
  await other.close()
  assert.equal((await run('setDueDate', { ids: [id], dueDate: '2026-12-15' })).status, 'succeeded')
  await session.close()
})

test('one moveToTop call changes shared order once and preserves every other ID', async (t) => {
  const { app, first, other } = await shared(t)
  const original = app.items()
  const last = original.at(-1)
  let commits = 0
  const off = app.subscribe(() => commits++)
  first.once('dialog', (dialog) => dialog.accept())
  const move = (input) => first.evaluate(async (input) => {
    const session = await window.provideAgent()
    const result = await session.run('todos.moveToTop', input, 'direct')
    return result.requestId ? session.status(result.requestId, true) : result
  }, input)
  assert.equal((await move({ title: original[0].title })).code, 'ambiguous')
  assert.equal(commits, 0)
  const saved = await move({ title: last.title })
  assert.equal(saved.status, 'succeeded')
  assert(saved.evidence.visible)
  await other.waitForFunction((id) => document.querySelector('#list li').dataset.id === id, last.id)
  assert.deepEqual(app.items(), [last, ...original.slice(0, -1)])
  assert.equal(commits, 1)
  const session = await app.provideAgent({ write: true })
  assert.equal((await session.run('todos.moveToTop', { id: last.id }, 'direct')).status, 'succeeded')
  assert.equal(commits, 1)
  off()
})

test('a late refresh cannot undo a local save and reconnect catches missed commits', { timeout: 10000 }, async (t) => {
  const { app, first } = await shared(t)
  const { promise: intercepted, resolve: captured } = Promise.withResolvers()
  const { promise: release, resolve: resume } = Promise.withResolvers()
  const session = await app.provideAgent({ write: true })
  const create = (title) => session.run('todos.create', { title }, 'direct')
  const checkbox = first.getByRole('checkbox', { name: 'Send the project brief' })
  await first.route('**/api/todos', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const before = await route.fetch()
    captured()
    await release
    await route.fulfill({ response: before })
  }, { times: 1 })
  await create('From outside')
  await intercepted
  const saved = first.waitForResponse((response) => response.request().method() === 'PATCH')
  await checkbox.click()
  await saved
  await first.waitForFunction(() => !document.querySelector('#list input:disabled'))
  resume()
  await first.getByRole('checkbox', { name: 'From outside' }).waitFor()
  assert(await checkbox.isChecked())
  await first.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
  await create('While away')
  await first.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))
  await first.getByRole('checkbox', { name: 'While away' }).waitFor()
  assert(await checkbox.isChecked())
  await session.close()
})

test('all application commands return their advertised payload and check the committed state', async (t) => {
  const app = createDaybook(file(t))
  const session = await app.provideAgent({ write: true })
  const ajv = formats(new Ajv())
  const pending = new Set((await session.overview()).entries
    .filter((entry) => entry.kind === 'operation').map((entry) => entry.id))
  async function run(name, input) {
    const id = 'todos.' + name
    const contract = await session.describe(id)
    assert(ajv.compile(contract.input)(input), id)
    const receipt = await session.run(id, input, 'direct')
    assert.equal(receipt.status, 'succeeded', id)
    assert(ajv.compile(contract.result)(receipt.result), id)
    assert(receipt.evidence.saved && (receipt.evidence.verified || receipt.evidence.historical))
    pending.delete(id)
    return receipt.result
  }
  const { id } = await run('create', { title: 'Review' })
  const batch = { titles: ['First', 'Second'], mutationId: crypto.randomUUID() }
  const { ids } = await run('createMany', batch)
  await run('moveAfter', { id, afterId: ids[0] })
  await run('moveToTop', { title: 'Second' })
  await run('setCompleted', { id, completed: true })
  await run('setDueDate', { titles: batch.titles, dueDate: '2026-12-15' })
  await run('setCompletedMany', { titles: batch.titles, completed: true })
  const { recoveryId } = await run('deleteMany', { ids })
  assert((await run('createMany', batch)).replayed)
  await run('restore', { recoveryId })
  assert.deepEqual(app.items().slice(0, 3).map((row) => row.id), [ids[1], ids[0], id])
  assert.equal(pending.size, 0)
  await session.close()
})
