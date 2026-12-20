// Ordinary application synchronization. The stream carries no task data.
// A fresh connection always announces the current server epoch and revision.
export function followList({ current, busy, refresh }) {
  let source
  let pending
  let refreshing = false
  let retry

  function newer(version) {
    if (!version) return false
    const [epoch, number] = version.split('/')
    const [localEpoch, localNumber] = (current() ?? '').split('/')
    return epoch !== localEpoch || Number(number) > Number(localNumber)
  }

  async function flush() {
    if (!source || busy() || refreshing || retry || !newer(pending)) return
    const target = pending
    pending = undefined
    refreshing = true
    try {
      if (!await refresh()) pending ??= target
    } catch {
      pending ??= target
      retry = setTimeout(() => {
        retry = undefined
        flush()
      }, 1000)
    } finally {
      refreshing = false
      flush()
    }
  }

  function start() {
    if (source) return
    source = new EventSource('/api/todos/events')
    source.onmessage = ({ data }) => {
      pending = data
      flush()
    }
    // A local agent can ask this page to show an approval request. Only an
    // opaque invitation ID arrives. The provisioner decides what to show.
    for (const name of ['agentic-invite', 'agentic-invite-end']) {
      source.addEventListener(name, ({ data }) =>
        window.dispatchEvent(new CustomEvent(name, { detail: data })))
    }
  }
  window.addEventListener('pagehide', () => {
    source?.close()
    source = undefined
    clearTimeout(retry)
    retry = undefined
  })
  window.addEventListener('pageshow', start)
  start()
  return flush
}
