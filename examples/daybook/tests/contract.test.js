import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { check, checkIndex } from '../../../skills/agentic-interface/scripts/check.mjs'
import { weekly } from '../agent/runtime.js'
import Ajv from 'ajv'
import formats from 'ajv-formats'

const path = 'agent/manifest.json'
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
  const batch = entries.get('todos.setCompletedMany')
  const select = ajv.compile(batch.input)
  const choice = { titles: ['Step 1', 'Step 2'], completed: true, filter: 'Completed' }
  assert(select(choice))
  assert(!select({ ...choice, ids: ['1', '2'] }))
  assert(!select({ ...choice, titles: ['Step 1', 'Step 1'] }))
  assert(!select({ ...choice, titles: [] }))
  assert(ajv.compile(batch.result)({ ids: ['1', '2'], completed: true, filter: 'Completed' }))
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
  const text = readFileSync('../../skills/agentic-interface/references/resources.md', 'utf8')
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
  const part = JSON.parse(readFileSync('agent/create.json'))
  write(join(file, '..', stub.file), { ...part, build: 'stale' })
  assert.throws(() => check(file), /Mismatched/)
  write(join(file, '..', stub.file), { ...part, entry: { ...part.entry, scope: 'application' } })
  assert.throws(() => check(file), /Mismatched/)
  stub.file = '../other.json'
  write(file, doc)
  assert.throws(() => check(file), /pattern/)
})

test('only optional application inputs can be restricted to an instance', (t) => {
  const file = fixture(t)
  const doc = JSON.parse(readFileSync(path))
  const batch = doc.entries.find((entry) => entry.id === 'todos.setCompletedMany')
  doc.entries = [batch]
  for (const [scope, instanceInputs] of [['application', ['completed']], ['application', ['missing']],
    ['instance', ['filter']], ['application', ['filter', 'filter']], ['global', ['filter']]]) {
    Object.assign(batch, { scope, instanceInputs })
    write(file, doc)
    assert.throws(() => check(file), /Invalid instance inputs|duplicate|allowed values/)
  }
})

test('callable entries must declare scope, so headless use is never inferred', (t) => {
  const file = fixture(t)
  const doc = JSON.parse(readFileSync(path))
  for (const id of ['todos.create', 'todos.items', 'views.todoRow', 'places.list']) {
    const entry = doc.entries.find((item) => item.id === id)
    const { scope, ...unscoped } = entry
    write(file, { ...doc, entries: [unscoped] })
    assert.throws(() => check(file), /scope/, id)
  }
})

test('guide steps target declared controls and every name value has a source', (t) => {
  const file = fixture(t)
  const original = JSON.parse(readFileSync(path))
  write(join(file, '..', 'create.json'), JSON.parse(readFileSync('agent/create.json')))
  const variants = [
    [(doc) => { doc.entries.find((e) => e.id === 'guides.filter').steps[0].target.control = 'list.missing' }, /Unknown control/],
    [(doc) => { delete doc.entries.find((e) => e.id === 'guides.change').steps[0].target.values }, /Unresolved control name/],
    [(doc) => { doc.entries.find((e) => e.id === 'guides.filter').steps[0].instruction = 'Choose {colour}.' }, /Unknown guide value/],
    [(doc) => { const place = doc.entries.find((e) => e.id === 'places.list'); place.controls.push({ ...place.controls[0] }) }, /Duplicate control/],
    [(doc) => { doc.entries.find((e) => e.id === 'todos.items').controls = [{ id: 'x', role: 'button', purpose: 'X' }] }, /kind|const/],
    [(doc) => { doc.entries.find((e) => e.id === 'places.list').controls[0].operations = ['todos.nothing'] }, /Invalid reference/]
  ]
  for (const [change, expected] of variants) {
    const doc = structuredClone(original)
    change(doc)
    write(file, doc)
    assert.throws(() => check(file), expected)
  }
  write(file, original)
  assert.equal(check(file).size, original.entries.length)
})

