// Only content-addressed public JSON is immutable. Vite revalidates the
// stable discovery URL with its own ETag. Task records stay no-store.
export function cacheKnowledgeAssets(server) {
  server.middlewares.use((req, res, next) => {
    if (/^\/assets\/(manifest|create)-[\w-]+\.json$/.test(req.url))
      res.setHeader('Cache-Control', 'public, max-age=2592000, immutable')
    next()
  })
}

// This adapter is for a trusted loopback server and a single personal list.
// Optional `invitations` add named agent-invitation events to the same stream.
export function todoApi(app, invitations) {
  return async (req, res) => {
    const start = performance.now()
    const reply = (code, data) => {
      res.setHeader('X-Daybook-Revision', app.version())
      res.setHeader('Server-Timing', 'todos;dur=' + (performance.now() - start).toFixed(3))
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    try {
      if (req.url === '/events' && req.method === 'GET') {
        if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
          return reply(403, { code: 'denied' })
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
        const notify = (revision) => res.write('data: ' + revision + '\n\n')
        const unsubscribe = app.subscribe(notify)
        const stopInvites = invitations?.subscribe((name, data) =>
          res.write('event: ' + name + '\ndata: ' + data + '\n\n'))
        res.once('close', () => {
          unsubscribe()
          stopInvites?.()
        })
        notify(app.version())
        return
      }
      const lookup = req.url === '/receipt' && req.method === 'POST'
      const top = req.url === '/top' && req.method === 'PATCH'
      if (!top && !lookup && req.url !== '/') return reply(404, { code: 'missing' })
      if (req.method === 'GET') return reply(200, app.items())
      if (!['POST', 'PATCH', 'DELETE'].includes(req.method)) return reply(405, { code: 'method' })
      if (
        req.headers.origin !== 'http://' + req.headers.host ||
        req.headers['content-type'] !== 'application/json'
      ) {
        return reply(403, { code: 'denied' })
      }
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 65536) return reply(413, { code: 'too_large' })
      }
      let input
      try {
        input = JSON.parse(raw)
      } catch {
        return reply(400, { code: 'invalid' })
      }
      let command
      if (lookup) command = 'receipt'
      else if (top) command = 'moveToTop'
      else if (req.method === 'DELETE') command = 'deleteMany'
      else if (req.method === 'POST') {
        if (input?.recoveryId) command = 'restore'
        else command = input?.titles ? 'createMany' : 'createTodo'
      } else if (input?.afterId) command = 'moveAfter'
      else if (input?.ids) command = Object.hasOwn(input, 'dueDate') ? 'setDueDate' : 'setCompletedMany'
      else command = 'setCompleted'
      res.setHeader('X-Daybook-Base', app.version())
      reply(200, app.execute(command, input))
    } catch (error) {
      if (error.status) return reply(error.status, { code: error.code })
      reply(500, { code: 'storage' })
    }
  }
}
