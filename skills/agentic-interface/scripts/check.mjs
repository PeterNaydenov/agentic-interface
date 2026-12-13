import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import Ajv from 'ajv'
import formats from 'ajv-formats'

const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
const schema = json(new URL('../references/manifest.schema.json', import.meta.url))
const validator = formats(new Ajv({ strictRequired: false }))
const valid = validator.compile(schema)

function validate(doc) {
  if (!valid(doc)) throw new Error(validator.errorsText(valid.errors, { separator: '\n' }))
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
        ['id', 'kind', 'summary'].some((key) => item[key] !== stub[key])
      ) {
        throw new Error('Mismatched resource: ' + id)
      }
      validate({ ...doc, entries: [item] })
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
    if (!file || evidence?.startsWith('--') || (flag && flag !== '--record') || extra) {
      throw new Error('Usage: node check.mjs manifest.json [evidence.json [--record]]')
    }
    console.log('Verified', check(file, evidence, flag === '--record').size, 'entries')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
