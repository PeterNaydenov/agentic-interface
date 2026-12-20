// Compare Daybook implementations built on different UI stacks. Each app is a
// separate project. This harness builds them, serves each production build
// with its own copy of the same local backend and measures the same scenarios
// in the same browser. Results go to results/<date>.json and RESULTS.md.
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { gzipSync, brotliCompressSync } from 'node:zlib'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { compare } from './compare.mjs'
import { report } from './report.mjs'

const here = new URL('.', import.meta.url).pathname
const { values: args } = parseArgs({
  options: {
    apps: { type: 'string', default: 'morph=../daybook,react=../daybook-react' },
    only: { type: 'string', default: 'size,load,interaction,memory,agent' },
    'no-build': { type: 'boolean', default: false },
    quick: { type: 'boolean', default: false },
    out: { type: 'string', default: 'results' },
    compare: { type: 'string' },
    name: { type: 'string' }
  }
})
const apps = args.apps.split(',').map((pair, index) => {
  const [name, dir] = pair.split('=')
  return { name, dir: resolve(here, dir), port: 5401 + index }
})
const only = new Set(args.only.split(','))
const quick = args.quick
const runs = { load: quick ? 3 : 10, mobile: quick ? 2 : 5, filter: quick ? 3 : 10, toggle: quick ? 3 : 10, create: quick ? 2 : 5 }
const sizes = quick ? [7, 1000] : [7, 1000, 10000]

// ---------- statistics ----------
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const p90 = (xs) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(xs.length * 0.9) - 1)]
const summary = (xs) => ({ median: round(median(xs)), p90: round(p90(xs)), runs: xs.length })
const round = (x) => Math.round(x * 100) / 100

// ---------- data ----------
function seed(count) {
  const day = (offset) => {
    const d = new Date()
    d.setUTCDate(d.getUTCDate() + offset)
    return d.toISOString().slice(0, 10)
  }
  const items = Array.from({ length: count }, (_, i) => ({
    id: randomUUID(),
    listId: 'personal',
    title: 'Task ' + (i + 1),
    completed: i % 3 === 2,
    dueDate: i % 4 === 3 ? null : day((i % 9) - 2)
  }))
  return { items, receipts: {}, removed: {} }
}

// ---------- servers ----------
async function serve(app, data) {
  const temp = mkdtempSync(join(tmpdir(), 'daybook-bench-'))
  const file = join(temp, 'list.json')
  writeFileSync(file, JSON.stringify(data))
  const child = spawn('npx', ['vite', 'preview', '--port', String(app.port), '--strictPort'], {
    cwd: app.dir, env: { ...process.env, TODO_DATA: file }, stdio: ['ignore', 'pipe', 'pipe']
  })
  let log = ''
  child.stdout.on('data', (chunk) => { log += chunk })
  child.stderr.on('data', (chunk) => { log += chunk })
  const url = 'http://127.0.0.1:' + app.port + '/'
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url + 'api/todos')).ok) break
    } catch {}
    if (child.exitCode !== null) throw Error(app.name + ' preview exited:\n' + log)
    await new Promise((r) => setTimeout(r, 100))
  }
  return {
    url,
    async stop() {
      child.kill('SIGTERM')
      await new Promise((r) => child.exitCode !== null ? r() : child.once('exit', r))
      rmSync(temp, { recursive: true, force: true })
    }
  }
}

// ---------- size ----------
function compressed(bytes) {
  return { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length, brotli: brotliCompressSync(bytes).length }
}
function add(total, part) {
  for (const key of Object.keys(part)) total[key] = (total[key] ?? 0) + part[key]
  return total
}
function measureSize(app) {
  const dist = join(app.dir, 'dist')
  const html = readFileSync(join(dist, 'index.html'), 'utf8')
  const initial = new Set([...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]))
  const result = { initialJs: {}, initialCss: {}, lazyJs: {}, lazyJson: {}, files: { initial: [...initial], lazy: [] } }
  for (const name of readdirSync(join(dist, 'assets'))) {
    const path = 'assets/' + name
    const bytes = readFileSync(join(dist, path))
    const size = compressed(bytes)
    if (initial.has(path)) add(name.endsWith('.css') ? result.initialCss : result.initialJs, size)
    else if (name.endsWith('.js')) { add(result.lazyJs, size); result.files.lazy.push(path) }
    else if (name.endsWith('.json')) { add(result.lazyJson, size); result.files.lazy.push(path) }
  }
  result.html = compressed(Buffer.from(html))
  return result
}

