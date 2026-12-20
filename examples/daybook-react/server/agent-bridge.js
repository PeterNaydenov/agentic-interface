// Optional local bridge for agents on this machine (route type "local-bridge").
//
// The operating skill's helper (use-agentic-interface/scripts/call.mjs) posts
// one JSON request per call, as HTTP over a Unix socket in a private
// directory: $TMPDIR/agentic-<uid>/.
//   invite-<port>.sock      exists while the server runs. Accepts only
//                           "connect" and asks visible tabs for approval.
//   <hostname>-<port>.sock  exists while a tab of that origin is approved.
//                           Accepts session calls and forwards them to the tab.
// Request body: { tab, method, args, timed, origin }. Reply: the session's JSON
// result. The approval request reaches tabs over the existing todo event
// stream and carries only an opaque ID. Calls reach an approved tab over its
// own event stream, opened by lazy agent code after consent.
import { createServer } from 'node:http'
import { chmodSync, lstatSync, mkdirSync, unlinkSync } from 'node:fs'
import { connect as probe } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID, timingSafeEqual } from 'node:crypto'

const METHODS = new Set(['overview', 'describe', 'read', 'render', 'run', 'point', 'status', 'close'])
const DELIVERY_MS = 2000 // Time for a visible tab to show the request.
const INVITE_MS = 120000 // Time the user has to answer.
const GRACE_MS = 30000 // A dropped tab channel may come back after a reload.
const WAIT_MS = 8000 // A call waits this long for a reloading tab.
const REPLY_MS = 12000 // Below the helper's 15 s socket timeout.

const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b))

function socketDirectory() {
  if (!process.getuid) return
  const dir = join(tmpdir(), 'agentic-' + process.getuid())
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const info = lstatSync(dir)
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) throw Error('unsafe_socket_directory')
  return dir
}

async function body(req, limit = 1 << 20) {
  let raw = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > limit) throw Error('too_large')
  }
  return JSON.parse(raw)
}

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

