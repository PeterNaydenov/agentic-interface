// Daybook's manifest is public. Publish a smaller planning index with no
// bindings, asset paths, guided steps, current context or authorization.
export function summaryOf(entry) {
  const { id, kind, summary, scope, instanceInputs, input, requires, effects, completion } = entry
  const info = { id, kind, summary, scope, instanceInputs }
  if (kind === 'view' && entry.binding) info.renderable = true
  if (kind === 'operation' && entry.modes?.direct)
    info.direct = { input, requires, effects, completion }
  return info
}

// Access routes are reviewed data in the manifest. They describe how a host
// can reach the app, never credentials or code.
export async function publicIndex({ format, app, appVersion, build, summary, access, entries }) {
  const index = {
    format, app, appVersion, build, summary, access,
    entries: entries.filter(({ kind }) => ['model', 'operation', 'query', 'view'].includes(kind))
      .map((entry) => {
        const info = summaryOf(entry)
        if (entry.kind === 'model') info.schema = entry.schema
        if (entry.kind === 'query') info.input = entry.input
        return info
      })
  }
  // Serialize once so HTTP and in-page discovery omit the same optional keys.
  const text = JSON.stringify(index)
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  const revision = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  return { ...JSON.parse(text), revision }
}
