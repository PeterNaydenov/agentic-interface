// Expose only the existing session API. No arbitrary page code or DOM access.
const methods = new Set(['overview', 'describe', 'read', 'render', 'run', 'point', 'status', 'close'])

const ms = (value) => value.toFixed(2) + ' ms'
const reloadKey = 'daybook:personal:reloaded-for'

function stored(name, value) {
  try {
    if (value === undefined) return sessionStorage.getItem(name)
    sessionStorage.setItem(name, value)
  } catch {
    return null
  }
}

function timingPanel(notice, setup) {
  const panel = document.createElement('details')
  const summary = document.createElement('summary')
  const history = document.createElement('ol')
  summary.textContent = 'Session timings'
  panel.append(summary, 'Approval ' + ms(setup.approvalMs) + ' · Setup ' + ms(setup.connectMs), history)
  notice.append(panel)
  return (label, timing) => {
    const row = document.createElement('li')
    const parts = [label, 'Browser ' + ms(timing.browserMs)]
    for (const [key, name] of [['apiMs', 'API'], ['serverMs', 'Server'], ['stateMs', 'State'],
      ['domMs', 'DOM'], ['waitMs', 'Wait for result']]) {
      if (timing[key] != null) parts.push(name + ' ' + ms(timing[key]))
    }
    summary.textContent = 'Session timings · ' + parts.slice(0, 2).join(' · ')
    row.textContent = timing.receivedAt.slice(11, 23) + ' UTC · ' + parts.join(' · ')
    history.prepend(row)
    if (history.children.length > 50) history.lastChild.remove()
  }
}

export function openChannel(agent, signal, status, notice, setup, secret, remember, stop) {
  let socket
  let retry
  let failures = 0
  let report
  let startup
  signal.addEventListener('abort', () => {
    clearTimeout(retry)
    socket?.close(1000)
  }, { once: true })
  // The server compares this with the knowledge it publishes now.
  const loaded = agent.overview().then((info) => info.revision)

  // The app changed while this tab stayed open. Reload to pick up the new
  // code and knowledge. The approved link resumes after a reload without a
  // new prompt. Never discard a draft, and never reload twice for one update.
  function updated(expected) {
    const draft = !!document.querySelector('#editor form')
    remember()
    if (draft || !expected || stored(reloadKey) === expected) {
      return stop(draft
        ? 'Daybook was updated. Save or cancel your draft, then reload this tab.'
        : 'Daybook was updated. Reload this tab to reconnect.', true)
    }
    stored(reloadKey, expected)
    location.reload()
  }

  // Browsers slow timers in background tabs, so a scheduled retry can wait a
  // minute. Reconnect at once when the tab is shown or the network returns.
  function wake() {
    if (signal.aborted || retry === undefined || document.visibilityState !== 'visible') return
    clearTimeout(retry)
    failures = 0
    dial()
  }
  document.addEventListener('visibilitychange', wake, { signal })
  window.addEventListener('online', wake, { signal })

  function dial() {
    retry = undefined
    if (signal.aborted) return
    const ws = new WebSocket('ws://' + location.host + '/__agent/tab')
    socket = ws
    const handshake = setTimeout(() => ws.close(4010), 5000)
    ws.onopen = async () => {
      const revision = await loaded.catch(() => undefined)
      if (!signal.aborted && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ secret, revision }))
    }
    ws.onclose = ({ code, reason }) => {
      clearTimeout(handshake)
      if (signal.aborted || ws !== socket) return
      if (code === 4005) return updated(reason)
      if (code === 4001) return stop('Another tab is connected. Disconnect it first.')
      if (code === 4004) return stop('Connect this tab again')
      status.dataset.state = 'waiting'
      status.textContent = 'Reconnecting…'
      retry = setTimeout(dial, Math.min(5000, 100 * 2 ** failures++))
    }
    ws.onmessage = ({ data }) => {
      clearTimeout(handshake)
      respond(ws, data)
    }
  }

  async function respond(socket, data) {
    if (signal.aborted || socket.readyState !== WebSocket.OPEN) return
    const received = performance.now()
    const receivedAt = new Date().toISOString()
    const { ready, id, method, args } = JSON.parse(data)
    if (ready) {
      failures = 0
      remember()
      status.dataset.state = 'connected'
      status.textContent = 'Agent connected'
      startup ??= { approvalMs: setup.resumed ? 0 : setup.approved - setup.start,
        connectMs: received - setup.approved }
      report ??= timingPanel(notice, startup)
      return
    }
    let value = { status: 'failed', code: 'unsupported_method' }
    if (method === 'close') {
      socket.send(JSON.stringify({ id, value: { status: 'closed' } }))
      stop('Disconnected')
      return
    }
    let waitMs
    if (methods.has(method)) {
      try {
        value = await agent[method](...args)
        // Keep short saves in one host turn. Slow operations retain their ID.
        const waitStart = performance.now()
        if (method === 'run' && value.status === 'pending') {
          value = await agent.status(value.requestId, true)
          waitMs = performance.now() - waitStart
        }
        if (signal.aborted || socket.readyState !== WebSocket.OPEN) return
      } catch {
        value = { status: 'unknown', code: 'call_failed' }
      }
    }
    if (signal.aborted || socket.readyState !== WebSocket.OPEN) return
    const timing = {
      receivedAt, browserMs: performance.now() - received, waitMs,
      ...(method === 'overview' ? startup : {}),
      ...(method === 'run' ? value.timing : {})
    }
    socket.send(JSON.stringify({ id, value, timing }))
    report(value?.id && method === 'run' ? value.id : method, timing)
  }
  dial()
}
