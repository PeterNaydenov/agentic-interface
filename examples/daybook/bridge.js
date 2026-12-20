// The browser connects out to its own Vite server. Commands arrive only on
// a private local socket. There is no HTTP command route on the web server.
import { createServer } from 'node:http'
import { lstatSync, unlinkSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { createHash, randomUUID } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { socketPath } from '../../skills/use-agentic-interface/scripts/call.mjs'

const unknown = { status: 'unknown', code: 'connection_lost' }

// An abrupt Vite exit can leave a socket file. Never unlink a live listener.
async function availablePath(origin, invitation = false) {
  const path = socketPath(origin, true, invitation)
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (!info) return path
  if (!info.isSocket() || info.uid !== process.getuid()) throw Error('unsafe_socket')
  await new Promise((resolve, reject) => {
    const probe = connect(path)
    probe.once('connect', () => {
      probe.destroy()
      reject(Error('in_use'))
    })
    probe.once('error', (error) => error.code === 'ECONNREFUSED' ? resolve() : reject(error))
  })
  if (lstatSync(path).ino !== info.ino) throw Error('socket_changed')
  unlinkSync(path)
  return path
}

// The agent asks for a connection. The app's existing update stream carries
// only an invitation ID, never task data or commands. Every eligible tab may
// show the approval dialog. The user approves inside the intended tab.
function invitations(server, busy) {
  const streams = new Set()
  let pending
  let latest
  const broadcast = (name, data) => {
    for (const write of streams) write(name, data)
  }
  const listen = createServer(async (req, res) => {
    const reply = (value) => res.end(JSON.stringify(value))
    if (req.method !== 'POST' || req.url !== '/') return reply({ code: 'invalid' })
    let command
    try {
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 1024) throw Error()
      }
      command = JSON.parse(raw)
    } catch {
      return reply({ code: 'invalid' })
    }
    const port = server.address()?.port
    const origin = command?.origin
    if (command?.method !== 'connect' ||
        !['http://127.0.0.1:' + port, 'http://localhost:' + port].includes(origin))
      return reply({ code: 'invalid' })
    const finish = (value) => reply(command.timed ? { value, timing: {} } : value)
    if (busy() || pending) return finish({ status: 'failed', code: 'busy' })
    const id = randomUUID()
    const timer = setTimeout(() => {
      pending = undefined
      finish({ status: 'failed', code: 'no_visible_tab' })
    }, 1500)
    pending = { id, finish, timer }
    latest = id
    broadcast('agentic-invite', id)
  })

  // A visible tab acknowledges before showing its dialog. The first
  // acknowledgement answers the agent. Later tabs may still show the request.
  function acknowledge(id) {
    if (busy() || id !== latest) return false
    if (pending?.id === id) {
      clearTimeout(pending.timer)
      pending.finish({ status: 'waiting_for_user' })
      pending = undefined
    }
    return true
  }

  listen.on('error', () => console.warn('Agent invitations unavailable.'))
  server.once('listening', async () => {
    try {
      const path = await availablePath('http://127.0.0.1:' + server.address().port, true)
      if (server.listening) listen.listen(path)
    } catch {
      console.warn('Agent invitations unavailable.')
    }
  })
  server.once('close', () => listen.close())

  return {
    subscribe(write) {
      streams.add(write)
      // A tab that opens its stream while a request is pending still sees it.
      if (pending) write('agentic-invite', pending.id)
      return () => streams.delete(write)
    },
    settled() {
      latest = undefined
      broadcast('agentic-invite-end', '')
    },
    async middleware(req, res, next) {
      if (req.url !== '/__agent/invitation') return next()
      const reply = (code, value) => {
        res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify(value))
      }
      if (req.method !== 'POST' || req.headers.origin !== 'http://' + req.headers.host ||
          req.headers['content-type'] !== 'application/json') return reply(403, { code: 'denied' })
      let raw = ''
      try {
        for await (const chunk of req) {
          raw += chunk
          if (raw.length > 256) throw Error()
        }
        const { id } = JSON.parse(raw)
        reply(200, { show: typeof id === 'string' && acknowledge(id) })
      } catch {
        reply(400, { code: 'invalid' })
      }
    }
  }
}

// Read the revision of a built public index on each call.
export const fileRevision = (path) => async () => JSON.parse(await readFile(path, 'utf8')).revision

const hex = /^[a-f0-9]{64}$/

