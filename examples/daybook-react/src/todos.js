import { useCallback, useEffect, useRef, useState } from 'react'

function failure(code) {
  return Object.assign(new Error(code), { code })
}

async function request(method, input, path = '') {
  const response = await fetch('/api/todos' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: input === undefined ? undefined : JSON.stringify(input),
    signal: AbortSignal.timeout(10000)
  })
  const data = await response.json()
  if (!response.ok) throw failure(data.code || 'storage')
  return { data, version: response.headers.get('X-Daybook-Revision'),
    base: response.headers.get('X-Daybook-Base') }
}

// Versions are "<server epoch>/<revision>". A new epoch always counts as newer.
function newer(version, current) {
  if (!version) return false
  const [epoch, number] = version.split('/')
  const [localEpoch, localNumber] = (current ?? '').split('/')
  return epoch !== localEpoch || Number(number) > Number(localNumber)
}

// The personal list: loaded once, saved one command at a time and refreshed
// when the server announces a newer revision from another tab or writer.
// `watch` is an optional ref to an observer of saves, refreshes and named
// stream events. The lazy agent runtime uses it; ordinary use ignores it.
export function useTodos(watch) {
  const [items, setItems] = useState()
  const [failed, setFailed] = useState(false)
  const sync = useRef({ version: undefined, busy: false, uncertain: false, generation: 0 })
  const flushRef = useRef(() => {})
  const latest = useRef()
  latest.current = items
  const tell = (event) => {
    try { watch?.current?.(event) } catch {}
  }

  const refresh = useCallback(async () => {
    const state = sync.current
    const before = state.generation
    const snapshot = await request('GET')
    // A save may have started while this read was in flight.
    if (state.busy || state.generation !== before) return false
    if (snapshot.version === state.version) return true
    state.version = snapshot.version
    tell({ type: 'refresh', before: latest.current, after: snapshot.data })
    setItems(snapshot.data)
    return true
  }, [])

  useEffect(() => {
    const state = sync.current
    let source
    let pending
    let refreshing = false
    let retry
    let active = true

    async function flush() {
      if (!source || state.busy || refreshing || retry || !newer(pending, state.version)) return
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
    flushRef.current = flush

    function start() {
      if (source || !active || typeof EventSource !== 'function') return
      source = new EventSource('/api/todos/events')
      source.onmessage = ({ data }) => {
        pending = data
        flush()
      }
      for (const type of ['agent-invite', 'agent-invite-closed'])
        source.addEventListener(type, ({ data }) => tell({ type, id: data }))
    }
    function stop() {
      source?.close()
      source = undefined
      clearTimeout(retry)
      retry = undefined
    }

    request('GET').then((initial) => {
      if (!active) return
      state.version = initial.version
      setItems(initial.data)
      if (state.version) start()
    }, () => active && setFailed(true))
    window.addEventListener('pagehide', stop)
    window.addEventListener('pageshow', start)
    return () => {
      active = false
      stop()
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('pageshow', start)
    }
  }, [refresh])

  const save = useCallback(async (method, input, apply, path, source = 'ui') => {
    const state = sync.current
    if (state.busy) throw failure('busy')
    if (state.uncertain) throw failure('reconcile')
    state.busy = true
    state.generation++
    try {
      const { data: saved, version: committed, base } = await request(method, input, path)
      setItems((current) => apply(saved, current))
      tell({ type: 'save', source, method, path, input, saved })
      // Only acknowledge the revision if our snapshot contained the whole base.
      if (base === state.version) state.version = committed
      return saved
    } catch (error) {
      if (typeof error.code === 'string') throw error
      state.uncertain = true
      throw failure('unknown')
    } finally {
      state.busy = false
      flushRef.current()
    }
  }, [])

  const createTodo = useCallback((title) =>
    save('POST', { title }, (saved, current) => [saved, ...current]), [save])

  const setCompleted = useCallback((id, completed) =>
    save('PATCH', { id, completed }, (saved, current) =>
      current.map((item) => (item.id === saved.id ? saved : item))), [save])

  return { items, failed, createTodo, setCompleted, commit: save }
}
