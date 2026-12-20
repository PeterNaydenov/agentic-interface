// Optional Node host helper. Only fetch the public index at the supplied
// origin. No page navigation, cookies, redirects, pairing or application calls.
import { clearOrigin, discard, lookup, store } from './cache.mjs'
import { pathToFileURL } from 'node:url'
import { lookup as resolveName } from 'node:dns/promises'
import { isIP } from 'node:net'

const path = '/.well-known/agentic-interface.json'
const pending = new Map()
const text = (value) => typeof value === 'string' && value.trim().length > 0

// Address classes, from most to least reachable by a public website.
const classes = ['public', 'private', 'link-local', 'loopback']

function classify(address) {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:(?=\d+\.)/, '')
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number)
    if (a === 127 || a === 0) return 'loopback'
    if (a === 169 && b === 254) return 'link-local'
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)) return 'private'
    return 'public'
  }
  if (isIP(ip) === 6) {
    if (ip === '::1' || ip === '::') return 'loopback'
    if (/^fe[89ab]/.test(ip)) return 'link-local'
    if (/^f[cd]/.test(ip)) return 'private'
    return 'public'
  }
}

// The most local class among all addresses a name resolves to.
const worst = (list) => list.reduce((a, b) => classes.indexOf(b) > classes.indexOf(a) ? b : a, 'public')
const loopbackName = (host) => host === 'localhost' || host.endsWith('.localhost') || classify(host) === 'loopback'

async function network(host, resolver = resolveName) {
  if (loopbackName(host)) return 'loopback'
  if (host.endsWith('.local')) return 'private'
  const literal = classify(host)
  if (literal) return literal
  return worst((await resolver(host, { all: true, verbatim: true })).map(({ address }) => classify(address) ?? 'public'))
}

// Typed access routes. Unknown types are skipped. A known route that is
// malformed or leaves the catalog's origin invalidates the whole catalog.
const routeTypes = new Set(['well-known', 'webmcp', 'page-hook', 'local-bridge'])
const listOf = (value, allowed) => Array.isArray(value) && value.length > 0 &&
  new Set(value).size === value.length && value.every((item) => allowed.includes(item))

function routes(access, origin) {
  if (access === undefined) return undefined
  if (!Array.isArray(access)) throw Error('invalid_index')
  const kept = []
  for (const route of access) {
    if (!route || typeof route !== 'object' || Array.isArray(route)) throw Error('invalid_index')
    if (!routeTypes.has(route.type)) continue
    const valid = listOf(route.provides, ['knowledge', 'session']) &&
      ['none', 'user'].includes(route.approval) &&
      (route.scopes === undefined ? !route.provides.includes('session') : listOf(route.scopes, ['application', 'instance'])) &&
      (route.network === undefined || ['any', 'loopback'].includes(route.network)) &&
      (route.lifetime === undefined || /^P(?=\d|T\d)(\d+D)?(T(\d+H)?(\d+M)?(\d+S)?)?$/.test(route.lifetime)) &&
      (route.type !== 'page-hook' || /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(route.name)) &&
      (route.type !== 'webmcp' || /^[A-Za-z0-9_.-]{1,64}$/.test(route.tool)) &&
      (route.url === undefined || sameOrigin(route.url, origin))
    if (!valid) throw Error('invalid_index')
    kept.push(route)
  }
  return kept
}

function sameOrigin(path, origin) {
  if (typeof path !== 'string' || path.length > 512 || !/^\/(?![/\\])[^\s\\]*$/.test(path)) return false
  return new URL(path, origin).origin === origin
}

const checker = (origin) => (index) => {
  check(index)
  const access = routes(index.access, origin)
  return access === undefined ? index : { ...index, access }
}

function originOf(url) {
  const target = new URL(url)
  if (target.username || target.password || (target.protocol !== 'https:' &&
      !(target.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))))
    throw Error('unsupported_origin')
  return target.origin
}

