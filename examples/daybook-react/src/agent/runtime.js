// Lazy agent runtime. Loaded only after an explicit request: a call to
// window.provideAgent(), a local approval request or a reload of a linked tab.
import { createElement } from 'react'
import { manifest, files, revision } from 'virtual:daybook-agent'
import { indexEntry, resolve } from '../../agent/project.js'
import { createGuide, locate } from './guide.js'
import { validate } from './validate.js'
import { createCommands, fail, fill, rowOf } from './commands.js'
import { createGuided } from './guided.js'
import { createBridgeClient } from './bridge.js'
import { Panel } from './panel.jsx'

const GRANT = 'daybook.agent.grant' // Page-hook approval shared by tabs (route lifetime PT30M).
const LIFETIME = 30 * 60 * 1000
const DESCRIBE_LIMIT = 10
const LOG = 50

const storage = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)) } catch { return null } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)) } catch {} },
  remove(key) { try { localStorage.removeItem(key) } catch {} }
}
const grantUntil = () => {
  const grant = storage.get(GRANT)
  return grant?.build === manifest.build && grant.expiresAt > Date.now() ? grant.expiresAt : 0
}

// Map a save on the shared path to its public operation and affected IDs.
function describeSave({ method, path, input, saved }) {
  if (path === '/top') return ['todos.moveToTop', [saved.id]]
  if (method === 'DELETE') return ['todos.deleteMany', saved.deletedIds]
  if (method === 'POST') {
    if (input.recoveryId) return ['todos.restore', saved.restoredIds]
    if (input.titles) return ['todos.createMany', saved.replayed ? [] : saved.ids]
    return ['todos.create', [saved.id]]
  }
  if (input.afterId) return ['todos.moveAfter', [input.id]]
  if (input.ids) return ['dueDate' in input ? 'todos.setDueDate' : 'todos.setCompletedMany', saved.map((row) => row.id)]
  return ['todos.setCompleted', [saved.id]]
}

function changedIds(before = [], after = []) {
  const old = new Map(before.map((row) => [row.id, JSON.stringify(row)]))
  const ids = new Set()
  after.forEach((row, at) => {
    if (old.get(row.id) !== JSON.stringify(row) || before[at]?.id !== row.id) ids.add(row.id)
    old.delete(row.id)
  })
  for (const id of old.keys()) ids.add(id)
  return [...ids]
}

