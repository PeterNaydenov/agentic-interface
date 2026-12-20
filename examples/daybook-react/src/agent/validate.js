// The JSON Schema subset used by the reviewed manifest's input contracts.
// The server repeats its own validation on every write.
const kinds = {
  string: (v) => typeof v === 'string',
  boolean: (v) => typeof v === 'boolean',
  integer: (v) => Number.isInteger(v),
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  null: (v) => v === null,
  array: Array.isArray,
  object: (v) => !!v && typeof v === 'object' && !Array.isArray(v)
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const known = new Set(['type', 'enum', 'const', 'pattern', 'format', 'minimum', 'maximum', 'properties', 'required',
  'additionalProperties', 'items', 'minItems', 'maxItems', 'uniqueItems', 'oneOf', 'anyOf', 'not', 'description', 'default'])

// Returns a list of problems; empty means valid.
export function validate(schema, value, path = '') {
  const errors = []
  const fail = (message) => errors.push((path || 'input') + ' ' + message)
  for (const key of Object.keys(schema)) if (!known.has(key)) throw Error('Unsupported schema keyword: ' + key)
  if (schema.type) {
    const types = [].concat(schema.type)
    if (!types.some((type) => kinds[type](value))) return [(path || 'input') + ' must be ' + types.join(' or ')]
  }
  if (schema.enum && !schema.enum.includes(value)) fail('must be one of ' + schema.enum.join(', '))
  if ('const' in schema && value !== schema.const) fail('must be ' + JSON.stringify(schema.const))
  if (typeof value === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) fail('must match ' + schema.pattern)
    if (schema.format === 'date' && !validDate(value)) fail('must be a YYYY-MM-DD date')
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) fail('must be at least ' + schema.minimum)
    if (schema.maximum !== undefined && value > schema.maximum) fail('must be at most ' + schema.maximum)
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) fail('needs at least ' + schema.minItems + ' items')
    if (schema.maxItems !== undefined && value.length > schema.maxItems) fail('allows at most ' + schema.maxItems + ' items')
    if (schema.uniqueItems && new Set(value.map((item) => JSON.stringify(item))).size !== value.length) fail('must not repeat items')
    if (schema.items) value.forEach((item, index) => errors.push(...validate(schema.items, item, path + '[' + index + ']')))
  }
  if (kinds.object(value)) {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) fail('needs ' + key)
    for (const [key, item] of Object.entries(value)) {
      const rule = schema.properties?.[key]
      if (rule) errors.push(...validate(rule, item, path ? path + '.' + key : key))
      else if (schema.additionalProperties === false) fail('does not allow ' + key)
    }
  }
  if (schema.oneOf && schema.oneOf.filter((option) => !validate(option, value, path).length).length !== 1)
    fail('must match exactly one form: ' + schema.oneOf.map((option) => (option.required ?? []).join('+')).join(' | '))
  if (schema.anyOf && !schema.anyOf.some((option) => !validate(option, value, path).length)) fail('matches no allowed form')
  if (schema.not && !validate(schema.not, value, path).length) fail('combines fields that exclude each other')
  return errors
}
