import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { check } from '../skills/agentic-interface/scripts/check.mjs'
import { weekly } from '../examples/todo/agent/runtime.js'
import Ajv from 'ajv'
import formats from 'ajv-formats'

const path = 'examples/todo/agent/manifest.json'
const write = (file, doc) => writeFileSync(file, JSON.stringify(doc))
function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'contract-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  return join(temp, 'manifest.json')
}

test('published model, projections and operation contracts agree', () => {
  const entries = check(path)
  const ajv = formats(new Ajv())
  const task = ajv.compile(entries.get('models.todo').schema)
  const create = entries.get('todos.create')
  const input = ajv.compile(create.input)
  const result = ajv.compile(create.result)
  const item = { id: '1', title: 'Coffee', listId: 'personal', completed: false, dueDate: null }
  assert(task(item))
  assert(!task({ ...item, dueDate: undefined }))
  assert(!task({ ...item, dueDate: '2025-02-29' }))
  assert(input({ title: item.title }))
  assert(!input(item))
  assert(!input({ title: '   ' }))
  assert(result({ id: item.id, title: item.title }))
  assert(!result(item))
})

test('model fields resolve through composition and malformed schemas fail', (t) => {
  const file = fixture(t)
  const doc = JSON.parse(readFileSync(path))
  const model = doc.entries[0]
  doc.entries = [model]
  model.schema = { allOf: [model.schema] }
  write(file, doc)
  assert.equal(check(file).size, 1)
  model.schema.propertees = {}
  write(file, doc)
  assert.throws(() => check(file), /propertees/)
})

test('portable skill example, evidence drift, broken links and duplicate IDs', (t) => {
  const file = fixture(t)
  const evidence = file + '.evidence'
  const text = readFileSync('skills/agentic-interface/references/resources.md', 'utf8')
  const doc = JSON.parse(text.split('```json')[1].split('```')[0])
  write(file, doc)
  write(evidence, { sources: { 'manifest.json': { reason: 'fixture', ids: ['inbox.count'] } } })
  check(file, evidence, true)
  check(file, evidence)
  doc.summary += ' changed'
  write(file, doc)
  assert.throws(() => check(file, evidence), /Stale evidence/)
  doc.entries[0].related = ['missing']
  write(file, doc)
  assert.throws(() => check(file), /Invalid reference/)
  doc.entries.push({ ...doc.entries[0], summary: 'duplicate' })
  write(file, doc)
  assert.throws(() => check(file), /Duplicate ID/)
})

test('split files must match the declared build and stay inside their folder', (t) => {
  const file = fixture(t)
  const doc = JSON.parse(readFileSync(path))
  const stub = doc.entries.find((e) => e.file)
  doc.entries = [stub]
  write(file, doc)
  const part = JSON.parse(readFileSync('examples/todo/agent/create.json'))
  write(join(file, '..', stub.file), { ...part, build: 'stale' })
  assert.throws(() => check(file), /Mismatched/)
  stub.file = '../other.json'
  write(file, doc)
  assert.throws(() => check(file), /pattern/)
})

test('UTC week includes Monday, excludes next Monday, undated and completed items', () => {
  const items = ['2025-12-28', '2025-12-29', '2026-01-04', '2026-01-05', null].map((dueDate) => ({
    dueDate,
    completed: false
  }))
  items.push({ dueDate: '2026-01-01', completed: true })
  assert.deepEqual(weekly(items, new Date('2026-01-04T22:00Z')), {
    count: 2,
    start: '2025-12-29',
    endExclusive: '2026-01-05',
    zone: 'UTC',
    listId: 'personal'
  })
})

test('sample version and recorded technologies match the lockfile', () => {
  const doc = JSON.parse(readFileSync(path))
  const lock = JSON.parse(readFileSync('package-lock.json'))
  const evidence = JSON.parse(readFileSync('examples/todo/evidence.json'))
  assert.equal(doc.build, 'daybook-' + lock.version)
  for (const [name, version] of Object.entries(evidence.libraries)) {
    assert.equal(lock.packages['node_modules/' + name].version, version)
  }
})