export function activate({ services, setUi }) {
  const entries = resolve(manifest, files)
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const controls = new Map(entries.flatMap((entry) => (entry.controls ?? []).map((control) => [control.id, control])))
  const presenter = createGuide()
  const saveListeners = new Set()
  const ctx = {
    services, controls, presenter, locate, sequence: 0, log: [], selections: new Map(),
    onSave(listener) {
      saveListeners.add(listener)
      return () => saveListeners.delete(listener)
    }
  }
  const commands = createCommands(ctx)
  const guided = createGuided(ctx, commands)

  // Refuse to start unless every published key has exactly one implementation.
  const published = new Set()
  for (const entry of entries) {
    for (const key of [entry.binding, entry.modes?.direct?.binding, entry.modes?.guided?.check, entry.completion?.check])
      if (key) published.add(key)
    if (entry.modes?.guided && !guided.supports(entry.modes.guided.guide)) throw fail('resource_unavailable')
  }
  const registry = { ...commands.queries, ...commands.views, ...commands.direct, ...commands.checks }
  const implemented = Object.keys(registry)
  if (implemented.length !== published.size || implemented.some((key) => !published.has(key)))
    throw fail('resource_unavailable')

  function record(source, operation, ids) {
    ctx.sequence++
    ctx.log.push({ sequence: ctx.sequence, source, operation, ids, at: new Date().toISOString() })
    if (ctx.log.length > LOG) ctx.log.shift()
    // A selection reference is stale once any of its records changes.
    for (const [key, value] of ctx.selections) if (value.ids.some((id) => ids.includes(id))) ctx.selections.delete(key)
  }

  // ---- Sessions ----------------------------------------------------------
  const sessions = new Set()

  function overview() {
    return {
      status: 'succeeded',
      format: manifest.format, app: manifest.app, appVersion: manifest.appVersion, build: manifest.build,
      revision, summary: manifest.summary, scopes: ['application', 'instance'],
      describeLimit: DESCRIBE_LIMIT, place: 'places.list', filter: services.current.filter,
      sequence: ctx.sequence,
      entries: entries.map(indexEntry)
    }
  }

  function details(id) {
    const entry = structuredClone(byId.get(id))
    delete entry.binding
    if (entry.modes) {
      entry.modes = Object.fromEntries(Object.entries(entry.modes).map(([mode, value]) =>
        [mode, mode === 'guided' ? { guide: value.guide, actors: ['user', 'app'] } : {}]))
      const ready = !!services.current.items
      const visible = document.visibilityState === 'visible'
      entry.eligibility = {
        direct: entry.modes.direct ? (ready ? 'available' : 'list_loading') : 'unsupported',
        guided: entry.modes.guided ? (!ready ? 'list_loading' : visible ? 'available' : 'tab_hidden') : 'unsupported'
      }
    }
    if (entry.kind === 'view' && entry.input) entry.renderable = true
    return entry
  }

  function describe(ids) {
    const list = [].concat(ids)
    if (Array.isArray(ids) && (list.length < 1 || list.length > DESCRIBE_LIMIT)) throw fail('invalid', 'Pass 1–' + DESCRIBE_LIMIT + ' IDs.')
    const unknown = list.find((id) => !byId.has(id))
    if (unknown !== undefined) throw fail('unknown_id', unknown)
    const resolved = [...new Set(list)].map(details)
    return Array.isArray(ids) ? { status: 'succeeded', entries: resolved } : { status: 'succeeded', entry: resolved[0] }
  }

  function checkInput(entry, input) {
    const errors = validate(entry.input, input)
    if (errors.length) throw fail('invalid', errors.join('; '))
  }

  async function read(id, input) {
    const entry = byId.get(id)
    if (!entry) throw fail('unknown_id')
    if (entry.kind !== 'query' && entry.kind !== 'state') throw fail('not_query')
    checkInput(entry, input)
    return { status: 'succeeded', id, result: await registry[entry.binding](input), sequence: ctx.sequence }
  }

  async function render(id, input) {
    const entry = byId.get(id)
    if (!entry) throw fail('unknown_id')
    if (entry.kind !== 'view' || !entry.binding) throw fail('not_renderable')
    checkInput(entry, input)
    return { status: 'succeeded', id, result: await registry[entry.binding](input) }
  }

  const snapshot = (request) => ({ ...structuredClone(request), sequence: ctx.sequence })

  async function run(session, id, input, mode, options) {
    const entry = byId.get(id)
    if (!entry) throw fail('unknown_id')
    if (entry.kind !== 'operation') throw fail('not_operation')
    if (mode !== 'direct' && mode !== 'guided') throw fail('unsupported_mode')
    if (!entry.modes[mode]) throw fail('unsupported_mode')
    checkInput(entry, input)
    const request = { requestId: crypto.randomUUID(), id, mode, status: 'pending' }
    session.requests.set(request.requestId, request)
    if (mode === 'direct') {
      try {
        Object.assign(request, { status: 'succeeded' }, await registry[entry.modes.direct.binding](input))
      } catch (error) {
        Object.assign(request, { status: error.code === 'unknown' ? 'unknown' : 'failed', code: error.code ?? 'failed' },
          error.detail && { detail: error.detail })
      }
      return snapshot(request)
    }
    const actor = options?.actor ?? 'user'
    if (actor !== 'user' && actor !== 'app') throw fail('invalid', 'actor must be user or app')
    if (!services.current.items) throw fail('busy', 'The list is still loading.')
    if (guided.active) throw fail('busy', 'Another walkthrough is in progress.')
    const guide = byId.get(entry.modes.guided.guide)
    session.guided.add(request)
    // Reply once the first step is presented or the run has already ended.
    await new Promise((ready) => {
      guided.start(entry, guide, input, actor, request, ready)
        .catch((error) => Object.assign(request, { status: 'failed', code: error.code ?? 'failed' }))
        .finally(() => { session.guided.delete(request); ready() })
    })
    return snapshot(request)
  }

  function point(controlId, input) {
    const control = controls.get(controlId)
    if (!control) throw fail('unknown_id')
    if (guided.active) throw fail('busy', 'A walkthrough is in progress.')
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('invalid')
    const name = control.name && fill(control.name, input)
    if (name && /\{[A-Za-z]/.test(name)) throw fail('invalid', 'Provide values for ' + control.name)
    let within
    if (control.item) {
      if (typeof input.id !== 'string') throw fail('invalid', 'Pass the task id.')
      within = rowOf(input.id)
      if (!within) throw fail('missing', 'The task is not visible in this tab.')
    }
    const target = { role: control.role, ...(name && { name }) }
    const shown = presenter.show(target, control.purpose, { within })
    if (!shown.shown) throw fail(shown.code === 'ambiguous' ? 'ambiguous' : 'missing', 'The control is not visible now.')
    const element = presenter.target
    // Clear when the user uses the control or presses Escape.
    const stop = new AbortController()
    const clear = () => {
      stop.abort()
      if (presenter.target === element) presenter.clear()
    }
    for (const type of ['click', 'input', 'change']) element.addEventListener(type, clear, { signal: stop.signal })
    document.addEventListener('keydown', (event) => event.key === 'Escape' && clear(), { signal: stop.signal })
    return { status: 'succeeded', control: controlId, target, shown: true }
  }

  function createSession(kind) {
    const session = { kind, open: true, requests: new Map(), guided: new Set() }
    const live = () => session.open && (kind !== 'page' || grantUntil() > 0)
    const call = (method) => async (...args) => {
      if (!live()) return { status: 'failed', code: 'closed' }
      try {
        return await method(...args)
      } catch (error) {
        return { status: 'failed', code: error.code ?? 'failed', ...(error.detail && { detail: error.detail }) }
      }
    }
    session.api = {
      overview: call(overview),
      describe: call(describe),
      read: call((id, input = {}) => read(id, input)),
      render: call((id, input = {}) => render(id, input)),
      run: call((id, input = {}, mode = 'direct', options = {}) => run(session, id, input, mode, options)),
      point: call((controlId, input = {}) => point(controlId, input)),
      status: call((requestId) => {
        const request = session.requests.get(requestId)
        if (!request) throw fail('unknown_request')
        return snapshot(request)
      }),
      close: async () => {
        end(session)
        return { status: 'succeeded' }
      }
    }
    session.live = live
    sessions.add(session)
    update()
    return session
  }

  function end(session) {
    if (!session.open) return
    session.open = false
    sessions.delete(session)
    for (const request of session.guided) guided.cancel(request)
    update()
  }

  // ---- Approval and status UI --------------------------------------------
  let request = null
  let link = null // Local bridge state: connected | reconnecting | stale.
  let expiry

  function update() {
    for (const session of [...sessions]) if (!session.live()) end(session)
    const page = [...sessions].some((session) => session.kind === 'page')
    const status = link === 'reconnecting' ? { state: 'reconnecting', text: 'Reconnecting local agent…' }
      : link === 'stale' ? { state: 'reconnecting', text: 'Daybook was updated. Save or cancel your draft, then reload.' }
        : link === 'connected' ? { state: 'connected', text: page ? 'Agents connected' : 'Local agent connected' }
          : page ? { state: 'connected', text: 'Agent connected' } : null
    clearTimeout(expiry)
    const until = grantUntil()
    if (page && until) expiry = setTimeout(update, until - Date.now() + 50)
    setUi(status || request ? createElement(Panel, {
      request: request && { kind: request.kind },
      status,
      onAllow: () => answer(true),
      onDecline: () => answer(false),
      onDisconnect: disconnect
    }) : null)
  }

  function ask(kind) {
    request?.resolve(false)
    return new Promise((resolve) => {
      request = { kind, resolve }
      update()
    })
  }
  function answer(value) {
    const current = request
    request = null
    update()
    current?.resolve(value)
  }
  function dismiss(kind) {
    if (request?.kind === kind) answer(false)
  }

  // One control ends every agent link in this tab and revokes the shared grant.
  function disconnect() {
    storage.remove(GRANT)
    for (const session of [...sessions]) end(session)
    bridge.disconnect()
    update()
  }

  // Early revocation from another tab.
  const onStorage = (event) => event.key === GRANT && update()
  window.addEventListener('storage', onStorage)

  let providing
  function provide() {
    const existing = [...sessions].find((session) => session.kind === 'page' && session.live())
    if (existing) return Promise.resolve(existing.api)
    providing ??= (async () => {
      if (!grantUntil()) {
        if (!await ask('page')) throw Object.assign(Error('denied'), { code: 'denied' })
        storage.set(GRANT, { build: manifest.build, expiresAt: Date.now() + LIFETIME })
      }
      return createSession('page').api
    })().finally(() => { providing = undefined })
    return providing
  }

  const bridge = createBridgeClient({
    revision,
    ask: () => ask('bridge'),
    dismiss: () => dismiss('bridge'),
    createSession: () => createSession('bridge'),
    endSession: (session) => session && end(session),
    setState: (state) => { link = state; update() },
    hasDraft: () => !!services.current.editing
  })

  return {
    provide,
    observe(event) {
      if (event.type === 'save') {
        const [operation, ids] = describeSave(event)
        if (ids.length) record(event.source === 'agent' ? 'agent' : 'ui', operation, ids)
        for (const listener of [...saveListeners]) listener(event)
      } else if (event.type === 'refresh') {
        record('external', null, changedIds(event.before, event.after))
      } else if (event.type === 'agent-invite') {
        bridge.invite(event.id)
      } else if (event.type === 'agent-invite-closed') {
        bridge.inviteClosed(event.id)
      }
    },
    dispose() {
      window.removeEventListener('storage', onStorage)
      for (const session of [...sessions]) end(session)
      bridge.suspend()
      presenter.destroy()
    }
  }
}
