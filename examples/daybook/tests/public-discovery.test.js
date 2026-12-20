import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { discover, cachedIndex, routeTarget } from '../../../skills/use-agentic-interface/scripts/discover.mjs'
import { publicIndex } from '../agent/catalog.js'
import { countDueThisWeek } from '../agent/weekly.js'
import { launch } from './browser.js'

const cache = mkdtempSync(join(tmpdir(), 'public-catalog-'))
process.env.AGENTIC_INTERFACE_CACHE_DIR = cache
test.after(() => rmSync(cache, { force: true, recursive: true }))

const path = '/.well-known/agentic-interface.json'
const manifest = JSON.parse(readFileSync('agent/manifest.json'))
const built = JSON.parse(readFileSync('dist' + path))

test('plain static hosting needs one public request and no session or browser', async (t) => {
  const requests = []
  const server = createServer((req, res) => {
    requests.push({ path: req.url, headers: req.headers })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(built))
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const [a, b] = await Promise.all([discover(url), discover(url + '/?sensitive=123#draft')])
  assert.deepEqual(a, await publicIndex(manifest))
  assert.deepEqual(a, b)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].path, path)
  assert.equal(requests[0].headers.cookie, undefined)
  assert.equal(requests[0].headers.authorization, undefined)
  assert.deepEqual(a.access.map((route) => route.type), ['well-known', 'webmcp', 'page-hook', 'local-bridge'])
  assert.equal(a.access.find((route) => route.type === 'page-hook').name, 'provideAgent')
  assert(a.entries.find((entry) => entry.id === 'models.todo').schema.properties.dueDate)
  assert(a.entries.find((entry) => entry.id === 'todos.createMany').direct.input.properties.titles)
  assert(!a.entries.some((entry) => entry.kind === 'guide' || entry.kind === 'technology'))
  assert.doesNotMatch(JSON.stringify(a), /"binding"|"file"|"steps"|"availability"|Pick up coffee beans/)
  a.entries.length = 0
  assert.deepEqual(cachedIndex(url, b), b)
  for (const key of ['app', 'appVersion', 'format', 'build', 'revision'])
    assert.equal(cachedIndex(url, { ...b, [key]: 'other' }), undefined)
  assert.equal(cachedIndex('https://example.org', b), undefined)
  assert.equal(requests.length, 1)
})

