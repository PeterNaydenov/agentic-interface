import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { launch } from './browser.js'

// Exercise the exact instructions a browser agent receives, without app imports.
const skill = readFileSync('../../skills/use-agentic-interface/SKILL.md', 'utf8')
// Select by content so other examples in the skill can move freely.
const blocks = [...skill.matchAll(/```js\n([\s\S]*?)\n```/g)].map((match) => match[1])
const probe = blocks.find((code) => code.startsWith('typeof window.provideAgent'))
const connect = blocks.find((code) => code.startsWith('(async () =>') && code.includes('provideAgent()'))
assert(probe && connect, 'The operating skill must keep its probe and handshake snippets')

test('operating skill discovers by URL, activates only on request, and reuses the session', async (t) => {
  const { page, url, errors } = await launch(t)
  const requests = []
  page.on('request', (req) => requests.push(new URL(req.url()).pathname))
  assert.equal(await page.evaluate(probe), false)
  await page.goto(url)
  await page.waitForFunction(probe)
  assert.equal(await page.evaluate(probe), true)
  assert(!requests.some((path) => /runtime-|manifest-|create-/.test(path)))
  let approvals = 0
  page.on('dialog', async (dialog) => {
    approvals++
    await dialog.accept()
  })
  const info = await page.evaluate(connect)
  assert.equal(info.connected, true)
  assert.equal(info.app, 'daybook')
  const batch = info.tasks.find((item) => item.id === 'todos.setCompletedMany')
  assert(batch.direct.input.properties.titles)
  assert.equal(batch.direct.completion.check, 'batchSaved')
  assert.deepEqual(
    info.views.map((view) => view.id),
    ['views.todoRow', 'views.todoList']
  )
  assert.deepEqual(await page.evaluate(connect), info)
  assert.equal(approvals, 1)
  assert.equal(requests.filter((path) => path.includes('manifest-')).length, 1)
  assert.equal(requests.filter((path) => path.includes('create-')).length, 0)
  const query = info.tasks.find((item) => item.kind === 'query' && item.id.endsWith('DueThisWeek'))
  const result = await page.evaluate(async (id) => {
    const session = await window.provideAgent()
    const { input } = await session.describe(id)
    const result = await session.read(id, {})
    await session.close()
    return { input, result }
  }, query.id)
  assert.equal(result.input.type, 'object')
  assert.equal(typeof result.result.count, 'number')
  assert.equal(requests.filter((path) => path === '/api/todos').length, 1)
  assert.deepEqual(errors, [])
})

test('a similarly named function is insufficient to confirm a connection', async (t) => {
  const { page } = await launch(t)
  await page.evaluate(() => {
    window.provideAgent = async () => ({})
  })
  assert.equal(await page.evaluate(probe), true)
  assert.equal((await page.evaluate(connect)).connected, false)
})

test('the same operating skill discovers an unrelated app from its live catalog', async (t) => {
  const { page } = await launch(t)
  const id = 'library.' + crypto.randomUUID()
  const query = { id, kind: 'query', summary: 'List loans that can be renewed.' }
  await page.evaluate((query) => {
    const session = {
      overview: () => ({ app: 'library', entries: [query] }),
      describe: (key) => key === query.id && { ...query, input: { type: 'object' } },
      read: (key) => key === query.id && ['The Odyssey'],
      run: () => {
        throw Error('Read-only fixture')
      },
      status: () => ({ status: 'failed' }),
      close: () => ({ status: 'closed' })
    }
    window.provideAgent = async () => session
  }, query)
  assert.equal(await page.evaluate(probe), true)
  const catalog = await page.evaluate(connect)
  assert.equal(catalog.app, 'library')
  assert.deepEqual(catalog.tasks, [query])
  assert.deepEqual(catalog.views, [])
  const result = await page.evaluate(async (key) => {
    const s = await window.provideAgent()
    const task = await s.describe(key)
    return s.read(task.id, {})
  }, catalog.tasks[0].id)
  assert.deepEqual(result, ['The Odyssey'])
})
