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
