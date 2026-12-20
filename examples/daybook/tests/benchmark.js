// Optional local comparison. Run after npm run build. No latency thresholds in CI.
import test from 'node:test'
import assert from 'node:assert/strict'
import { launch, pair } from './browser.js'

test('compare warm filter changes in the same tab, through verified DOM state', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await page.waitForFunction(() => typeof window.provideAgent === 'function')
  page.once('dialog', (dialog) => dialog.accept())
  await page.evaluate(async () => {
    const agent = await window.provideAgent()
    await agent.describe('todos.filter')
  })

  const filters = ['Open', 'Completed', 'All']
  const timings = { direct: [], guided: [] }
  // Change on every turn, balancing both the target and the order of the paths.
  for (let i = 0; i < 66; i++) {
    const mode = ['direct', 'guided', 'guided', 'direct'][i % 4]
    const filter = filters[i % 3]
    const start = performance.now()
    let result = await page.evaluate(async ({ filter, mode }) => {
      const agent = await window.provideAgent()
      return agent.run('todos.filter', { filter }, mode)
    }, { filter, mode })
    if (mode === 'guided') {
      assert.equal(result.status, 'waiting_for_user')
      await page.getByRole('button', { name: result.step.target.name, exact: true }).click()
      result = await page.evaluate(async (id) => (await window.provideAgent()).status(id), result.requestId)
    }
    const elapsed = performance.now() - start
    assert.equal(result.status, 'succeeded')
    assert.equal(result.result.filter, filter)
    assert.equal(await page.getByRole('button', { name: filter, exact: true }).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.getByRole('checkbox').count(), { Open: 5, Completed: 2, All: 7 }[filter])
    if (i >= 6) timings[mode].push(elapsed)
  }
  assert.deepEqual(errors, [])
  for (const [mode, times] of Object.entries(timings)) {
    times.sort((a, b) => a - b)
    assert.equal(times.length, 30)
    const median = (times[14] + times[15]) / 2
    t.diagnostic(mode + ' median over 30 verified filter changes: ' + median.toFixed(2) + ' ms')
  }
})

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

test('three completions and the final filter over one warm connection', async (t) => {
  const { call } = await import('../../../skills/use-agentic-interface/scripts/call.mjs')
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await pair(page, url)
  const { tab } = await call(url, null, 'overview')
  const ids = (await call(url, tab, 'read', 'todos.items', {})).slice(0, 3).map((row) => row.id)
  const run = async (id, input) => {
    const receipt = await call(url, tab, 'run', id, input, 'direct')
    assert.equal(receipt.status, 'succeeded')
    return receipt
  }
  const times = { separate: [], batch: [] }
  for (let i = 0; i <= 30; i++) {
    for (const mode of i % 2 ? ['separate', 'batch'] : ['batch', 'separate']) {
      await run('todos.setCompletedMany', { ids, completed: false, filter: 'Open' })
      const start = performance.now()
      if (mode === 'separate') {
        for (const id of ids) await run('todos.setCompleted', { id, completed: true })
        await run('todos.filter', { filter: 'Completed' })
      } else {
        const receipt = await run('todos.setCompletedMany', { ids, completed: true, filter: 'Completed' })
        assert(receipt.evidence.verified && receipt.evidence.visible)
      }
      const elapsed = performance.now() - start
      assert.equal(await page.locator('#list input:checked').count(), 5)
      if (i) times[mode].push(elapsed)
    }
  }
  assert.deepEqual(errors, [])
  for (const [mode, samples] of Object.entries(times)) {
    samples.sort((a, b) => a - b)
    const median = (samples[14] + samples[15]) / 2
    t.diagnostic(mode + ' over 30 runs: median ' + median.toFixed(2) + ' ms, p95 ' + samples[28].toFixed(2) + ' ms')
  }
})

