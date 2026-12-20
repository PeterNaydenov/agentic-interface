// Guided runs on the real controls. The manifest's guide supplies the
// instructions and targets; the plans below decide when each step is done,
// by observing app state, never the gesture. actor "user" highlights and
// waits; actor "app" moves a visible pointer and operates the controls until
// the user takes over with a real pointer or key press.
import { fail, fill, pressedFilter, rowOf, until } from './commands.js'

const STEP_MS = 3000 // A demonstrated step must show its effect within this time.
const RUN_MS = 15 * 60 * 1000 // An unattended walkthrough ends as cancelled.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function createGuided(ctx, commands) {
  const state = () => ctx.services.current
  const { presenter } = ctx
  let active

  // Per-guide observation of real app state, aligned with the guide's steps.
  const plans = {
    'guides.create'(input) {
      const title = input.title.trim()
      const field = () => document.getElementById('title')
      let saved
      let other
      const off = ctx.onSave((event) => {
        if (event.source !== 'ui' || event.method !== 'POST' || event.path || saved || other) return
        if (event.saved?.title === title) saved = event.saved
        else other = event.saved
      })
      return {
        release: off,
        values: () => ({ ...input, ...saved }),
        steps: [
          { skip: () => state().editing, done: () => state().editing && !!field() },
          { done: () => saved || field()?.value.trim() === title },
          { done: () => saved },
          { within: () => rowOf(saved?.id) }
        ],
        // Correlate success to this submission only, even with duplicate titles.
        stop(index) {
          if (other) return { status: 'cancelled', code: 'changed_course', observed: { id: other.id, title: other.title } }
          if (index >= 1 && index <= 2 && !saved && !state().editing) return { status: 'cancelled', code: 'cancelled' }
        },
        result: () => saved
      }
    },
    'guides.setCompleted'(input) {
      const item = () => state().items?.find((row) => row.id === input.id)
      if (!item()) throw fail('missing')
      let saved
      const off = ctx.onSave((event) => {
        if (event.source === 'ui' && event.method === 'PATCH' && !event.path && event.saved?.id === input.id &&
            event.saved.completed === input.completed) saved = event.saved
      })
      const reached = () => saved || item()?.completed === input.completed
      return {
        release: off,
        already: item().completed === input.completed ? item() : undefined,
        values: () => ({ ...input, title: item()?.title }),
        steps: [
          { skip: () => !!rowOf(input.id), done: () => !!rowOf(input.id) },
          { within: () => rowOf(input.id), done: reached },
          { within: () => rowOf(input.id) }
        ],
        stop: () => (!item() ? { status: 'failed', code: 'missing' } : undefined),
        result: () => saved ?? item()
      }
    },
    'guides.filter'(input) {
      return {
        values: () => input,
        steps: [
          { skip: () => state().filter === input.filter, done: () => state().filter === input.filter },
          {}
        ],
        stop: () => undefined,
        result: () => ({ filter: input.filter })
      }
    }
  }

  function target(step, values, within) {
    const control = ctx.controls.get(step.target.control)
    const name = control.name && fill(control.name, { ...values, ...step.target.values })
    return { control: control.id, role: control.role, ...(name !== undefined && { name }), item: !!control.item, within }
  }

  function locate({ role, name, item, within }) {
    if (item && !within) return undefined
    return ctx.locate({ role, name }, within ?? document).element
  }

  async function start(entry, guide, input, actor, record, publish) {
    if (active) throw fail('busy', 'Another walkthrough is in progress.')
    const plan = plans[guide.id](input)
    if (plan.already) {
      plan.release?.()
      const items = await commands.fetchItems().catch(() => undefined)
      Object.assign(record, {
        status: 'succeeded', result: plan.already, steps: [],
        evidence: { saved: true, verified: !!items && commands.checks[entry.modes.guided.check](plan.already, input, items), visible: true, already: true }
      })
      return
    }
    presenter.clear()
    const controller = new AbortController()
    const run = { record, actor, controller, ended: false }
    active = run
    record.actor = actor
    record.steps = []
    const deadline = performance.now() + RUN_MS
    // A real pointer or key press stops the demonstration; the user continues.
    const takeOver = (event) => {
      if (!event.isTrusted || run.actor !== 'app') return
      run.actor = 'user'
      record.actor = 'user'
      record.takenOver = true
      controller.abort(Error('taken_over'))
    }
    document.addEventListener('pointerdown', takeOver, { capture: true })
    document.addEventListener('keydown', takeOver, { capture: true })
    const check = (index) => {
      if (run.ended) throw Object.assign(Error('closed'), { outcome: { status: 'cancelled', code: 'closed' } })
      if (performance.now() > deadline) throw Object.assign(Error('timeout'), { outcome: { status: 'cancelled', code: 'timeout' } })
      const outcome = plan.stop(index)
      if (outcome) throw Object.assign(Error(outcome.code), { outcome })
    }
    const setStep = (step) => {
      record.step = step
      record.status = run.actor === 'app' ? 'pending' : 'waiting_for_user'
      publish()
    }

    const values = () => plan.values()

    async function waitForUser(index, step, instruction, stepPlan) {
      const done = stepPlan.done ?? (() => true)
      let shownOn
      for (;;) {
        check(index)
        if (done()) break
        const resolved = target(step, values(), stepPlan.within?.())
        const element = locate(resolved)
        if (element && shownOn !== element) {
          shownOn = element
          record.step.shown = presenter.show({ role: resolved.role, name: resolved.name }, instruction,
            { within: resolved.within }).shown
          record.step.target = { role: resolved.role, ...(resolved.name !== undefined && { name: resolved.name }) }
        } else if (!element && shownOn) {
          shownOn = undefined
          presenter.clear()
        }
        await sleep(100)
      }
      presenter.clear()
    }

    async function demonstrate(index, step, instruction, stepPlan) {
      const done = stepPlan.done ?? (() => true)
      for (let attempt = 0; attempt < 2; attempt++) {
        check(index)
        const resolved = target(step, values(), stepPlan.within?.())
        let element
        await until(() => (element = locate(resolved)), 2000)
        if (!element) return false
        record.step.target = { role: resolved.role, ...(resolved.name !== undefined && { name: resolved.name }) }
        await presenter.moveTo(element, { signal: controller.signal, text: instruction })
        record.step.shown = true
        if (step.action === 'press') await presenter.press(element, { signal: controller.signal })
        if (step.action === 'type') await presenter.type(element, fill(step.text, values()), { signal: controller.signal })
        if (await until(() => { check(index); return !!done() }, STEP_MS)) return true
      }
      return false
    }

    try {
      for (const [index, step] of guide.steps.entries()) {
        const stepPlan = plan.steps[index]
        check(index)
        if (stepPlan.skip?.()) {
          record.steps.push({ index, skipped: true })
          continue
        }
        const instruction = fill(step.instruction, values())
        const resolved = target(step, values(), stepPlan.within?.())
        setStep({
          index, count: guide.steps.length, instruction, control: step.target.control, action: step.action,
          target: { role: resolved.role, ...(resolved.name !== undefined && { name: resolved.name }) },
          actor: run.actor, shown: false
        })
        if (step.action === 'show') {
          // The saved row may render a moment after the save completes.
          let element
          await until(() => (element = locate(target(step, values(), stepPlan.within?.()))), 1500)
          resolved.within = stepPlan.within?.()
          if (element && run.actor === 'app') {
            await presenter.moveTo(element, { signal: controller.signal, text: instruction }).catch(() => {})
            presenter.rest(4000)
            record.step.shown = true
          } else if (element) {
            record.step.shown = presenter.show({ role: resolved.role, name: resolved.name }, instruction, { within: resolved.within }).shown
            setTimeout(() => presenter.target === element && presenter.clear(), 6000)
          }
          record.steps.push({ ...record.step })
          continue
        }
        let finished = false
        if (run.actor === 'app') {
          finished = await demonstrate(index, step, instruction, stepPlan).catch((error) => {
            if (error.outcome) throw error
            return false // Taken over or not operable: continue with the user.
          })
          if (!finished) {
            run.actor = 'user'
            record.actor = 'user'
            record.step.actor = 'user'
            presenter.hideCursor()
          }
        }
        if (!finished) {
          record.status = 'waiting_for_user'
          publish()
          await waitForUser(index, step, instruction, stepPlan)
        }
        record.steps.push({ ...record.step })
      }
      const result = plan.result()
      const items = await commands.fetchItems().catch(() => undefined)
      const verified = !!items && commands.checks[entry.modes.guided.check](result, input, items)
      const visible = entry.id === 'todos.filter' ? pressedFilter() === input.filter
        : commands.viewMatches([].concat(result).filter((row) => row?.id))
      Object.assign(record, {
        status: verified ? 'succeeded' : 'failed', result,
        evidence: entry.id === 'todos.filter' ? { verified, visible } : { saved: true, verified, visible },
        ...(!verified && { code: 'state_unverified' })
      })
    } catch (error) {
      presenter.clear()
      if (run.actor === 'app') presenter.hideCursor()
      Object.assign(record, error.outcome ?? { status: 'failed', code: error.code ?? 'failed' })
    } finally {
      run.ended = true
      active = undefined
      plan.release?.()
      document.removeEventListener('pointerdown', takeOver, { capture: true })
      document.removeEventListener('keydown', takeOver, { capture: true })
      publish()
    }
  }

  return {
    supports: (id) => Object.hasOwn(plans, id),
    get active() { return !!active },
    start,
    // Cancel a walkthrough owned by a closing session.
    cancel(record) {
      if (active && (!record || active.record === record)) {
        active.ended = true
        active.controller.abort(Error('closed'))
      }
    }
  }
}
