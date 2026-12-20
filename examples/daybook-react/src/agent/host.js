// The only agent code in the ordinary bundle: an inert provisioner. Checking
// for window.provideAgent activates nothing. The runtime, knowledge, presenter
// and bridge transport load on demand, after an explicit request.
import { useEffect, useState } from 'react'

const INDEX = '/.well-known/agentic-interface.json'
const LINK = 'daybook.agent.link'

let loading
// Share concurrent initialization and clear a failed attempt so it can retry.
function load() {
  loading ??= import('./runtime.js').catch((error) => {
    loading = undefined
    throw Object.assign(Error('resource_unavailable'), { code: 'resource_unavailable', cause: error })
  })
  return loading
}

const discover = () => fetch(INDEX, { credentials: 'omit', headers: { Accept: 'application/json' } })
  .then((response) => {
    if (!response.ok) throw Object.assign(Error('resource_unavailable'), { code: 'resource_unavailable' })
    return response.json()
  })

export function useAgentHost(watch, services) {
  const [ui, setUi] = useState(null)
  useEffect(() => {
    let runtime
    let queue = []
    const start = () => load().then((module) => {
      runtime ??= module.activate({ services, setUi })
      for (const event of queue) runtime.observe(event)
      queue = []
      return runtime
    })
    watch.current = (event) => {
      if (runtime) return runtime.observe(event)
      if (loading) return queue.push(event)
      // A local agent asked for approval. Only a visible top-level tab answers.
      if (event.type === 'agent-invite' && document.visibilityState === 'visible' && window.top === window) {
        queue.push(event)
        start().catch(() => {})
      }
    }
    const provideAgent = () => start().then((active) => active.provide())
    provideAgent.discover = discover
    window.provideAgent = provideAgent

    // Resume an approved local link after this tab reloads, without a prompt.
    try {
      if (sessionStorage.getItem(LINK)) start().catch(() => {})
    } catch {}

    // WebMCP: a knowledge-only discovery tool. Registration fetches nothing.
    // Chromium exposes the API on document; keep navigator for other builds.
    const context = document.modelContext ?? navigator.modelContext
    let registered = false
    try {
      context?.registerTool?.({
        name: 'agentic_interface',
        description: 'Prepare the public Daybook task index. Send {"prepare": true}. Live work needs window.provideAgent() and user approval.',
        inputSchema: { type: 'object', properties: { prepare: { const: true } }, required: ['prepare'], additionalProperties: false },
        annotations: { readOnlyHint: true },
        async execute(input) {
          // The browser passes the returned text to the agent as is.
          if (input?.prepare !== true) return '{"status":"failed","code":"invalid"}'
          return JSON.stringify(await discover())
        }
      })
      registered = !!context?.registerTool
    } catch {}

    return () => {
      watch.current = undefined
      if (window.provideAgent === provideAgent) delete window.provideAgent
      if (registered) try { context.unregisterTool?.('agentic_interface') } catch {}
      runtime?.dispose()
    }
  }, [watch, services])
  return ui
}
