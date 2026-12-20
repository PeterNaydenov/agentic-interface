// Optional Vercel UI SDK comparison, isolated from the app build.
import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { build } from 'vite'
import { launch } from './browser.js'

test('warm browser actions select the same completed rows', async (t) => {
  const root = process.env.BENCH_SDK
  assert(root, 'Set BENCH_SDK to an isolated SDK installation')
  const entry = resolve(root, 'daybook-bench.js')
  const [bundle] = await build({
    root, configFile: false, logLevel: 'silent',
    build: { write: false, lib: { entry, name: 'fixture', formats: ['iife'] } },
    plugins: [{
      name: 'test-component',
      resolveId(id) { if (id === entry) return entry },
      load(id) {
        if (id === entry) return `
          import '@ui-sdk/web/button'
          import { createAgent } from '@ui-sdk/core/agent'
          const control = document.createElement('ui-button')
          control.innerHTML = '<button>Show finished tasks</button>'
          const target = [...document.querySelectorAll('nav button')].find(el => el.textContent === 'Completed')
          control.addEventListener('action', () => target.click())
          document.body.append(control)
          window.ui = createAgent()
        `
      }
    }]
  })
  const { page, errors, url } = await launch(t)
  page.once('dialog', (dialog) => dialog.accept())
  await page.goto(url)
  await page.waitForFunction(() => !!window.provideAgent)
  await page.addScriptTag({ content: bundle.output[0].code })
  await page.waitForFunction(() => window.ui?.snapshot().some((c) => c.actions.includes('press')))
  const results = await page.evaluate(async () => {
    const session = await window.provideAgent()
    const { ref } = window.ui.snapshot().find((c) => c.label === 'Show finished tasks')
    const all = [...document.querySelectorAll('nav button')].find(el => el.textContent === 'All')
    const rows = () => [...document.querySelectorAll('#list li')].map((row) => row.dataset.id)
    const expected = (await session.read('todos.items', { filter: 'Completed' })).map((row) => row.id)
    const direct = async () => (await session.run('todos.filter', { filter: 'Completed' }, 'direct')).status === 'succeeded'
    const component = async () => (await window.ui.act({ steps: [{ ref, action: 'press' }] })).ok
    const samples = { direct: [], component: [], directDOM: [], componentDOM: [] }
    for (let i = 0; i < 132; i++) {
      for (const select of i % 2 ? [direct, component] : [component, direct]) {
        all.click()
        if (rows().length <= expected.length) throw Error('reset failed')
        document.body.getBoundingClientRect()
        let changed
        const observer = new MutationObserver(() => { changed ??= performance.now() })
        observer.observe(document.querySelector('#list'), { childList: true })
        const start = performance.now()
        const ok = await select()
        const visible = document.querySelector('#list > *').getClientRects().length > 0
        const elapsed = performance.now() - start
        observer.disconnect()
        if (!ok || !changed || !visible || document.querySelector('nav [aria-pressed=true]').textContent !== 'Completed' ||
          JSON.stringify(rows()) !== JSON.stringify(expected)) throw Error('filter failed ' + select.name)
        if (i >= 12) {
          samples[select.name].push(elapsed)
          samples[select.name + 'DOM'].push(changed - start)
        }
      }
    }
    await session.close()
    return samples
  })
  assert.deepEqual(errors, [])
  for (const [kind, samples] of Object.entries(results)) {
    samples.sort((a, b) => a - b)
    console.log({ kind, trials: samples.length, medianMs: (samples[59] + samples[60]) / 2, p95Ms: samples[113] })
  }
})
