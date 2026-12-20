// This adapter is for a trusted loopback server and a single personal list.
// An optional hub can send named events on the same stream. Ordinary clients
// only listen for unnamed revision messages and ignore them.
export function todoApi(app, hub) {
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
        const leave = hub?.join('http://' + req.headers.host,
          (event, data) => res.write('event: ' + event + '\ndata: ' + data + '\n\n'))
        res.once('close', () => {
          unsubscribe()
          leave?.()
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