test('revalidate by ETag and distinguish revisions even when the release version stays the same', async (t) => {
  const second = await publicIndex({ ...manifest, summary: 'Updated public catalog' })
  assert.notEqual(second.revision, built.revision)
  let current = built
  let fault
  let requests = 0
  const server = createServer((req, res) => {
    requests++
    if (fault) {
      res.writeHead(fault.status, { 'Content-Type': fault.type ?? 'application/json', Location: '/login' })
      return res.end(fault.body ?? '')
    }
    const etag = '"' + current.revision + '"'
    if (etag === req.headers['if-none-match']) return res.writeHead(304).end()
    res.writeHead(200, { ETag: etag, 'Content-Type': 'application/json' })
    res.end(JSON.stringify(current))
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  assert.deepEqual(await discover(url), built)
  assert.deepEqual(await discover(url), built)
  current = second
  assert.deepEqual(await discover(url), second)
  assert.deepEqual(cachedIndex(url, built), built)
  assert.deepEqual(cachedIndex(url, second), second)
  for (const [invalid, expected] of [
    [{ status: 403 }, /access_denied/],
    [{ status: 302 }, /discovery_failed/],
    [{ status: 200, type: 'text/html' }, /index_unavailable/],
    [{ status: 200, body: JSON.stringify({ ...built, entries: [built.entries[0], built.entries[0]] }) }, /invalid_index/],
    [{ status: 200, body: 'x'.repeat(524289) }, /index_too_large/]
  ]) {
    fault = invalid
    const before = requests
    await assert.rejects(discover(url), expected)
    assert.equal(requests, before + 1)
    assert.equal(cachedIndex(url, current), undefined)
  }
  fault = undefined
  assert.deepEqual(await discover(url), second)
  await assert.rejects(discover('https://user:pass@example.org/'), /unsupported_origin/)
  await assert.rejects(discover('file:///etc/hosts'), /unsupported_origin/)
})

test('typed access routes stay on the catalog origin and unknown route types are skipped', async (t) => {
  let served = built
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(served))
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const future = { type: 'carrier-pigeon', provides: ['session'], approval: 'user' }
  served = { ...built, access: [...built.access, future] }
  assert.deepEqual((await discover(url)).access, built.access)
  const hook = built.access.find((route) => route.type === 'page-hook')
  for (const bad of [
    { ...hook, url: 'http://169.254.169.254/latest/meta-data/' },
    { ...hook, url: '//evil.example/' },
    { ...hook, url: '/\\evil.example/' },
    { ...hook, url: 'javascript:alert(1)' },
    { ...hook, name: 'process.exit' },
    { ...hook, scopes: undefined },
    { ...hook, approval: 'maybe' },
    'page-hook'
  ]) {
    served = { ...built, access: [bad] }
    await assert.rejects(discover(url), /invalid_index/, JSON.stringify(bad))
  }
  assert.deepEqual(await routeTarget(url, hook), { url: url + '/' })
})

test('a public origin cannot be steered to loopback, link-local or newly private addresses', async () => {
  const route = { url: '/' }
  const as = (...addresses) => ({ resolver: async () => addresses.map((address) => ({ address })) })
  const origin = 'https://app.example.org'
  assert.deepEqual(await routeTarget(origin, route, as('93.184.216.34')),
    { url: origin + '/', addresses: ['93.184.216.34'] })
  for (const addresses of [['127.0.0.1'], ['93.184.216.34', '::1'], ['169.254.169.254'], ['fe80::1'],
    ['10.0.0.8'], ['192.168.1.1'], ['::ffff:127.0.0.1']]) {
    await assert.rejects(routeTarget(origin, route, as(...addresses)), /unsafe_route/, addresses.join())
  }
  await assert.rejects(routeTarget(origin, { url: 'https://other.example/' }, as('93.184.216.34')), /unsafe_route/)
  const intranet = 'https://192.168.1.5'
  assert.equal((await routeTarget(intranet, route)).url, intranet + '/')
})

test('the manifest schema rejects routes that leave the origin or lack required fields', async (t) => {
  const { check } = await import('../../../skills/agentic-interface/scripts/check.mjs')
  const { writeFileSync } = await import('node:fs')
  const dir = mkdtempSync(join(tmpdir(), 'routes-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const file = join(dir, 'manifest.json')
  const hook = manifest.access.find((route) => route.type === 'page-hook')
  const entries = manifest.entries.filter((entry) => entry.id === 'models.list')
  for (const bad of [
    { ...hook, url: 'https://evil.example/' }, { ...hook, url: '//evil.example/' },
    { ...hook, name: undefined }, { ...hook, scopes: undefined }, { ...hook, type: 'carrier-pigeon' },
    { ...hook, lifetime: '30 minutes' }, { ...hook, extra: true }
  ]) {
    writeFileSync(file, JSON.stringify({ ...manifest, access: [bad], entries }))
    assert.throws(() => check(file), undefined, JSON.stringify(bad))
  }
  writeFileSync(file, JSON.stringify({ ...manifest, entries }))
  assert.equal(check(file).size, entries.length)
})

test('an authorized host can bind just one query and always reads fresh state', () => {
  let reads = 0
  const task = { completed: false, dueDate: new Date().toISOString().slice(0, 10) }
  const list = { items() { reads++; return [task] } }
  assert.equal(countDueThisWeek(list, { invalid: true }).code, 'invalid')
  assert.equal(reads, 0)
  assert.equal(countDueThisWeek(list).count, 1)
  task.completed = true
  assert.equal(countDueThisWeek(list).count, 0)
  assert.equal(reads, 2)
})

for (const dev of [false, true]) {
  test((dev ? 'development' : 'production') + ' discovery is lazy and prepares the first command', async (t) => {
    const { page, url, errors } = await launch(t, { dev })
    const requests = []
    page.on('request', (req) => requests.push(new URL(req.url()).pathname))
    assert.deepEqual(await discover(url), built)
    await page.goto(url)
    await page.waitForFunction(() => !!window.provideAgent?.discover)
    assert(!requests.some((p) => /well-known|manifest|knowledge-|catalog-|\/agent\/|runtime-|channel-/.test(p)))
    const before = requests.length
    const [first, second] = await page.evaluate(async () => {
      const both = await Promise.all([window.provideAgent.discover(), window.provideAgent.discover()])
      both[0].entries.pop()
      return both
    })
    assert.deepEqual(second, built)
    assert.equal(first.entries.length, built.entries.length - 1)
    assert(!requests.slice(before).some((p) => /api\/todos|runtime[-.]|channel[-.]|create[-.]|snapshot[-.]/.test(p)))
    assert.equal(await page.locator('#revoke').isVisible(), false)
    page.once('dialog', (dialog) => dialog.accept())
    const { info, reply } = await page.evaluate(async () => {
      const agent = await window.provideAgent()
      const info = await agent.overview()
      const receipt = await agent.run('todos.create', { title: 'Prepared task' }, 'direct')
      const reply = await agent.status(receipt.requestId, true)
      await agent.close()
      return { info, reply }
    })
    assert.deepEqual(cachedIndex(url, info), built)
    assert.equal(reply.status, 'succeeded')
    assert(reply.evidence.verified)
    assert.equal(requests.filter((p) => /manifest.*\.json$/.test(p)).length, 1)
    assert(!requests.some((p) => /create.*\.json$/.test(p)))
    assert.deepEqual(errors, [])
  })
}