test('a catalog with hundreds of entries validates and projects to a bounded index', async (t) => {
  const { publicIndex } = await import('../agent/catalog.js')
  const file = fixture(t)
  const doc = JSON.parse(readFileSync(path))
  const query = doc.entries.find((entry) => entry.id === 'todos.items')
  const extra = Array.from({ length: 400 }, (_, i) => ({ ...query, id: 'bulk.query' + i, related: undefined }))
  doc.entries.push(...extra)
  write(file, doc)
  write(join(file, '..', 'create.json'), JSON.parse(readFileSync('agent/create.json')))
  const started = performance.now()
  assert.equal(check(file).size, doc.entries.length)
  const index = await publicIndex(doc)
  assert(index.entries.length > 400)
  assert(Buffer.byteLength(JSON.stringify(index)) < 1024 * 1024)
  t.diagnostic('400 extra entries checked and projected in ' + (performance.now() - started).toFixed(0) + ' ms')
})

test('the built public index matches its schema and its revision hashes the content', (t) => {
  const file = fixture(t)
  const built = JSON.parse(readFileSync('dist/.well-known/agentic-interface.json'))
  write(file, built)
  assert.equal(checkIndex(file), built.entries.length)
  const { revision, ...rest } = built
  for (const [change, expected] of [
    [(doc) => { doc.summary += ' changed' }, /Revision does not match/],
    [(doc) => { doc.entries[0].binding = 'private' }, /additional properties/],
    [(doc) => { doc.entries.push({ ...doc.entries[0] }) }, /Duplicate ID/],
    [(doc) => { doc.entries.find((e) => e.kind === 'operation').schema = {} }, /must NOT be valid|not/]
  ]) {
    const doc = structuredClone({ ...rest, revision })
    change(doc)
    write(file, doc)
    assert.throws(() => checkIndex(file), expected)
  }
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
  const evidence = JSON.parse(readFileSync('evidence.json'))
  assert.equal(doc.appVersion, lock.version)
  assert.equal(doc.build, 'daybook-' + lock.version)
  for (const [name, version] of Object.entries(evidence.libraries)) {
    assert.equal(lock.packages['node_modules/' + name].version, version)
  }
})

test('every reviewed command matches its public binding, modes, checks and input examples', async () => {
  const { commands } = await import('../agent/commands.js')
  const entries = check(path)
  const ajv = formats(new Ajv())
  const selection = crypto.randomUUID()
  const samples = {
    'todos.create': { title: 'Coffee' },
    'todos.createMany': { mutationId: selection, titles: ['Coffee', 'Coffee'] },
    'todos.restore': { recoveryId: selection },
    'todos.filter': { filter: 'Completed' },
    'todos.moveToTop': { title: 'Coffee' },
    'todos.moveAfter': { id: 'a', afterId: 'b' },
    'todos.setCompleted': { id: 'a', completed: true },
    'todos.setCompletedMany': { selection, completed: true, filter: 'Open' },
    'todos.setDueDate': { selection, dueDate: null },
    'todos.deleteMany': { selection }
  }
  const ops = [...entries.values()].filter((entry) => entry.kind === 'operation')
  assert.equal(ops.length, Object.keys(commands).length)
  for (const entry of ops) {
    const command = commands[entry.id]
    const good = samples[entry.id]
    const published = ajv.compile(entry.input)
    assert.equal(entry.modes.direct.binding, command.binding)
    assert.equal(entry.modes.guided?.check, command.guidedCheck)
    assert.equal(entry.completion.check, command.check)
    assert(published(good), entry.id)
    for (const value of [good, {}, null, { ...good, extra: true }, { ...good, selection: 'bad' },
      { ...good, titles: ['ok', ' '] }, { ...good, ids: ['a'] }]) {
      assert.equal(command.validate(value), published(value), entry.id + ' ' + JSON.stringify(value))
    }
  }
})
