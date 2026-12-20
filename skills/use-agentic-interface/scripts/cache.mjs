// Public discovery metadata only. One atomic file per origin and version.
// A cache miss or unavailable storage must never block discovery.
import { createHash, randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, utimesSync, writeFileSync
} from 'node:fs'

const idle = 30 * 24 * 60 * 60 * 1000
const hash = (value) => createHash('sha256').update(value).digest('hex')
const prefix = (origin) => hash(origin) + '-'
const identity = ({ format, app, appVersion, build, revision }) =>
  JSON.stringify([format, app, appVersion ?? null, build, revision])
const key = (origin, index) => prefix(origin) + hash(identity(index)) + '.json'
const hot = new Map()

function directory() {
  const root = process.env.AGENTIC_INTERFACE_CACHE_DIR ??
    join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'agentic-interface')
  if (!root) return
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const info = lstatSync(root)
  if (info.isDirectory() && (!process.getuid || (info.uid === process.getuid() && !(info.mode & 0o077))))
    return root
}

function keep(name, record, used) {
  hot.delete(name)
  hot.set(name, { record, used })
  if (hot.size > 8) hot.delete(hot.keys().next().value)
}

function remove(root, name) {
  hot.delete(name)
  try { unlinkSync(join(root, name)) } catch {}
}

// Expire unused versions lazily, without an always-running cleanup task.
function scan(origin, purge = false) {
  const match = prefix(origin)
  const now = Date.now()
  const candidates = new Map()
  for (const [name, { used }] of hot) {
    if (now - used >= idle || (purge && name.startsWith(match))) hot.delete(name)
    else if (name.startsWith(match)) candidates.set(name, used)
  }
  try {
    const root = directory()
    if (root) for (const name of readdirSync(root)) {
      if (!/^[a-f0-9]{64}-[a-f0-9]{64}\.json$/.test(name)) continue
      const info = lstatSync(join(root, name), { throwIfNoEntry: false })
      if (!info?.isFile()) continue
      if (now - info.mtimeMs >= idle || (purge && name.startsWith(match))) remove(root, name)
      else if (name.startsWith(match)) candidates.set(name, info.mtimeMs)
    }
  } catch {}
  return [...candidates].sort((a, b) => b[1] - a[1])[0]?.[0]
}

export const clearOrigin = (origin) => scan(origin, true)

export function discard(origin, index) {
  const name = key(origin, index)
  hot.delete(name)
  try {
    const root = directory()
    if (root) remove(root, name)
  } catch {}
}

export function lookup(origin, check, exact) {
  const name = exact ? key(origin, exact) : scan(origin)
  if (!name) return
  const now = Date.now()
  const warm = hot.get(name)
  let record = warm && now - warm.used < idle ? warm.record : undefined
  try {
    const root = directory()
    if (root) {
      const file = join(root, name)
      const info = lstatSync(file, { throwIfNoEntry: false })
      if (!info?.isFile()) return
      if (now - info.mtimeMs >= idle || info.size > 1024 * 1024) return remove(root, name)
      if (!record) {
        try {
          const saved = JSON.parse(readFileSync(file, 'utf8'))
          if (saved.digest !== hash(JSON.stringify(saved.record)) ||
              key(origin, check(saved.record.index)) !== name) throw Error('invalid_cache')
          record = saved.record
        } catch {
          return remove(root, name)
        }
      }
      // A speculative ETag lookup does not count as a successful use.
      if (exact) utimesSync(file, now / 1000, now / 1000)
    }
  } catch {}
  if (record && exact) keep(name, record, now)
  return record
}

export function store(origin, record, unchanged) {
  const name = key(origin, record.index)
  keep(name, record, Date.now())
  try {
    const root = directory()
    if (!root) return
    if (unchanged) {
      const file = join(root, name)
      const now = Date.now() / 1000
      if (lstatSync(file, { throwIfNoEntry: false })?.isFile()) return utimesSync(file, now, now)
    }
    const temp = join(root, randomUUID() + '.tmp')
    const digest = hash(JSON.stringify(record))
    try {
      writeFileSync(temp, JSON.stringify({ record, digest }), { mode: 0o600, flag: 'wx' })
      renameSync(temp, join(root, name))
    } finally {
      try { unlinkSync(temp) } catch {}
    }
  } catch {}
}
