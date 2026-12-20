import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { publicIndex } from '../agent/catalog.js'
import { launch } from './browser.js'

const run = promisify(execFile)
const helper = '../../skills/use-agentic-interface/scripts/discover.mjs'
const manifest = JSON.parse(readFileSync('agent/manifest.json'))
const first = await publicIndex(manifest)
const next = await publicIndex({ ...manifest, appVersion: 'next', build: 'next' })
const day = 86400000

async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'knowledge-cache-'))
  const state = { index: first, control: 'public, no-cache', requests: [] }
  const server = createServer((req, res) => {
    const etag = '"' + state.index.revision + '"'
    res.setHeader('ETag', etag)
    res.setHeader('Cache-Control', state.control)
    if (etag === req.headers['if-none-match']) {
      state.requests.push(304)
      return res.writeHead(304).end()
    }
    state.requests.push(200)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(state.index))
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const url = 'http://127.0.0.1:' + server.address().port
  const files = () => readdirSync(dir).map((name) => join(dir, name))
  const env = { AGENTIC_INTERFACE_CACHE_DIR: dir }
  const visit = async () => JSON.parse((await run(process.execPath, [helper, url], { env })).stdout)
  const lookup = async ({ format, app, appVersion, build, revision }) => {
    const identity = JSON.stringify({ format, app, appVersion, build, revision })
    const code = `import {cachedIndex} from '${helper}';
      console.log(JSON.stringify(cachedIndex(process.argv[1],JSON.parse(process.argv[2])) ?? null))`
    return JSON.parse((await run(process.execPath,
      ['--input-type=module', '-e', code, url, identity], { env })).stdout)
  }
  return { state, files, visit, lookup, env }
}

test('fresh processes reuse validators, retain older versions and renew only the one used', async (t) => {
  const { state, files, visit, lookup } = await fixture(t)
  assert.deepEqual(await visit(), first)
  const [previous] = files()
  assert.deepEqual(await visit(), first)
  state.index = next
  assert.deepEqual(await visit(), next)
  assert.deepEqual(state.requests, [200, 304, 200])
  assert.equal(files().length, 2)
  const recent = files().find((name) => name !== previous)
  const old = new Date(Date.now() - 29 * day)
  for (const file of files()) utimesSync(file, old, old)
  assert.equal(await lookup({ ...first, appVersion: next.appVersion }), null)
  assert.deepEqual(await lookup(first), first)
  assert(statSync(previous).mtimeMs > Date.now() - day)
  assert(statSync(recent).mtimeMs < Date.now() - 28 * day)
  assert.equal(state.requests.length, 3)
  const expired = new Date(Date.now() - 31 * day)
  utimesSync(recent, expired, expired)
  assert.equal(await lookup(next), null)
  assert.deepEqual(files(), [previous])
  state.index = first
  assert.deepEqual(await visit(), first)
  assert.equal(state.requests.at(-1), 304)
  utimesSync(previous, expired, expired)
  assert.deepEqual(await visit(), first)
  assert.equal(state.requests.at(-1), 200)
})

test('corrupt cache, restricted responses and disabled storage never supply stale knowledge', async (t) => {
  const { state, files, visit, lookup, env } = await fixture(t)
  await visit()
  writeFileSync(files()[0], 'broken')
  assert.deepEqual(await visit(), first)
  assert.deepEqual(state.requests, [200, 200])
  state.control = 'no-store'
  assert.deepEqual(await visit(), first)
  assert.equal(state.requests.at(-1), 304)
  assert.equal(await lookup(first), null)
  assert.deepEqual(files(), [])
  state.control = 'private'
  assert.deepEqual(await visit(), first)
  assert.deepEqual(files(), [])
  env.AGENTIC_INTERFACE_CACHE_DIR = ''
  state.control = 'public'
  assert.deepEqual(await visit(), first)
  assert.deepEqual(files(), [])
})

test('reopening Daybook uses the browser HTTP cache for its immutable public manifest', async (t) => {
  const { page, url } = await launch(t)
  const context = page.context()
  async function prepare(tab) {
    await tab.goto(url)
    await tab.waitForFunction(() => !!window.provideAgent?.discover)
    return tab.evaluate(async () => {
      const transfer = () => performance.getEntriesByType('resource')
        .filter((entry) => entry.name.includes('/assets/manifest-')).map((entry) => entry.transferSize)
      const before = transfer()
      const index = await window.provideAgent.discover()
      return { before, index, after: transfer() }
    })
  }
  const cold = await prepare(page)
  assert.deepEqual(cold.before, [])
  assert.deepEqual(cold.index, first)
  assert(cold.after[0] > 0)
  await page.close()
  const warm = await prepare(await context.newPage())
  assert.deepEqual(warm.before, [])
  assert.deepEqual(warm.index, first)
  assert.deepEqual(warm.after, [0])
})
