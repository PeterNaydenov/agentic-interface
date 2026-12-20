import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

// The skill has no dependencies of its own. It uses the validator installed in
// the project being checked: beside the copied skill, or in the working directory.
async function load(name) {
  try {
    return (await import(name)).default
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    const local = createRequire(resolve(process.cwd(), 'package.json'))
    return (await import(pathToFileURL(local.resolve(name)).href)).default
  }
}
const Ajv = await load('ajv')
const formats = await load('ajv-formats')

const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
const schema = json(new URL('../references/manifest.schema.json', import.meta.url))
const validator = formats(new Ajv({ strictRequired: false }))
const valid = validator.compile(schema)

function validate(doc) {
  if (!valid(doc)) throw new Error(validator.errorsText(valid.errors, { separator: '\n' }))
}

// The published projection: schema, unique IDs and a revision that hashes
// the rest of the index exactly as served.
const indexer = formats(new Ajv({ strictRequired: false }))
indexer.addSchema(schema, 'manifest.schema.json')
const validIndex = indexer.compile(json(new URL('../references/public-index.schema.json', import.meta.url)))

export function checkIndex(file) {
  const index = json(file)
  if (!validIndex(index)) throw new Error(indexer.errorsText(validIndex.errors, { separator: '\n' }))
  const ids = new Set()
  for (const { id } of index.entries) {
    if (ids.has(id)) throw new Error('Duplicate ID: ' + id)
    ids.add(id)
  }
  const { revision, ...rest } = index
  const hash = createHash('sha256').update(JSON.stringify(rest)).digest('hex')
  if (hash !== revision) throw new Error('Revision does not match the index content: expected ' + hash)
  return index.entries.length
}

export function check(file, evidence, record = false) {
  const doc = json(file)
  validate(doc)
  const root = realpathSync(dirname(file))
  const entries = new Map()
  for (const stub of doc.entries) {
    const { id } = stub
    if (entries.has(id)) throw new Error('Duplicate ID: ' + id)
    let item = stub
    if (stub.file) {
      const path = realpathSync(resolve(root, stub.file))
      if (!path.startsWith(root + sep)) throw new Error('Outside resource directory: ' + path)
      const part = json(path)
      item = part.entry
      if (
        part.build !== doc.build ||
        item.file ||
        ['id', 'kind', 'summary', 'scope'].some((key) => item[key] !== stub[key])
      ) {
        throw new Error('Mismatched resource: ' + id)
      }
      validate({ ...doc, entries: [item] })
    }
    if (item.instanceInputs) {
      if (item.kind !== 'operation' || item.scope !== 'application' ||
          item.instanceInputs.some((key) => !Object.hasOwn(item.input?.properties ?? {}, key) ||
            item.input.required?.includes(key))) throw Error('Invalid instance inputs: ' + id)
    }
    for (const key of ['input', 'result', 'schema']) {
      if (item[key]) formats(new Ajv({ strictSchema: true, strictTypes: false })).compile(item[key])
    }
    entries.set(id, item)
  }

  function lookup(id, kind) {
    const target = entries.get(id)
    if (!target || (kind && target.kind !== kind)) throw new Error('Invalid reference: ' + id)
    return target
  }
  function field(model, key) {
    const seen = new Set()
    function declares(schema) {
      if (!schema || seen.has(schema)) return false
      seen.add(schema)
      if (Object.hasOwn(schema.properties ?? {}, key)) return true
      if (schema.$ref?.startsWith('#/')) {
        const path = schema.$ref
          .slice(2)
          .split('/')
          .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'))
        return declares(path.reduce((node, part) => node?.[part], model.schema))
      }
      return ['allOf', 'oneOf', 'anyOf'].some((k) => schema[k]?.some(declares))
    }
    if (!declares(model.schema)) {
      throw new Error('Unknown field: ' + model.id + '.' + key)
    }
  }
  // Controls are addressed by their own IDs. Guide steps and pointers use them.
  const controls = new Map()
  for (const item of entries.values()) {
    for (const control of item.controls ?? []) {
      if (controls.has(control.id) || entries.has(control.id)) throw new Error('Duplicate control: ' + control.id)
      controls.set(control.id, control)
      for (const key of control.operations ?? []) lookup(key, 'operation')
    }
  }
  const placeholders = (text) => [...(text ?? '').matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map((m) => m[1])
  for (const item of entries.values()) {
    if (item.kind !== 'operation' || !item.modes?.guided) continue
    const guide = entries.get(item.modes.guided.guide)
    const fields = new Set(Object.keys(item.input?.properties ?? {}))
    // A final `show` step can also use values from the saved result, such as its ID.
    const results = new Set([...fields, ...Object.keys(item.result?.properties ?? {})])
    for (const step of guide?.steps ?? []) {
      const known = step.action === 'show' ? results : fields
      for (const key of [...placeholders(step.instruction), ...placeholders(step.text)])
        if (!known.has(key)) throw new Error('Unknown guide value: ' + guide.id + ' {' + key + '}')
      if (!step.target) continue
      const control = controls.get(step.target.control)
      if (!control) throw new Error('Unknown control: ' + step.target.control)
      for (const key of placeholders(control.name))
        if (!Object.hasOwn(step.target.values ?? {}, key) && !known.has(key))
          throw new Error('Unresolved control name: ' + control.id + ' {' + key + '} in ' + guide.id)
      if (control.item && !known.has('id')) throw new Error('Item control needs an id input: ' + control.id)
    }
  }
  for (const item of entries.values()) {
    for (const key of item.related ?? []) lookup(key)
    for (const key of item.queries ?? []) lookup(key, 'query')
    for (const key of item.operations ?? []) lookup(key, 'operation')
    for (const key of item.views ?? []) lookup(key, 'view')
    if (item.modes?.guided) lookup(item.modes.guided.guide, 'guide')
    for (const key of item.identity ?? []) field(item, key)
    for (const link of item.relationships ?? []) {
      field(item, link.field)
      field(lookup(link.target, 'model'), link.targetField)
    }
  }
  if (evidence) {
    const log = json(evidence)
    const covered = new Set()
    const stale = []
    for (const [path, source] of Object.entries(log.sources)) {
      if (!source.reason || !source.ids?.length) throw new Error('Incomplete evidence: ' + path)
      for (const id of source.ids) {
        lookup(id)
        covered.add(id)
      }
      const bytes = readFileSync(resolve(dirname(evidence), path))
      const hash = createHash('sha256').update(bytes).digest('hex')
      if (record) source.sha256 = hash
      if (source.sha256 !== hash) stale.push(path + ' → ' + source.ids.join(', '))
    }
    for (const id of entries.keys()) if (!covered.has(id)) throw new Error('No evidence: ' + id)
    if (stale.length) throw new Error('Stale evidence:\n' + stale.join('\n'))
    if (record) writeFileSync(evidence, JSON.stringify(log, null, 2) + '\n')
  }
  return entries
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, evidence, flag, extra] = process.argv.slice(2)
  try {
    if (file === '--index') {
      if (!evidence || flag) throw new Error('Usage: node check.mjs --index agentic-interface.json')
      console.log('Verified public index with', checkIndex(evidence), 'entries')
    } else {
      if (!file || evidence?.startsWith('--') || (flag && flag !== '--record') || extra) {
        throw new Error('Usage: node check.mjs manifest.json [evidence.json [--record]]\n' +
          '       node check.mjs --index agentic-interface.json')
      }
      console.log('Verified', check(file, evidence, flag === '--record').size, 'entries')
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
