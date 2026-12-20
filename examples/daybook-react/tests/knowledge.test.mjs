// Reviewed knowledge: checker, evidence, public contract and well-known route.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { origin, root, startApp } from './harness.mjs'

const run = promisify(execFile)
const published = JSON.parse(readFileSync(join(root, 'tests/fixtures/published-index.json'), 'utf8'))

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

test('the skill checker accepts the manifest and evidence', async () => {
  const { stdout } = await run(process.execPath,
    ['../../skills/agentic-interface/scripts/check.mjs', 'agent/manifest.json', 'evidence.json'], { cwd: root })
  assert.match(stdout, /^Verified \d+ entries/)
})

test('the public index keeps the published contract', async () => {
  const response = await fetch(origin + '/.well-known/agentic-interface.json')
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /^application\/json/)
  const index = await response.json()
  const etag = response.headers.get('etag')
  assert.equal((await fetch(origin + '/.well-known/agentic-interface.json', { headers: { 'If-None-Match': etag } })).status, 304)
  for (const key of ['format', 'app', 'appVersion', 'summary']) assert.equal(index[key], published[key], key)
  assert.deepEqual(index.access, published.access)
  assert.deepEqual(index.entries.map((entry) => entry.id), published.entries.map((entry) => entry.id))
  for (const entry of published.entries) {
    const ours = index.entries.find((item) => item.id === entry.id)
    for (const key of ['kind', 'scope', 'input', 'schema', 'instanceInputs', 'renderable'])
      assert.deepEqual(ours[key], entry[key], entry.id + '.' + key)
    assert.deepEqual(ours.direct?.input, entry.direct?.input, entry.id + '.direct.input')
  }
  // Nothing private: no bindings, guides, controls or records.
  const text = JSON.stringify(index)
  for (const marker of ['"binding"', '"steps"', '"controls"', 'createVisible', 'places.list']) assert.ok(!text.includes(marker), marker)
})

test('the operating skill discovers the app from its URL alone', async () => {
  const { stdout } = await run(process.execPath,
    [join(root, '../../skills/use-agentic-interface/scripts/discover.mjs'), origin + '/'],
    { env: { ...process.env, AGENTIC_INTERFACE_CACHE_DIR: '' } })
  const index = JSON.parse(stdout)
  assert.equal(index.app, 'daybook')
  assert.deepEqual(index.access.map((route) => route.type), ['well-known', 'webmcp', 'page-hook', 'local-bridge'])
})

test('private files are not served in preview', async () => {
  for (const path of ['/evidence.json', '/agent/manifest.json', '/server/store.js']) {
    const body = await (await fetch(origin + path)).text()
    assert.ok(!body.includes('"sources"') && !body.includes('"binding"') && !body.includes('createDaybook'), path)
  }
})
