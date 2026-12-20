import test from 'node:test'
import assert from 'node:assert/strict'
import { launch } from './browser.js'

async function start(page, url) {
  await page.goto(url)
  await page.waitForFunction(() => typeof window.provideAgent === 'function')
}

const connect = (page) =>
  page.evaluate(async () => {
    window.agent = await window.provideAgent()
    return (await window.agent.overview()).app
  })

test('one approval covers follow-ups, close, reload and a fresh tab until revoked', async (t) => {
  const { browser, url } = await launch(t)
  const context = await browser.newContext()
  let prompts = 0
  context.on('dialog', async (dialog) => {
    prompts++
    if (prompts === 1) await dialog.accept()
    else await dialog.dismiss()
  })
  const first = await context.newPage()
  const second = await context.newPage()
  await start(first, url)
  const revoke = first.getByRole('button', { name: 'Revoke agent access' })
  assert.equal(await revoke.isVisible(), false)
  assert.equal(await connect(first), 'daybook')
  assert(await revoke.isVisible())
  await first.evaluate(() => window.agent.close())
  assert.equal(await connect(first), 'daybook')
  await first.reload()
  await first.waitForFunction(() => typeof window.provideAgent === 'function')
  assert.equal(await connect(first), 'daybook')
  const requests = []
  second.on('request', (request) => requests.push(request.url()))
  await start(second, url)
  assert(!requests.some((url) => /runtime-|manifest-|snapshot-/.test(url)))
  assert.equal(await connect(second), 'daybook')
  assert.equal(prompts, 1)
  const selected = await second.evaluate(() =>
    window.agent.run('todos.filter', { filter: 'Completed' }, 'direct')
  )
  assert.equal(selected.status, 'succeeded')
  assert.equal(await first.getByRole('checkbox').count(), 7)
  assert.equal(await second.getByRole('checkbox').count(), 2)
  await revoke.click()
  for (const page of [first, second]) {
    const response = await page.evaluate(() => window.agent.read('todos.items', {}))
    assert.equal(response.code, 'closed')
  }
  await assert.rejects(connect(second), /access_denied/)
  assert.equal(prompts, 2)
  await context.close()
})

test('follow-up requests do not extend the approval period', async (t) => {
  const { page, url } = await launch(t)
  await page.clock.install()
  await start(page, url)
  page.once('dialog', (dialog) => dialog.accept())
  await connect(page)
  await page.clock.fastForward(29 * 60 * 1000)
  assert.equal(await connect(page), 'daybook')
  await page.clock.fastForward(61000)
  assert.equal(await page.locator('#revoke').isVisible(), false)
  assert.equal(await page.evaluate(async () => (await window.agent.overview()).code), 'closed')
  page.once('dialog', (dialog) => dialog.dismiss())
  await assert.rejects(connect(page), /access_denied/)
})

test('WebMCP detection is inert and only the browser grant enables a revocable count tool', async (t) => {
  const { page, url, errors } = await launch(t)
  const requests = []
  page.on('request', (req) => requests.push(req.url()))
  await page.addInitScript(() => {
    window.tools = new Map()
    Object.defineProperty(document, 'modelContext', {
      value: {
        registerTool(tool, { signal } = {}) {
          window.tools.set(tool.name, tool)
          signal?.addEventListener('abort', () => window.tools.delete(tool.name))
        }
      }
    })
  })
  await start(page, url)
  const names = () => page.evaluate(() => [...window.tools.keys()])
  assert.deepEqual(await names(), ['agentic_interface'])
  assert.match(await page.evaluate(() => window.tools.get('agentic_interface').execute({})), /available/)
  assert(!requests.some((url) => /runtime-|manifest-|webmcp-/.test(url)))
  page.once('dialog', (dialog) => dialog.dismiss())
  await assert.rejects(connect(page), /access_denied/)
  assert.deepEqual(await names(), ['agentic_interface'])
  page.once('dialog', (dialog) => dialog.accept())
  await connect(page)
  await page.waitForFunction(() => window.tools.has('daybook_weekly_count'))
  const count = await page.evaluate(async () => {
    window.stale = window.tools.get('daybook_weekly_count').execute
    return JSON.parse(await window.stale({}))
  })
  assert.equal(typeof count.count, 'number')
  assert.equal(count.items, undefined)
  await page.locator('#revoke').click()
  assert.deepEqual(await names(), ['agentic_interface'])
  assert.equal(await page.evaluate(async () => JSON.parse(await window.stale({})).code), 'closed')
  assert.deepEqual(errors, [])
})

test('an unavailable WebMCP registration does not block the ordinary app or session', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.addInitScript(() => {
    Object.defineProperty(document, 'modelContext', {
      value: { registerTool: async () => { throw Error('unsupported') } }
    })
  })
  await start(page, url)
  page.once('dialog', (dialog) => dialog.accept())
  assert.equal(await connect(page), 'daybook')
  assert.deepEqual(errors, [])
})

test('native Chromium WebMCP lists, executes and unregisters the private read tool', async (t) => {
  const { page, url, errors } = await launch(t, { webmcp: true })
  await start(page, url)
  if (!await page.evaluate(() => typeof document.modelContext?.getTools === 'function'))
    return t.skip('WebMCP testing API unavailable in this browser')
  const tools = () => page.evaluate(async () =>
    (await document.modelContext.getTools()).map((tool) => tool.name))
  assert.deepEqual(await tools(), ['agentic_interface'])
  const index = await page.evaluate(async () => {
    const ctx = document.modelContext
    const [tool] = await ctx.getTools()
    return JSON.parse(await ctx.executeTool(tool, { prepare: true }))
  })
  assert.equal(index.app, 'daybook')
  assert(index.entries.some((entry) => entry.id === 'todos.createMany' && entry.direct))
  assert.equal(await page.locator('#revoke').isVisible(), false)
  assert.deepEqual(await tools(), ['agentic_interface'])
  page.once('dialog', (dialog) => dialog.accept())
  await connect(page)
  assert.equal(await page.evaluate(async () => (await window.agent.overview()).revision), index.revision)
  await page.waitForFunction(async () => (await document.modelContext.getTools()).length === 2)
  const result = await page.evaluate(async () => {
    const ctx = document.modelContext
    const tool = (await ctx.getTools()).find((tool) => tool.name === 'daybook_weekly_count')
    const count = JSON.parse(await ctx.executeTool(tool, {}))
    const expected = await window.agent.read('todos.countDueThisWeek', {})
    await window.agent.close()
    return { count, expected }
  })
  assert.deepEqual(result.count, result.expected)
  assert.deepEqual(await tools(), ['agentic_interface'])
  assert.deepEqual(errors, [])
})