// The live list, so each measurement expects what the server holds now.
async function current(server) {
  const items = await (await fetch(server.url + 'api/todos')).json()
  return { count: items.length, completed: items.filter((i) => i.completed).length }
}

// ---------- browser helpers ----------
// Recorded inside the page before any app script runs: the moment the list
// shows every expected row, after layout.
function readyProbe(expected) {
  window.__bench = { ready: undefined }
  const check = () => {
    const rows = document.querySelectorAll('#list li').length
    if (window.__bench.ready === undefined && rows === expected) {
      document.body.offsetHeight
      window.__bench.ready = performance.now()
      observer.disconnect()
    }
  }
  const observer = new MutationObserver(check)
  observer.observe(document, { childList: true, subtree: true })
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.__bench.lcp = entry.startTime
  }).observe({ type: 'largest-contentful-paint', buffered: true })
}

async function throttle(page, profile) {
  const cdp = await page.context().newCDPSession(page)
  if (profile === 'mobile') {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await cdp.send('Network.enable')
    // Lighthouse mobile: 150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up.
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8
    })
  }
  return cdp
}

async function measureLoad(browser, server, profile) {
  const { count } = await current(server)
  const context = await browser.newContext()
  const page = await context.newPage()
  await throttle(page, profile)
  await page.addInitScript(readyProbe, count)
  await page.goto(server.url)
  await page.waitForFunction(() => window.__bench.ready !== undefined, null, { timeout: 120000 })
  await page.waitForTimeout(100)
  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0]
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime
    const bytes = performance.getEntriesByType('resource').reduce((sum, r) => sum + r.transferSize, nav.transferSize)
    return { fcp, lcp: window.__bench.lcp, ready: window.__bench.ready,
      domContentLoaded: nav.domContentLoadedEventEnd, bytes }
  })
  await context.close()
  return metrics
}

async function measureMemory(browser, server) {
  const { count } = await current(server)
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.addInitScript(readyProbe, count)
  await page.goto(server.url)
  await page.waitForFunction(() => window.__bench.ready !== undefined, null, { timeout: 120000 })
  const cdp = await context.newCDPSession(page)
  await cdp.send('HeapProfiler.collectGarbage')
  await cdp.send('Performance.enable')
  const { metrics } = await cdp.send('Performance.getMetrics')
  const value = (name) => metrics.find((m) => m.name === name)?.value
  await context.close()
  return { heapMB: round(value('JSHeapUsedSize') / 2 ** 20), domNodes: value('Nodes'), listeners: value('JSEventListeners') }
}

// Runs in the page. Measures from the action until the DOM satisfies `done`,
// then forces style and layout (`dom`), and until the next frame (`frame`).
const inPage = `
window.__measure = async (act, done) => {
  const start = performance.now()
  act()
  await new Promise((resolve) => {
    if (done()) return resolve()
    const observer = new MutationObserver(() => { if (done()) { observer.disconnect(); resolve() } })
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  })
  document.body.offsetHeight
  const dom = performance.now() - start
  await new Promise((resolve) => requestAnimationFrame(() => {
    const channel = new MessageChannel()
    channel.port1.onmessage = resolve
    channel.port2.postMessage(0)
  }))
  return { dom, frame: performance.now() - start }
}
window.__filter = (name, expected) => window.__measure(
  () => [...document.querySelectorAll('nav button')].find((b) => b.textContent === name).click(),
  () => document.querySelector('nav [aria-pressed=true]')?.textContent === name &&
    (expected === 0 ? !!document.querySelector('#list .empty') : document.querySelectorAll('#list li').length === expected))
window.__toggle = (index) => {
  const id = document.querySelectorAll('#list li')[index].dataset.id
  const box = () => document.querySelector('#list li[data-id="' + id + '"] input')
  const target = !box().checked
  return window.__measure(() => box().click(), () => box()?.checked === target && !box().disabled)
}
window.__open = () => window.__measure(() => document.querySelector('#new').click(),
  () => document.activeElement?.id === 'title')
window.__create = (title) => window.__measure(() => {
  const input = document.querySelector('#title')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, title)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  document.querySelector('#editor form').requestSubmit()
}, () => !document.querySelector('#editor form') &&
  [...document.querySelectorAll('#list .title')].some((t) => t.textContent === title))
`

