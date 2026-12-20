import { publicIndex } from './catalog.js'

// One immutable source per running page. Each session gets its own entry map.
let pending

async function load() {
  const response = await fetch(new URL('./manifest.json', import.meta.url), {
    credentials: 'omit', redirect: 'error'
  })
  if (!response.ok) throw Error('resource_unavailable')
  const manifest = await response.json()
  if (manifest.build !== __DAYBOOK_BUILD__ || manifest.appVersion !== __DAYBOOK_VERSION__ ||
      manifest.format !== 1 || manifest.app !== 'daybook' ||
      !Array.isArray(manifest.entries) || !manifest.entries.length) throw Error('incompatible_manifest')
  return { manifest, index: await publicIndex(manifest) }
}

export function forget() {
  pending = undefined
}

export function knowledge() {
  pending ??= load().catch((error) => {
    forget()
    throw error
  })
  return pending
}

export async function discover() {
  return structuredClone((await knowledge()).index)
}
