// Tab side of the local bridge (see server/agent-bridge.js). Loaded only with
// the runtime. After the user approves, the tab opens its own event stream to
// receive calls and posts each reply back. The link (tab ID and token) lives
// in session storage, so a reload of this tab resumes without a new prompt.
const LINK = 'daybook.agent.link'
const RELOADED = 'daybook.agent.reloaded'
const METHODS = new Set(['overview', 'describe', 'read', 'render', 'run', 'point', 'status', 'close'])

const session = {
  get(key) { try { return JSON.parse(sessionStorage.getItem(key)) } catch { return null } },
  set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)) } catch {} },
  remove(key) { try { sessionStorage.removeItem(key) } catch {} }
}

async function post(path, body) {
  try {
    const response = await fetch('/api/agent' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    })
    return { ok: response.ok, data: await response.json().catch(() => ({})) }
  } catch {
    return { ok: false, data: {} }
  }
}

export function createBridgeClient({ revision, ask, dismiss, createSession, endSession, setState, hasDraft }) {
  let link = session.get(LINK)
  let source
  let agent // The app session serving this link.
  let invite

  function forget() {
    stop()
    link = null
    session.remove(LINK)
    endSession(agent)
    agent = undefined
    setState(null)
  }

  function stop() {
    source?.close()
    source = undefined
  }

  function open() {
    if (!link || source) return
    setState('reconnecting')
    const query = new URLSearchParams({ tab: link.tab, token: link.token, revision })
    const stream = source = new EventSource('/api/agent/bridge?' + query)
    stream.addEventListener('ready', () => {
      session.remove(RELOADED)
      if (!agent?.live()) agent = createSession()
      setState('connected')
    })
    stream.addEventListener('call', async ({ data }) => {
      const { id, method, args, timed } = JSON.parse(data)
      const started = performance.now()
      let result
      if (!METHODS.has(method) || !Array.isArray(args) || !agent) result = { status: 'failed', code: 'unsupported_method' }
      else result = await agent.api[method](...args)
      if (timed && result) result = { ...result, timing: { ...result.timing, appMs: performance.now() - started } }
      if (link) post('/bridge/reply', { tab: link.tab, token: link.token, id, result })
    })
    stream.addEventListener('refused', ({ data }) => {
      const { code } = JSON.parse(data)
      stop()
      // A new release: reload once and resume, never over an unsaved draft.
      if (code === 'stale_revision' && session.get(RELOADED) !== revision) {
        if (hasDraft()) return setState('stale')
        session.set(RELOADED, revision)
        return location.reload()
      }
      forget()
    })
    stream.onerror = () => {
      if (source === stream) setState('reconnecting')
    }
  }

  // Browsers slow timers in background tabs. Retry at once when it matters.
  const retry = () => {
    if (!link || document.visibilityState !== 'visible') return
    if (source && source.readyState === EventSource.OPEN) return
    stop()
    open()
  }
  document.addEventListener('visibilitychange', retry)
  window.addEventListener('online', retry)

  if (link) open()

  return {
    async invite(id) {
      // Only an unlinked, visible, top-level tab shows the request.
      if (link || document.visibilityState !== 'visible' || window.top !== window) return
      if (!(await post('/invite/seen', { invite: id })).ok) return
      invite = id
      const allowed = await ask()
      if (invite !== id) return
      invite = undefined
      if (!allowed) return post('/invite/decline', { invite: id })
      const tab = crypto.randomUUID()
      const approved = await post('/invite/approve', { invite: id, tab })
      if (!approved.ok) return
      link = { tab, token: approved.data.token }
      session.set(LINK, link)
      open()
    },
    inviteClosed(id) {
      if (invite !== id) return
      invite = undefined
      dismiss()
    },
    disconnect() {
      if (link) post('/bridge/close', { tab: link.tab, token: link.token })
      if (link || agent) forget()
    },
    suspend() {
      stop()
      document.removeEventListener('visibilitychange', retry)
      window.removeEventListener('online', retry)
    }
  }
}