export function createBridge({ revision }) {
  const streams = new Set() // Ordinary todo event streams: { origin, write }.
  const tabs = new Map() // Approved tab ID → link.
  const retired = new Set() // Explicitly closed tab IDs, for a clear "closed" reply.
  const invites = new Map() // Origin → pending approval request.
  const sockets = new Map() // Socket file name → server.
  let dir
  let port

  const origins = () => ['http://127.0.0.1:' + port, 'http://localhost:' + port]
  const hostOf = (origin) => new URL(origin).hostname

  function broadcast(origin, event, data) {
    for (const stream of streams) if (stream.origin === origin) stream.write(event, data)
  }

  // Socket lifecycle. A stale file from a crashed server is replaced; a live
  // one belongs to someone else and is left alone.
  function listen(name, handler) {
    if (!dir || sockets.has(name)) return
    const path = join(dir, name)
    const server = createServer(handler)
    sockets.set(name, server)
    server.on('error', (error) => {
      if (error.code !== 'EADDRINUSE') return sockets.delete(name)
      const client = probe(path)
      client.on('connect', () => {
        client.destroy()
        sockets.delete(name)
        console.warn('[agent bridge] ' + path + ' is in use by another process')
      })
      client.on('error', () => {
        try { unlinkSync(path) } catch {}
        server.listen(path, () => chmodSync(path, 0o600))
      })
    })
    server.listen(path, () => chmodSync(path, 0o600))
  }

  function unlisten(name) {
    const server = sockets.get(name)
    if (!server) return
    sockets.delete(name)
    server.close()
    try { unlinkSync(join(dir, name)) } catch {}
  }

  function syncSockets() {
    for (const origin of origins()) {
      const name = hostOf(origin) + '-' + port + '.sock'
      if ([...tabs.values()].some((tab) => tab.origin === origin)) listen(name, socketHandler(origin))
      else unlisten(name)
    }
  }

  function retire(id, explicit) {
    const tab = tabs.get(id)
    if (!tab) return
    tabs.delete(id)
    if (explicit) retired.add(id)
    clearTimeout(tab.expiry)
    for (const [, pending] of tab.pending) pending.resolve({ status: 'unknown', code: 'closed' })
    for (const wake of tab.waiters) wake()
    tab.channel?.end()
    syncSockets()
  }

  // Deliver one call to the tab and wait for its reply. A call is only
  // dispatched once; a lost reply is reported as unknown, never retried.
  async function forward(id, tab, method, args, timed) {
    const start = performance.now()
    if (!tab.channel) {
      await new Promise((wake) => {
        const timer = setTimeout(wake, WAIT_MS)
        tab.waiters.add(() => { clearTimeout(timer); wake() })
      })
      if (!tabs.has(id)) return { status: 'failed', code: retired.has(id) ? 'closed' : 'wrong_tab' }
      if (!tab.channel) return { status: 'failed', code: 'reconnecting', tab: id }
    }
    const call = randomUUID()
    const reply = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        tab.pending.delete(call)
        resolve({ status: 'unknown', code: 'timeout' })
      }, REPLY_MS)
      tab.pending.set(call, { resolve: (value) => { clearTimeout(timer); tab.pending.delete(call); resolve(value) } })
      tab.channel.send('call', JSON.stringify({ id: call, method, args, timed: !!timed }))
    })
    const result = reply && typeof reply === 'object' && !Array.isArray(reply) ? reply : { status: 'failed', code: 'invalid_reply' }
    if (method === 'overview' && result.status !== 'failed' && result.status !== 'unknown') result.tab = id
    if (method === 'close') retire(id, true)
    if (timed) result.timing = { ...result.timing, bridgeMs: performance.now() - start }
    return result
  }

  function socketHandler(origin) {
    return async (req, res) => {
      let request
      try {
        request = await body(req)
      } catch {
        return json(res, 400, { status: 'failed', code: 'invalid' })
      }
      const { tab, method, args, timed } = request ?? {}
      if (request?.origin !== origin) return json(res, 403, { status: 'failed', code: 'denied' })
      if (!METHODS.has(method) || !Array.isArray(args)) return json(res, 400, { status: 'failed', code: 'unsupported_method' })
      let id = tab
      if (id == null) {
        const candidates = [...tabs].filter(([, link]) => link.origin === origin).map(([key]) => key)
        if (candidates.length !== 1)
          return json(res, 409, { status: 'failed', code: candidates.length ? 'instance_required' : 'not_connected', tabs: candidates })
        id = candidates[0]
      }
      const link = tabs.get(id)
      if (!link || link.origin !== origin)
        return json(res, 410, { status: 'failed', code: retired.has(id) ? 'closed' : 'wrong_tab' })
      json(res, 200, await forward(id, link, method, args, timed))
    }
  }

  async function connectRequest(origin) {
    const existing = [...tabs].find(([, link]) => link.origin === origin)
    if (existing) return forward(existing[0], existing[1], 'overview', [], false)
    const prior = invites.get(origin)
    if (prior && prior.expires > Date.now()) {
      if (prior.delivering) return { status: 'failed', code: 'busy' }
      return { status: 'waiting_for_user', requestId: prior.id }
    }
    const invite = { id: randomUUID(), origin, delivering: true, seen: false, expires: Date.now() + INVITE_MS }
    invites.set(origin, invite)
    await new Promise((resolve) => {
      invite.wake = resolve
      setTimeout(resolve, DELIVERY_MS)
      broadcast(origin, 'agent-invite', invite.id)
    })
    invite.delivering = false
    if (!invite.seen) {
      invites.delete(origin)
      broadcast(origin, 'agent-invite-closed', invite.id)
      return { status: 'failed', code: 'no_visible_tab' }
    }
    invite.timer = setTimeout(() => {
      if (invites.get(origin) !== invite) return
      invites.delete(origin)
      broadcast(origin, 'agent-invite-closed', invite.id)
    }, INVITE_MS)
    return { status: 'waiting_for_user', requestId: invite.id, message: 'Approve the connection in the visible Daybook tab.' }
  }

  async function inviteHandler(req, res) {
    let request
    try {
      request = await body(req)
    } catch {
      return json(res, 400, { status: 'failed', code: 'invalid' })
    }
    if (!origins().includes(request?.origin)) return json(res, 403, { status: 'failed', code: 'unsupported_origin' })
    if (request.method !== 'connect' || request.tab != null)
      return json(res, 400, { status: 'failed', code: 'unsupported_method' })
    json(res, 200, await connectRequest(request.origin))
  }

  // Tab-facing endpoints, mounted at /api/agent. Same-origin JSON only.
  function middleware(req, res, next) {
    const origin = 'http://' + req.headers.host
    const url = new URL(req.url, origin)
    if (!origins().includes(origin)) return json(res, 403, { code: 'denied' })
    if (url.pathname === '/bridge' && req.method === 'GET') return channel(req, res, url, origin)
    if (req.method !== 'POST') return next()
    if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
      return json(res, 403, { code: 'denied' })
    body(req, 4 << 20).then((input) => post(url.pathname, input, origin, res), () => json(res, 400, { code: 'invalid' }))
  }

  function post(path, input, origin, res) {
    if (path === '/invite/seen' || path === '/invite/decline' || path === '/invite/approve') {
      const invite = invites.get(origin)
      if (!invite || invite.id !== input?.invite || invite.expires <= Date.now()) return json(res, 410, { code: 'expired' })
      if (path === '/invite/seen') {
        invite.seen = true
        invite.wake?.()
        return json(res, 200, { ok: true })
      }
      invites.delete(origin)
      clearTimeout(invite.timer)
      broadcast(origin, 'agent-invite-closed', invite.id)
      if (path === '/invite/decline') return json(res, 200, { ok: true })
      if (typeof input.tab !== 'string' || !/^[0-9a-f-]{36}$/.test(input.tab)) return json(res, 400, { code: 'invalid' })
      retire(input.tab)
      retired.delete(input.tab)
      const token = randomUUID()
      tabs.set(input.tab, { origin, token, channel: null, pending: new Map(), waiters: new Set() })
      expireLater(input.tab)
      syncSockets()
      return json(res, 200, { token, revision: revision() })
    }
    const tab = tabs.get(input?.tab)
    if (!tab || tab.origin !== origin || !same(tab.token, input.token)) return json(res, 410, { code: 'wrong_tab' })
    if (path === '/bridge/reply') {
      tab.pending.get(input.id)?.resolve(input.result)
      return json(res, 200, { ok: true })
    }
    if (path === '/bridge/close') {
      retire(input.tab, true)
      return json(res, 200, { ok: true })
    }
    json(res, 404, { code: 'missing' })
  }

  // Retire a tab whose channel stayed away longer than a reload takes.
  function expireLater(id) {
    const tab = tabs.get(id)
    clearTimeout(tab.expiry)
    tab.expiry = setTimeout(() => tabs.get(id) === tab && !tab.channel && retire(id), GRACE_MS)
  }

  function channel(req, res, url, origin) {
    if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return json(res, 403, { code: 'denied' })
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
    const send = (event, data) => res.write('event: ' + event + '\ndata: ' + data + '\n\n')
    const id = url.searchParams.get('tab')
    const tab = tabs.get(id)
    const refuse = (code) => {
      send('refused', JSON.stringify({ code }))
      res.end()
    }
    if (!tab || tab.origin !== origin || !same(tab.token, url.searchParams.get('token')))
      return refuse(retired.has(id) ? 'closed' : 'wrong_tab')
    // The instance must run the knowledge revision this server publishes.
    if (url.searchParams.get('revision') !== revision()) return refuse('stale_revision')
    // A copied tab (duplicated session storage) cannot take over a live link.
    if (tab.channel) return refuse('duplicate')
    const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 15000)
    tab.channel = { send, end: () => res.end() }
    clearTimeout(tab.expiry)
    send('ready', '{}')
    for (const wake of tab.waiters) wake()
    tab.waiters.clear()
    res.once('close', () => {
      clearInterval(heartbeat)
      if (tabs.get(id) !== tab || !tab.channel || tab.channel.send !== send) return
      tab.channel = null
      // Calls already delivered have unknown outcomes. Never replay them.
      for (const [, pending] of tab.pending) pending.resolve({ status: 'unknown', code: 'closed' })
      expireLater(id)
    })
  }

  function start(httpServer) {
    httpServer.once('listening', () => {
      port = httpServer.address().port
      try {
        dir = socketDirectory()
      } catch (error) {
        return console.warn('[agent bridge] disabled: ' + error.message)
      }
      listen('invite-' + port + '.sock', inviteHandler)
    })
    const stop = () => {
      for (const name of [...sockets.keys()]) unlisten(name)
    }
    httpServer.once('close', stop)
    process.once('exit', stop)
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      process.once(signal, () => {
        stop()
        if (process.listenerCount(signal) === 0) process.kill(process.pid, signal)
      })
    }
  }

  return {
    start,
    middleware,
    // Attach an ordinary event stream so approval requests can reach that tab.
    join(origin, write) {
      const stream = { origin, write }
      streams.add(stream)
      return () => streams.delete(stream)
    }
  }
}
