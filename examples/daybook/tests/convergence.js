// One clock, from application dispatch to two independent DOM acknowledgements.
// Includes Playwright delivery to the test process. No model or paint timing.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createDaybook } from '../application.js'
import { startPreview } from '../node/preview.js'

test('warm application command to both filtered views', { timeout: 30000 }, async (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'daybook-sync-'))
  const app = createDaybook(join(temp, 'list.json'))
  const server = await startPreview(app)
  const browser = await chromium.launch()
  const session = await app.provideAgent({ write: true })
  t.after(async () => {
    await session.close()
    await browser.close()
    await server.close()
    rmSync(temp, { recursive: true, force: true })
  })
  const original = app.items()
  const ids = original.slice(0, 3).map((row) => row.id)
  const waiting = new Map()
  for (const filter of ['All', 'Completed']) {
    const page = await browser.newPage()
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForFunction(() => !!window.provideAgent)
    await page.getByRole('button', { name: filter, exact: true }).click()
    await page.exposeFunction('report', (rows) => waiting.get(filter).resolve(rows))
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        window.report([...document.querySelectorAll('#list li')].map((row) =>
          [row.dataset.id, row.querySelector('input').checked]))
      })
      observer.observe(document.querySelector('#progress'), { childList: true })
    })
  }
  const receipt = []
  const both = []
  for (let i = 0; i < 132; i++) {
    const completed = i % 2 === 0
    const expected = original.map((row) => [row.id, ids.includes(row.id) ? completed : row.completed])
    waiting.set('All', Promise.withResolvers())
    waiting.set('Completed', Promise.withResolvers())
    const start = performance.now()
    const reply = await session.run('todos.setCompletedMany', { ids, completed }, 'direct')
    const saved = performance.now()
    assert.equal(reply.status, 'succeeded')
    const [all, done] = await Promise.all([...waiting.values()].map(({ promise }) => promise))
    const finish = performance.now()
    assert.deepEqual(all, expected)
    assert.deepEqual(done, expected.filter(([, done]) => done))
    if (i >= 12) {
      receipt.push(saved - start)
      both.push(finish - start)
    }
  }
  for (const [name, values] of Object.entries({ receipt, both })) {
    values.sort((a, b) => a - b)
    console.log({ name, trials: values.length, medianMs: (values[59] + values[60]) / 2, p95Ms: values[113] })
  }
})
