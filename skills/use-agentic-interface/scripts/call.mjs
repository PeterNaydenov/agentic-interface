// Optional local transport. Only the server creates the private socket directory.
import { lstatSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'node:http'

export function socketPath(url, create = false, invitation = false) {
  const { protocol, hostname, port, username, password } = new URL(url)
  if (protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(hostname) ||
      username || password || !process.getuid) throw Error('unsupported_origin')
  const dir = join(tmpdir(), 'agentic-' + process.getuid())
  if (create) mkdirSync(dir, { recursive: true, mode: 0o700 })
  const info = lstatSync(dir)
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077))
    throw Error('unsafe_socket_directory')
  const path = join(dir, (invitation ? 'invite' : hostname) + '-' + (port || 80) + '.sock')
  if (Buffer.byteLength(path) >= 104) throw Error('socket_path_too_long')
  return path
}

export async function call(url, tab, method, ...args) {
  return invoke(false, url, tab, method, args)
}

export async function timedCall(url, tab, method, ...args) {
  return invoke(true, url, tab, method, args)
}

async function invoke(timed, url, tab, method, args) {
  if (method === 'connect') {
    if (tab != null || args.length) throw Error('invalid_connect')
    try {
      return await invoke(timed, url, null, 'overview', [])
    } catch (error) {
      if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error
    }
  }
  const startedAt = new Date().toISOString()
  const start = performance.now()
  const path = socketPath(url, false, method === 'connect')
  // A reload can briefly remove the local listener. Only retry failures
  // before the socket connected. A dispatched command may already be saved.
  const body = JSON.stringify({ tab, method, args, timed, origin: new URL(url).origin })
  for (const delay of [0, 40, 100, 200, 400, 800]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
    try {
      return await send(path, body, timed, startedAt, start)
    } catch (error) {
      if (!tab || delay === 800 || error.syscall !== 'connect' ||
          !['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error
    }
  }
}

function send(path, payload, timed, startedAt, start) {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath: path, method: 'POST', agent: false }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (part) => { body += part })
      res.on('error', reject)
      res.on('end', () => {
        try {
          const result = JSON.parse(body)
          if (timed) {
            result.timing = { ...result.timing, startedAt, roundTripMs: performance.now() - start }
          }
          resolve(result)
        } catch {
          reject(Error('invalid_reply'))
        }
      })
    })
    req.setTimeout(15000, () => req.destroy(Error('timeout')))
    req.on('error', reject)
    req.end(payload)
  })
}

if (import.meta.main) {
  try {
    const [, , url, json, tab] = process.argv.filter((arg) => arg !== '--timing')
    const [method, ...args] = JSON.parse(json)
    const timed = process.argv.includes('--timing')
    const result = await (timed ? timedCall : call)(url, tab, method, ...args)
    if (timed) result.timing.processMs = performance.now()
    console.log(JSON.stringify(result))
  } catch (error) {
    const offline = ['ENOENT', 'ECONNREFUSED'].includes(error.code)
    // Name the directory searched: a different TMPDIR is the usual cause.
    console.error(JSON.stringify(offline
      ? { status: 'failed', code: 'not_connected', socketDirectory: join(tmpdir(), 'agentic-' + process.getuid?.()) }
      : { status: 'unknown', code: error.code || error.message }))
    process.exitCode = 1
  }
}