test('six ordered tasks from a warm host through a verified list', async (t) => {
  const { call } = await import('../../../skills/use-agentic-interface/scripts/call.mjs')
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await pair(page, url)
  const { tab } = await call(url, null, 'overview')
  const titles = ['Step 1', 'Step 2', 'Step 3', 'Go to training', 'Step 4', 'Step 5']
  const initial = await call(url, tab, 'read', 'todos.items')
  const run = async (id, input) => {
    const value = await call(url, tab, 'run', id, input, 'direct')
    assert.equal(value.status, 'succeeded')
    return value
  }
  let posts = 0
  let firstUpdate
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().endsWith('/api/todos')) posts++
  })
  // Timestamp in the host when it learns of the first row insertion.
  // This includes notification overhead and does not measure screen paint.
  await page.exposeFunction('firstInsert', () => { firstUpdate ??= performance.now() })
  const paths = ['form', 'individual', 'batch']
  const samples = new Map(paths.map((name) => [name, []]))
  for (let i = 0; i <= 12; i++) {
    for (const name of paths) {
      await page.evaluate(() => {
        const observer = new MutationObserver(() => {
          observer.disconnect()
          window.firstInsert()
        })
        observer.observe(document.querySelector('#list ul'), { childList: true })
      })
      firstUpdate = undefined
      posts = 0
      const start = performance.now()
      const receipts = []
      if (name === 'batch') {
        receipts.push(await run('todos.createMany', { titles, mutationId: crypto.randomUUID() }))
      } else {
        for (const title of titles.toReversed()) {
          if (name === 'individual') receipts.push(await run('todos.create', { title }))
          else {
            await page.getByRole('button', { name: 'New todo' }).click()
            await page.getByLabel('Title').fill(title)
            await page.getByRole('button', { name: 'Save' }).click()
            await page.getByRole('checkbox', { name: title, exact: true }).waitFor()
          }
        }
      }
      const elapsed = performance.now() - start
      const saved = await page.evaluate(() => fetch('/api/todos').then((r) => r.json()))
      assert.deepEqual(saved.slice(0, 6).map((row) => row.title), titles)
      assert.deepEqual(saved.slice(6), initial)
      const ids = saved.slice(0, 6).map((row) => row.id)
      assert.deepEqual(await page.locator('#list li').evaluateAll((nodes) =>
        nodes.map((node) => node.dataset.id)), saved.map((row) => row.id))
      assert.equal(posts, name === 'batch' ? 1 : 6)
      assert(firstUpdate >= start)
      if (i) samples.get(name).push({
        elapsed, first: firstUpdate - start, posts, calls: receipts.length,
        bytes: receipts.reduce((sum, receipt) => sum + Buffer.byteLength(JSON.stringify(receipt)), 0)
      })
      await run('todos.deleteMany', { ids })
    }
    paths.push(paths.shift())
  }
  for (const [name, rows] of samples) {
    const stats = (key) => {
      const ms = rows.map((row) => row[key]).sort((a, b) => a - b)
      return ((ms[5] + ms[6]) / 2).toFixed(1) + ' ms median, ' + ms[11].toFixed(1) + ' ms p95'
    }
    const bytes = Math.round(rows.reduce((sum, row) => sum + row.bytes, 0) / rows.length)
    t.diagnostic(name + ' (12 warm trials): first insert notification ' + stats('first') +
      ', completion ' + stats('elapsed') + ', writes ' + rows[0].posts +
      ', direct calls ' + rows[0].calls + ', mean direct reply bytes ' + bytes)
  }
  assert.deepEqual(errors, [])
})

test('first authorized query with and without public preparation', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await page.waitForFunction(() => !!window.provideAgent)
  page.once('dialog', (dialog) => dialog.accept())
  const expected = await page.evaluate(async () => {
    const session = await window.provideAgent()
    return session.read('todos.countDueThisWeek', {})
  })
  assert.equal(typeof expected.count, 'number')
  const samples = { prepare: [], prepared: [], unprepared: [], combined: [] }
  // Same browser cache and approval. A fresh document clears module state.
  for (let i = 0; i < 68; i++) {
    await page.reload()
    await page.waitForFunction(() => !!window.provideAgent)
    const prepare = [true, false, false, true][i % 4]
    const trial = await page.evaluate(async (prepare) => {
      const start = performance.now()
      if (prepare) await window.provideAgent.discover()
      const request = performance.now()
      const agent = await window.provideAgent()
      const result = await agent.read('todos.countDueThisWeek', {})
      const finish = performance.now()
      return { result, preparation: request - start, query: finish - request, total: finish - start }
    }, prepare)
    assert.deepEqual(trial.result, expected)
    if (i < 8) continue
    if (prepare) {
      samples.prepare.push(trial.preparation)
      samples.prepared.push(trial.query)
      samples.combined.push(trial.total)
    } else samples.unprepared.push(trial.query)
  }
  for (const [phase, times] of Object.entries(samples)) {
    times.sort((a, b) => a - b)
    assert.equal(times.length, 30)
    t.diagnostic(phase + ' median ' + ((times[14] + times[15]) / 2).toFixed(2) +
      ' ms, p95 ' + times[28].toFixed(2) + ' ms')
  }
  assert.deepEqual(errors, [])
})