function check(index) {
  if (index?.format !== 1 || (index.appVersion !== undefined && !text(index.appVersion)) ||
      ![index.app, index.build, index.revision, index.summary].every(text) ||
      !Array.isArray(index.entries) || !index.entries.length) throw Error('invalid_index')
  const ids = new Set()
  for (const entry of index.entries) {
    if (!entry || ![entry.id, entry.kind, entry.summary].every(text) || ids.has(entry.id) ||
        (entry.scope !== undefined && !['application', 'instance'].includes(entry.scope)))
      throw Error('invalid_index')
    ids.add(entry.id)
  }
  return index
}

async function retrieve(origin) {
  const prior = lookup(origin, checker(origin))
  const headers = { Accept: 'application/json' }
  if (prior?.etag) headers['If-None-Match'] = prior.etag
  const response = await fetch(origin + path, {
    headers, redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(5000)
  })
  let record
  if (response.status === 304 && prior?.etag) {
    record = { index: prior.index, etag: response.headers.get('etag') ?? prior.etag, network: prior.network }
  } else {
    if (response.status !== 200 || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type'))) {
      await response.body?.cancel()
      if ([401, 403].includes(response.status)) {
        clearOrigin(origin)
        throw Error('access_denied')
      }
      if (response.status === 404 || response.status === 200) throw Error('index_unavailable')
      throw Error('discovery_failed')
    }
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > 512 * 1024) throw Error('index_too_large')
      chunks.push(chunk)
    }
    let index
    try {
      index = checker(origin)(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    } catch {
      throw Error('invalid_index')
    }
    record = { index, etag: response.headers.get('etag'), network: await network(new URL(origin).hostname).catch(() => 'public') }
  }
  if (/\b(?:no-store|private)\b/i.test(response.headers.get('cache-control')) ||
      response.headers.get('vary') === '*') discard(origin, record.index)
  else store(origin, record, response.status === 304 && record.etag === prior.etag)
  return record.index
}

// Revalidate on a fresh visit. Coalesce concurrent discoveries in a warm host.
export async function discover(url) {
  const origin = originOf(url)
  if (!pending.has(origin))
    pending.set(origin, retrieve(origin).finally(() => pending.delete(origin)))
  return structuredClone(await pending.get(origin))
}

// When a host already knows the running build, reuse only its exact revision.
export function cachedIndex(url, identity) {
  if (identity?.format !== 1 || (identity.appVersion !== undefined && !text(identity.appVersion)) ||
      ![identity.app, identity.build, identity.revision].every(text)) return
  const origin = originOf(url)
  const record = lookup(origin, checker(origin), identity)
  return record && structuredClone(record.index)
}

// Resolve a route's URL before a host fetches or opens it. The target is
// always the catalog's own origin. If that name now resolves to a more local
// network than at discovery, as in DNS rebinding, refuse. A non-loopback
// origin never reaches loopback or link-local addresses. Connect to one of the
// returned addresses so the name cannot change again before the request.
export async function routeTarget(url, route, { resolver } = {}) {
  const origin = originOf(url)
  if (!route || !sameOrigin(route.url, origin)) throw Error('unsafe_route')
  const host = new URL(origin).hostname
  if (loopbackName(host)) return { url: new URL(route.url, origin).href }
  // A literal address chosen by the user is its own baseline.
  const literal = classify(host)
  const baseline = literal ?? lookup(origin, checker(origin))?.network ?? 'public'
  const addresses = literal ? [{ address: host }]
    : await (resolver ?? resolveName)(host, { all: true, verbatim: true })
  const now = worst(addresses.map(({ address }) => classify(address) ?? 'public'))
  if (['link-local', 'loopback'].includes(now) ||
      classes.indexOf(now) > classes.indexOf(baseline)) throw Error('unsafe_route')
  return { url: new URL(route.url, origin).href, addresses: addresses.map(({ address }) => address) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await discover(process.argv[2])))
  } catch (error) {
    console.error(JSON.stringify({ status: 'failed', code: error.message }))
    process.exitCode = 1
  }
}
