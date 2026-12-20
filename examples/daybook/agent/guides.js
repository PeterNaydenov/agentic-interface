import { createGuide, locate } from '../../../skills/agentic-interface/assets/guide.js'

function row(id) {
  return [...document.querySelectorAll('#list li')].find((item) => item.dataset.id === id)
}

export function visible(item) {
  const node = row(item.id)
  return (
    !!node?.getClientRects().length &&
    node.querySelector('.title').textContent === item.title &&
    node.querySelector('input').checked === item.completed
  )
}

// Fill `{field}` from the step's own values, then the request input.
function fill(text, values) {
  return text?.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (match, key) =>
    typeof values[key] === 'string' ? values[key] : match)
}

// Resolve a declared control to an accessible role and name. An item control
// is searched only inside the row of the requested record.
export function resolveControl(control, values) {
  const name = fill(control.name, values)
  if (name && /\{[A-Za-z]/.test(name)) return
  const within = control.item ? row(values.id) : undefined
  if (control.item && !within) return
  return { control: control.id, role: control.role, ...(name && { name }), within }
}

// Highlight one declared control outside a guide, then clear on interaction.
export function pointer() {
  const presenter = createGuide()
  let stop
  function clear() {
    stop?.abort()
    presenter.clear()
  }
  return {
    show(control, values, text) {
      clear()
      const target = resolveControl(control, values)
      if (!target) return { shown: false, code: 'not_found' }
      const result = presenter.show(target, text, { within: target.within })
      if (!result.shown) return result
      stop = new AbortController()
      const done = (event) => {
        if (event.type !== 'keydown' || event.key === 'Escape' || presenter.target?.contains(event.target)) clear()
      }
      document.addEventListener('pointerdown', done, { capture: true, signal: stop.signal })
      document.addEventListener('keydown', done, { capture: true, signal: stop.signal })
      return { shown: true, target: { control: target.control, role: target.role, name: target.name } }
    },
    clear,
    destroy() {
      clear()
      presenter.destroy()
    }
  }
}

// Observe the real UI. A guide never calls a command. With the user as actor
// it highlights the next control and waits. With the app as actor it
// demonstrates: a visible pointer moves to each control and operates it
// through the interface, so the app's own handlers run as they would for a
// person. Any real pointer or key input from the user stops the demonstration
// and hands the current step back to them.
export function guide(entry, input, steps, filter, update, follow, controls, actor = 'user') {
  const create = entry.id === 'todos.create'
  const filtering = entry.id === 'todos.filter'
  const editor = document.querySelector('#editor')
  let form = editor.querySelector('form')
  const events = new AbortController()
  const observer = new MutationObserver(inspect)
  const presenter = createGuide()
  const reveal = pointer()
  let demonstrating = actor === 'app'
  let demo = demonstrating ? new AbortController() : undefined
  let performing = false
  let shownIndex
  const attempts = new Map()

  function stop(all = true) {
    observer.disconnect()
    events.abort()
    demo?.abort()
    // destroy() leaves a demonstration pointer resting over the last control.
    presenter.destroy()
    if (all) reveal.destroy()
  }
  function finish(state) {
    stop(false)
    update(state)
  }

  // The user acts: stop the demonstration and keep the current step for them.
  function takeOver(event) {
    if (!demonstrating || !event.isTrusted) return
    demonstrating = false
    demo.abort()
    presenter.hideCursor()
    shownIndex = undefined
    queueMicrotask(inspect)
  }
  if (demonstrating) {
    document.addEventListener('pointerdown', takeOver, { capture: true, signal: events.signal })
    document.addEventListener('keydown', takeOver, { capture: true, signal: events.signal })
  }

  function target(index) {
    const { target } = steps[index]
    const control = target && controls.get(target.control)
    return control && resolveControl(control, { ...input, ...target.values })
  }
  function describe(index, resolved, shown) {
    const { instruction, observe } = steps[index]
    return {
      instruction: fill(instruction, input), observe,
      ...(resolved && { target: { control: resolved.control, role: resolved.role, name: resolved.name } }),
      shown, actor: demonstrating ? 'app' : 'user'
    }
  }

  function step(index) {
    const resolved = target(index)
    const text = fill(steps[index].instruction, input)
    let shown = false
    // Keep the highlight steady while the user works on the same step.
    if (resolved && shownIndex === index && presenter.target?.isConnected) shown = true
    else if (resolved) {
      shown = presenter.show(resolved, text, { within: resolved.within }).shown
      shownIndex = shown ? index : undefined
    } else {
      presenter.clear()
      shownIndex = undefined
    }
    update({ status: 'waiting_for_user', step: describe(index, resolved, shown) })
  }

  // Demonstrate one step, then let the observed state choose the next one.
  async function perform(index) {
    const { action, text } = steps[index]
    const resolved = target(index)
    const tries = (attempts.get(index) ?? 0) + 1
    attempts.set(index, tries)
    // A step the app could not complete twice goes back to the user.
    if (!resolved || !action || action === 'show' || tries > 2) {
      demonstrating = false
      presenter.hideCursor()
      return step(index)
    }
    performing = true
    try {
      // The moving pointer carries the caption. No border during a demonstration.
      presenter.clear()
      shownIndex = undefined
      const { element } = locate(resolved, resolved.within ?? document)
      update({ status: 'pending', step: describe(index, resolved, !!element) })
      if (!element) throw Error('not_found')
      await presenter.moveTo(element, { signal: demo.signal, text: fill(steps[index].instruction, input) })
      if (action === 'type') await presenter.type(element, fill(text, input), { signal: demo.signal })
      else await presenter.press(element, { signal: demo.signal })
      await new Promise((resolve) => setTimeout(resolve, 120))
    } catch {
      // Taken over or interrupted. The current step goes back to the user.
    } finally {
      performing = false
      if (!events.signal.aborted) inspect()
    }
  }

  function next(index) {
    return demonstrating ? perform(index) : step(index)
  }

  function inspect() {
    if (performing || events.signal.aborted) return
    if (filtering) {
      if (filter() === input.filter)
        finish({ status: 'succeeded', result: input, evidence: { visible: true } })
      else next(0)
      return
    }
    if (form && !form.isConnected && create) return finish({ status: 'cancelled', code: 'form_closed' })
    form = editor.querySelector('form')
    if (filter() !== 'All') return next(0)
    if (create) {
      if (!form) return next(1)
      if (form.elements.title.value.trim() !== input.title.trim()) return next(2)
      return next(3)
    }
    const node = row(input.id)
    if (!node) return finish({ status: 'failed', code: 'missing' })
    if (node.querySelector('input').checked === input.completed) {
      return finish({ status: 'succeeded', result: input, evidence: { verified: true, visible: true } })
    }
    next(1)
  }

  // After a save, point at the saved record if the guide has a `show` step.
  function showSaved(saved) {
    const index = steps.findIndex((item) => item.action === 'show')
    if (index < 0 || !saved?.id) return
    const { target: declared, instruction } = steps[index]
    const control = declared && controls.get(declared.control)
    if (!control) return
    const values = { ...input, ...saved, ...declared.values }
    const text = fill(instruction, { ...input, ...saved })
    if (!demonstrating) return reveal.show(control, values, text)
    // In a demonstration the pointer glides to the saved record and rests there.
    const resolved = resolveControl(control, values)
    const element = resolved && locate(resolved, resolved.within ?? document).element
    if (!element) return
    const finale = createGuide()
    finale.moveTo(element, { text }).then(() => finale.rest(5000), () => {})
  }

  document.addEventListener(
    'saving',
    (event) => {
      if (filtering) return
      const { input: submitted, pending } = event.detail
      if (create !== (event.target.tagName === 'FORM')) return
      if (!create && input.id !== submitted.id) return
      const changed = create
        ? input.title.trim() !== submitted.title.trim()
        : input.completed !== submitted.completed
      stop(false)
      follow(pending, changed)
      if (!changed) pending.then(showSaved, () => {})
    },
    { signal: events.signal }
  )
  observer.observe(editor, { childList: true })
  observer.observe(document.querySelector('nav'), { subtree: true, attributes: true })
  editor.addEventListener('input', inspect, { signal: events.signal })
  inspect()
  return () => stop(true)
}