async function measureInteractions(browser, server, profile) {
  const { count, completed } = await current(server)
  const context = await browser.newContext()
  const page = await context.newPage()
  await throttle(page, profile === 'cpu4x' ? 'cpu' : 'none')
  if (profile === 'cpu4x') {
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  await page.addInitScript(readyProbe, count)
  await page.addInitScript({ content: inPage })
  await page.goto(server.url)
  await page.waitForFunction(() => window.__bench.ready !== undefined, null, { timeout: 120000 })
  const result = { filterCompleted: [], filterOpen: [], filterAll: [], toggle: [], openForm: [], create: [] }
  for (let i = 0; i < runs.filter; i++) {
    result.filterCompleted.push(await page.evaluate(([n]) => window.__filter('Completed', n), [completed]))
    result.filterOpen.push(await page.evaluate(([n]) => window.__filter('Open', n), [count - completed]))
    result.filterAll.push(await page.evaluate(([n]) => window.__filter('All', n), [count]))
  }
  for (let i = 0; i < runs.toggle; i++) {
    result.toggle.push(await page.evaluate(() => window.__toggle(0)))
    result.toggle.push(await page.evaluate(() => window.__toggle(0)))
  }
  for (let i = 0; i < runs.create; i++) {
    result.openForm.push(await page.evaluate(() => window.__open()))
    result.create.push(await page.evaluate((t) => window.__create(t), 'Benchmark ' + i))
    await page.waitForFunction(() => !document.querySelector('#new').disabled)
  }
  await context.close()
  const out = {}
  for (const [key, list] of Object.entries(result)) {
    out[key] = { dom: summary(list.map((m) => m.dom)), frame: summary(list.map((m) => m.frame)) }
  }
  return out
}

// Agent operations through each app's own in-page session (page-hook route).
async function measureAgent(browser, server) {
  const { count } = await current(server)
  const context = await browser.newContext()
  const page = await context.newPage()
  page.on('dialog', (dialog) => dialog.accept())
  await page.addInitScript(readyProbe, count)
  await page.goto(server.url)
  await page.waitForFunction(() => window.__bench.ready !== undefined, null, { timeout: 120000 })
  const available = await page.evaluate(() => typeof window.provideAgent === 'function')
  if (!available) {
    await context.close()
    return { available: false }
  }
  // Approve the session the way a person would: window.confirm, or the app's
  // own dialog with an "Allow" button. Approval is outside the measurements.
  await page.evaluate(() => { window.provideAgent().then((agent) => { window.__agent = agent }) })
  for (let i = 0; i < 200 && !(await page.evaluate(() => !!window.__agent)); i++) {
    const allow = page.locator('dialog[open] button', { hasText: /^Allow/ })
    if (await allow.count()) await allow.first().click()
    await page.waitForTimeout(50)
  }
  const times = await page.evaluate(async (n) => {
    const agent = window.__agent
    if (!agent) throw Error('agent session was not approved')
    // Follow a pending run to its final state, as an operating agent would.
    // Daybook's status(id, true) waits for completion; otherwise poll.
    const settle = async (reply) => {
      while (reply.status === 'pending') {
        reply = await agent.status(reply.requestId, true)
        if (reply.status === 'pending') await new Promise((r) => setTimeout(r, 1))
      }
      return reply
    }
    const t = async (fn) => {
      const start = performance.now()
      let value = await fn()
      if (value?.requestId) value = await settle(value)
      return { ms: performance.now() - start, value }
    }
    const out = {}
    out.overview = (await t(() => agent.overview())).ms
    out.describe = (await t(() => agent.describe('todos.create'))).ms
    const read = []; const filter = []; const create = []; const batch = []; const render = []
    for (let i = 0; i < n; i++) {
      read.push((await t(() => agent.read('todos.items', { filter: 'Open' }))).ms)
      const f = await t(() => agent.run('todos.filter', { filter: i % 2 ? 'All' : 'Completed' }, 'direct'))
      if (f.value.status !== 'succeeded') throw Error('filter ' + JSON.stringify(f.value))
      filter.push(f.ms)
      const c = await t(() => agent.run('todos.create', { title: 'Agent ' + i }, 'direct'))
      if (c.value.status !== 'succeeded') throw Error('create ' + JSON.stringify(c.value))
      create.push(c.ms)
      const titles = ['Agent ' + i]
      const b = await t(() => agent.run('todos.setCompletedMany', { titles, completed: true }, 'direct'))
      if (b.value.status !== 'succeeded') throw Error('batch ' + JSON.stringify(b.value))
      batch.push(b.ms)
      const r = await t(() => agent.render('views.todoList', { filter: 'Open' }))
      render.push(r.ms)
    }
    await agent.run('todos.filter', { filter: 'All' }, 'direct')
    return { ...out, read, filter, create, batch, render }
  }, quick ? 3 : 10)
  await context.close()
  const out = { available: true, overview: round(times.overview), describe: round(times.describe) }
  for (const key of ['read', 'filter', 'create', 'batch', 'render']) out[key] = summary(times[key])
  return out
}

// ---------- main ----------
const results = { date: new Date().toISOString(), node: process.version, platform: process.platform + ' ' + process.arch, apps: {} }
const browser = await chromium.launch()
results.browser = browser.version()
try {
  for (const app of apps) {
    // Relative to this folder, so saved runs carry no local user paths.
    const entry = results.apps[app.name] = { dir: relative(here, app.dir) || '.' }
    if (!args['no-build']) {
      console.error(`[${app.name}] building`)
      execFileSync('npm', ['run', 'build'], { cwd: app.dir, stdio: 'ignore' })
    }
    if (only.has('size')) entry.size = measureSize(app)
    for (const count of sizes) {
      const data = seed(count)
      const server = await serve(app, data)
      try {
        console.error(`[${app.name}] ${count} tasks`)
        const at = entry[count] = {}
        if (only.has('load')) {
          at.load = {}
          for (const profile of count > 1000 ? ['desktop'] : ['desktop', 'mobile']) {
            const list = []
            for (let i = 0; i < (profile === 'mobile' ? runs.mobile : runs.load); i++)
              list.push(await measureLoad(browser, server, profile))
            at.load[profile] = Object.fromEntries(['fcp', 'lcp', 'domContentLoaded', 'ready', 'bytes']
              .map((key) => [key, summary(list.map((m) => m[key]).filter((v) => v !== undefined))]))
          }
        }
        if (only.has('memory')) at.memory = await measureMemory(browser, server)
        if (only.has('interaction')) {
          at.interaction = { desktop: await measureInteractions(browser, server, 'desktop') }
          if (count >= 1000) at.interaction.cpu4x = await measureInteractions(browser, server, 'cpu4x')
        }
        if (only.has('agent') && count <= 1000) at.agent = await measureAgent(browser, server)
      } finally {
        await server.stop()
      }
    }
  }
} finally {
  await browser.close()
}

// An absolute --out path is used as is; a relative one is inside this folder.
const outDir = resolve(here, args.out)
mkdirSync(outDir, { recursive: true })
const stamp = results.date.slice(0, 10) + (args.name ? '-' + args.name : '')
writeFileSync(join(outDir, stamp + '.json'), JSON.stringify(results, null, 2) + '\n')
// Only the default results folder updates the readable report.
if (outDir === resolve(here, 'results')) writeFileSync(join(here, 'RESULTS.md'), report(results))
console.log(report(results))
// Compare with an earlier saved run, metric by metric.
if (args.compare) {
  const text = compare(JSON.parse(readFileSync(resolve(args.compare), 'utf8')), results)
  writeFileSync(join(here, 'COMPARISON.md'), text)
  console.log(text)
}

