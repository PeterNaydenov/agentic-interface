// The browser API has a time-limited, origin-wide grant. A local agent link
// has a separate lifetime and belongs to one explicitly approved tab.
const key = 'daybook:personal:agent-until'
const duration = 30 * 60 * 1000
const linkKey = 'daybook:personal:local-link'
const revocationKey = 'daybook:personal:revoked'

function stored(area, name) {
  try {
    return window[area].getItem(name)
  } catch {
    return null
  }
}

function remember(link) {
  try {
    if (link) sessionStorage.setItem(linkKey, JSON.stringify(link))
    else sessionStorage.removeItem(linkKey)
  } catch {
    // Without session storage a socket can recover only in this document.
  }
}

function previousLink() {
  // A new tab can inherit a copy of sessionStorage from its opener.
  // Never treat a navigation, restored history entry or popup as a reload.
  if (window.top !== window || performance.getEntriesByType('navigation')[0]?.type !== 'reload')
    return
  try {
    const link = JSON.parse(stored('sessionStorage', linkKey))
    if (link?.build === __DAYBOOK_BUILD__ && link.path === location.pathname &&
        link.revocation === stored('localStorage', revocationKey) && typeof link.secret === 'string')
      return link
  } catch {
    // Ignore malformed tab state.
  }
}

// Only explicit preparation loads the public catalog. No session or live reads.
const discover = () => import('../agent/knowledge.js').then((module) => module.discover())

function offerDiscovery() {
  try {
    if (window !== window.top || typeof document.modelContext?.registerTool !== 'function') return false
    const registration = document.modelContext.registerTool({
      name: 'agentic_interface',
      description: 'Detect Agentic Interface or set prepare to true for the public task catalog.',
      inputSchema: { type: 'object', properties: { prepare: { type: 'boolean' } }, additionalProperties: false },
      execute: (input) => input?.prepare === true ? discover().then(JSON.stringify)
        : 'Agentic Interface available. Use prepare for public knowledge or window.provideAgent() for live access.'
    })
    Promise.resolve(registration).catch(() => {})
    return true
  } catch {
    return false
  }
}

export function installProvisioner(list, filter, revoke) {
  let session
  let timer
  let localDeadline = 0
  let local
  const channel = document.querySelector('#channel')
  const status = document.querySelector('#agent-status')
  const notice = document.querySelector('#connection')
  const invite = document.querySelector('#invite')

  function current() {
    const until = localDeadline > Date.now() ? localDeadline : Number(stored('localStorage', key))
    const remaining = until - Date.now()
    return remaining > 0 && remaining <= duration ? until : 0
  }

  function sync() {
    const until = current()
    if (session && session.until !== until) session.abort()
    clearTimeout(timer)
    revoke.hidden = !until && !local
    if (until) timer = setTimeout(sync, Math.max(1, until - Date.now()))
    return until
  }

  // Ordinary use shows no agent controls. Status and Disconnect appear only
  // while a local connection is starting or active.
  function stop(message = '', leaving = false) {
    if (!leaving) remember(null)
    local?.abort()
    local = undefined
    channel.hidden = true
    channel.onclick = null
    status.textContent = message
    status.dataset.state = 'off'
    notice.replaceChildren()
    sync()
  }

  revoke.onclick = () => {
    localDeadline = 0
    try {
      localStorage.removeItem(key)
      localStorage.setItem(revocationKey, crypto.randomUUID())
    } catch {
      // Storage is unavailable. Revoke in this page.
    }
    stop('Access revoked')
  }
  window.addEventListener('storage', (event) => {
    if (event.key === revocationKey || event.key === null) stop('Access revoked')
    else if (event.key === key) sync()
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) stop()
    else sync()
  })
  window.addEventListener('pagehide', () => {
    if (invite.open) invite.close('cancel')
    if (local) stop('', true)
  })

  function approve() {
    return new Promise((resolve) => {
      const timer = setTimeout(() => invite.close('cancel'), 60000)
      invite.returnValue = 'cancel'
      invite.onclose = () => {
        clearTimeout(timer)
        resolve(invite.returnValue === 'allow')
      }
      document.querySelector('#approve').onclick = () => invite.close('allow')
      document.querySelector('#decline').onclick = () => invite.close('cancel')
      invite.showModal()
    })
  }

  // A local agent asks through the app's update stream. Only a visible,
  // top-level, unconnected tab acknowledges and shows the approval dialog.
  const eligible = () => !document.hidden && window.top === window && !!list.items() && !local
  window.addEventListener('agentic-invite', async ({ detail: id }) => {
    if (!eligible() || invite.open) return
    try {
      const response = await fetch('/__agent/invitation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      })
      if (response.ok && (await response.json()).show === true && eligible() && !invite.open) start()
    } catch {
      // The request expires on the agent side. Ordinary use is unaffected.
    }
  })
  window.addEventListener('agentic-invite-end', () => {
    if (invite.open) invite.close('cancel')
  })

  async function start(previous) {
    if (local || !list.items() || window.top !== window) return
    const setup = { start: performance.now(), resumed: !!previous }
    if (!previous && !(await approve())) return stop()
    setup.approved = performance.now()
    const link = previous ?? {
      build: __DAYBOOK_BUILD__, path: location.pathname, secret: crypto.randomUUID(),
      revocation: stored('localStorage', revocationKey)
    }
    const controller = new AbortController()
    local = controller
    const { signal } = controller
    const active = () => !signal.aborted && link.revocation === stored('localStorage', revocationKey)
    channel.hidden = false
    channel.onclick = () => stop('Disconnected')
    status.textContent = previous ? 'Reconnecting…' : 'Connecting…'
    status.dataset.state = 'waiting'
    sync()
    try {
      const [{ connect }, { openChannel }] = await Promise.all([
        import('../agent/runtime.js'), import('../agent/channel.js')
      ])
      const agent = await connect(list, filter, () => controller.abort(), active, signal)
      if (signal.aborted) return
      openChannel(agent, signal, status, notice, setup, link.secret,
        () => remember(link), stop)
    } catch {
      if (!signal.aborted) stop('Connection unavailable')
    }
  }

  const previous = previousLink()
  stop('', !!previous)
  if (previous) start(previous)

  const webmcp = !!list.items() && offerDiscovery()
  window.provideAgent = async () => {
    if (!list.items()) throw new Error('list_unavailable')
    let until = sync()
    if (session) return session.ready
    if (!until) {
      if (!window.confirm(
        'Allow agents to read and change your personal list for 30 minutes across Daybook tabs in this browser? You can revoke access in the footer.' +
        (webmcp ? ' Browser agents can also query the weekly count via WebMCP.' : '')
      )) throw new Error('access_denied')
      until = Date.now() + duration
      try {
        localStorage.setItem(key, String(until))
      } catch {
        localDeadline = until
      }
      sync()
    }

    const controller = new AbortController()
    const active = () => !controller.signal.aborted && current() === until
    const release = () => {
      controller.abort()
      if (session?.ready === ready) session = undefined
    }
    const ready = import('../agent/runtime.js')
      .then((module) => module.connect(list, filter, release, active, controller.signal))
      .then((agent) => {
        if (webmcp) import('../agent/webmcp.js')
          .then(({ registerWeeklyCount }) => registerWeeklyCount(agent, controller.signal))
          .catch(() => {})
        return agent
      })
      .catch((error) => {
        release()
        throw error
      })
    session = { until, ready, abort: release }
    return ready
  }
  window.provideAgent.discover = discover
}
