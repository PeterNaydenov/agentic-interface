// The demo has one personal list. Share only the approval deadline across
// same-origin tabs. Each page keeps its own session and its own app state.
const key = 'daybook:personal:agent-until'
const duration = 30 * 60 * 1000

export function installProvisioner(list, filter, revoke) {
  let session
  let timer
  let localDeadline = 0

  function deadline() {
    if (localDeadline > Date.now()) return localDeadline
    try {
      return Number(localStorage.getItem(key))
    } catch {
      return 0
    }
  }

  function current() {
    const until = deadline()
    const remaining = until - Date.now()
    return remaining > 0 && remaining <= duration ? until : 0
  }

  function sync() {
    const until = current()
    if (session && session.until !== until) session.abort()
    clearTimeout(timer)
    revoke.hidden = !until
    if (until) timer = setTimeout(sync, Math.max(1, until - Date.now()))
    return until
  }

  revoke.onclick = () => {
    localDeadline = 0
    try {
      localStorage.removeItem(key)
    } catch {
      // Storage is unavailable. The approval exists only in this page.
    }
    sync()
  }
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) sync()
  })
  window.addEventListener('pageshow', sync)
  sync()

  window.provideAgent = async () => {
    if (!list.items()) throw new Error('list_unavailable')
    let until = sync()
    if (session) return session.ready
    if (!until) {
      if (
        !window.confirm(
          'Allow agents to read and change your personal list for 30 minutes across Daybook tabs in this browser? You can revoke access in the footer.'
        )
      )
        throw new Error('access_denied')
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
      .catch((error) => {
        release()
        throw error
      })
    session = { until, ready, abort: release }
    return ready
  }
}