// Returns the invitation hooks for the app's update stream and HTTP routes.
// `revision` reports the public knowledge this server currently publishes.
// A tab that loaded different knowledge is asked to reload. An approved tab
// resumes its link after a reload, so the user is not asked again.
export function attachBridge(server, { revision } = {}) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 2 ** 20 })
  let active
  const invites = invitations(server, () => !!active)
  async function current() {
    try {
      return await revision?.()
    } catch {
      return undefined
    }
  }
  server.on('upgrade', (req, stream, head) => {
    if (req.url !== '/__agent/tab') return
    const origin = 'http://' + req.headers.host
    const port = req.socket.localPort
    if (!['http://127.0.0.1:' + port, 'http://localhost:' + port].includes(origin) ||
        req.headers.origin !== origin || req.socket.remoteAddress !== '127.0.0.1') {
      stream.destroy()
      return
    }
    sockets.handleUpgrade(req, stream, head, (ws) => {
      ws.on('error', () => ws.terminate())
      const deadline = setTimeout(() => ws.terminate(), 5000)
      ws.once('close', () => clearTimeout(deadline))
      ws.once('message', async (raw) => {
        clearTimeout(deadline)
        let secret
        let loaded
        try {
          ({ secret, revision: loaded } = JSON.parse(raw))
        } catch {
          return ws.close(4004)
        }
        if (typeof secret !== 'string' || !/^[a-f0-9-]{36}$/.test(secret)) return ws.close(4004)
        const expected = await current()
        if (ws.readyState !== WebSocket.OPEN) return
        if (expected && loaded !== expected) return ws.close(4005, hex.test(expected) ? expected : '')
        ws.revision = loaded
        // Never expose the tab's resume secret in a URL or host reply.
        const tab = createHash('sha256').update(origin + '/' + secret).digest('hex')
        bind(ws, origin, tab)
      })
    })
  })

  async function bind(ws, origin, tab) {
    if (active) return ws.close(active.tab === tab ? 4003 : 4001)
    active = ws
    ws.tab = tab
    let alive = true
    ws.on('pong', () => { alive = true })
    const heartbeat = setInterval(() => {
      if (!alive) return ws.terminate()
      alive = false
      ws.ping()
    }, 15000)
    const pending = new Map()
    function finish(id, value, timing) {
      const job = pending.get(id)
      if (!job) return
      clearTimeout(job.timer)
      pending.delete(id)
      job.reply(value, timing)
    }

    const local = createServer(async (req, res) => {
      const start = performance.now()
      const reply = (value, timing) => res.end(JSON.stringify(command?.timed
        ? { value, timing: { ...timing, bridgeMs: performance.now() - start } }
        : value))
      let command
      if (req.method !== 'POST' || req.url !== '/') return reply({ code: 'invalid' })
      let body = ''
      try {
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body += chunk
          if (body.length > 65536) throw Error()
        }
        command = JSON.parse(body)
        if (typeof command?.method !== 'string' || !Array.isArray(command.args)) throw Error()
      } catch {
        return reply({ status: 'failed', code: 'invalid' })
      }
      if (command.tab !== tab && (command.tab != null || command.method !== 'overview'))
        return reply({ status: 'failed', code: 'wrong_tab' })
      if (ws.readyState !== WebSocket.OPEN) return reply({ status: 'failed', code: 'closed' })
      const id = randomUUID()
      const timer = setTimeout(() => finish(id, unknown), 12000)
      pending.set(id, {
        reply: (value, timing) => reply(command.method === 'overview' ? { ...value, tab } : value, timing),
        timer
      })
      ws.send(JSON.stringify({ id, method: command.method, args: command.args }))
    })
    ws.on('message', (raw) => {
      try {
        const { id, value, timing } = JSON.parse(raw)
        finish(id, value, timing)
      } catch {
        ws.terminate()
      }
    })
    ws.on('close', () => {
      clearInterval(heartbeat)
      for (const id of pending.keys()) finish(id, unknown)
      local.close()
      active = undefined
    })
    local.on('error', () => ws.close(4002, 'Local connection unavailable'))
    try {
      const path = await availablePath(origin)
      if (ws.readyState !== WebSocket.OPEN) return
      local.listen(path, () => {
        if (ws.readyState !== WebSocket.OPEN) return local.close()
        ws.send(JSON.stringify({ ready: true }))
        invites.settled()
      })
    } catch {
      ws.close(4002, 'Local connection unavailable')
    }
  }
  server.once('close', () => {
    active?.terminate()
    sockets.close()
  })
  return {
    ...invites,
    // Call after the published knowledge may have changed.
    async refresh() {
      const expected = await current()
      if (active && expected && active.revision !== expected)
        active.close(4005, hex.test(expected) ? expected : '')
    }
  }
}
