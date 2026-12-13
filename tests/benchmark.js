// Optional local comparison. Run after npm run build. No latency thresholds in CI.
import test from 'node:test'
import assert from 'node:assert/strict'
import { launch } from './browser.js'

test('compare one verified save through each path on a disposable list', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await page.waitForFunction(() => typeof window.provideAgent === 'function')
  page.once('dialog', (dialog) => dialog.accept())
  await page.evaluate(async () => {
    const session = await window.provideAgent()
    await session.overview()
    await session.describe('todos.create')
  })

  async function direct(title) {
    const saved = await page.evaluate(async (title) => {
      const session = await window.provideAgent()
      let result = await session.run('todos.create', { title }, 'direct')
      const deadline = performance.now() + 4000
      while (result.status === 'pending' && performance.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 1))
        result = await session.status(result.requestId)
      }
      return result
    }, title)
    assert.equal(saved.status, 'succeeded')
    assert.equal(saved.result.title, title)
  }

  async function form(title) {
    await page.getByRole('button', { name: 'New todo' }).click()
    await page.getByLabel('Title').fill(title)
    await page.getByRole('button', { name: 'Save' }).click()
    await page.getByRole('checkbox', { name: title, exact: true }).waitFor()
  }

  const timings = { direct: [], form: [] }
  // Warm up both paths. Alternate the order to balance list growth.
  for (let i = 0; i <= 20; i++) {
    for (const save of i % 2 ? [direct, form] : [form, direct]) {
      const title = save.name + ' ' + i
      const start = performance.now()
      await save(title)
      if (i) timings[save.name].push(performance.now() - start)
    }
  }
  await page.reload()
  await page.waitForFunction(() => typeof window.provideAgent === 'function')
  const rows = await page.getByRole('checkbox').count()
  assert.equal(rows, 7 + 42)
  assert.deepEqual(errors, [])
  for (const [name, times] of Object.entries(timings)) {
    times.sort((a, b) => a - b)
    const median = (times[9] + times[10]) / 2
    t.diagnostic(name + ' median over 20 verified saves: ' + median.toFixed(1) + ' ms')
  }
})
