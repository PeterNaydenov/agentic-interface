// Guide presenter for Agentic Interface. Copy into an app and load it only
// with the optional agent runtime. It has no dependencies and works with any
// UI technology that renders accessible controls.
//
//   const guide = createGuide()
//   guide.show({ role: 'button', name: 'All' }, 'Choose All to see every task.')
//   guide.clear()
//
// It finds a control by ARIA role and accessible name, highlights it and shows
// a short instruction next to it. `show` never clicks, types or blocks input.
// For a demonstration the app may also call `moveTo`, `press` and `type`,
// which move a visible pointer and operate the real control. Pass an
// AbortSignal so the user can take over at any moment. The app decides when a
// step is done and what to show next.

const implicit = {
  button: 'button, input[type=button], input[type=submit], input[type=reset], summary',
  checkbox: 'input[type=checkbox]',
  radio: 'input[type=radio]',
  textbox: 'input:not([type]), input[type=text], input[type=search], input[type=email], ' +
    'input[type=url], input[type=tel], input[type=password], input[type=number], textarea',
  combobox: 'select',
  link: 'a[href]',
  heading: 'h1, h2, h3, h4, h5, h6'
}

const roles = Object.keys(implicit)
const squash = (text) => (text ?? '').replace(/\s+/g, ' ').trim()

// Visible text without parts hidden from assistive technology.
function textOf(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent
  if (node.nodeType !== Node.ELEMENT_NODE || node.getAttribute('aria-hidden') === 'true') return ''
  return [...node.childNodes].map(textOf).join('')
}

// A practical subset of the accessible name computation.
export function accessibleName(element) {
  const label = element.getAttribute('aria-label')
  if (squash(label)) return squash(label)
  const ids = element.getAttribute('aria-labelledby')
  if (ids) {
    const text = ids.split(/\s+/).map((id) => element.ownerDocument.getElementById(id))
      .filter(Boolean).map(textOf).join(' ')
    if (squash(text)) return squash(text)
  }
  if (element.labels?.length) {
    // A wrapping label includes the control itself. Use the label's own text.
    const text = [...element.labels].map((node) => textOf(node)).join(' ')
    if (squash(text)) return squash(text)
  }
  if (element.matches('input[type=button], input[type=submit], input[type=reset]')) return squash(element.value)
  if (element.matches('button, a, summary, h1, h2, h3, h4, h5, h6, [role]')) {
    const text = squash(textOf(element))
    if (text) return text
  }
  return squash(element.getAttribute('title') || element.getAttribute('placeholder'))
}

function roleOf(element) {
  const explicit = element.getAttribute('role')?.split(/\s+/)[0]
  if (explicit) return explicit
  return roles.find((role) => element.matches(implicit[role]))
}

function visible(element) {
  if (!element.getClientRects().length) return false
  const style = getComputedStyle(element)
  return style.visibility !== 'hidden' && !element.closest('[hidden], [inert]')
}

// Exactly one visible match, or nothing. Never guess between candidates.
export function locate({ role, name }, within = document) {
  if (!roles.includes(role) && !/^[a-z]+$/.test(role ?? '')) return { code: 'invalid_target' }
  const selector = [implicit[role], '[role="' + role + '"]'].filter(Boolean).join(', ')
  const matches = [...within.querySelectorAll(selector)]
    .filter((element) => roleOf(element) === role && visible(element) &&
      (name === undefined || accessibleName(element) === squash(name)))
  if (matches.length === 1) return { element: matches[0] }
  return { code: matches.length ? 'ambiguous' : 'not_found' }
}

const styles = `
[data-agentic-guide=ring] {
  position: fixed; z-index: 2147483646; pointer-events: none; box-sizing: border-box;
  border: 3px solid var(--agentic-guide-color, #c26b1a); border-radius: 10px;
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--agentic-guide-color, #c26b1a) 25%, transparent);
  animation: agentic-guide-pulse 1.6s ease-in-out infinite;
}
[data-agentic-guide=callout] {
  position: fixed; z-index: 2147483647; pointer-events: none; max-width: min(320px, calc(100vw - 24px));
  padding: 8px 12px; border-radius: 10px; font: 600 14px/1.4 system-ui, sans-serif;
  color: var(--agentic-guide-text, #fff); background: var(--agentic-guide-color, #c26b1a);
  box-shadow: 0 6px 20px rgb(0 0 0 / .18);
}
@keyframes agentic-guide-pulse { 50% { box-shadow: 0 0 0 9px transparent } }
@media (prefers-reduced-motion: reduce) { [data-agentic-guide=ring] { animation: none } }
`

export function createGuide({ document: doc = globalThis.document } = {}) {
  let current
  let frame
  let style

  function place() {
    if (!current) return
    const { element, ring, callout } = current
    if (!element.isConnected || !visible(element)) return clear()
    const box = element.getBoundingClientRect()
    Object.assign(ring.style, {
      left: box.left - 5 + 'px', top: box.top - 5 + 'px',
      width: box.width + 10 + 'px', height: box.height + 10 + 'px'
    })
    const below = box.bottom + 12 + callout.offsetHeight < innerHeight
    const left = Math.min(Math.max(12, box.left), innerWidth - callout.offsetWidth - 12)
    Object.assign(callout.style, {
      left: left + 'px', top: (below ? box.bottom + 12 : box.top - callout.offsetHeight - 12) + 'px'
    })
    frame = requestAnimationFrame(place)
  }

  // Remove the highlight and restore the control's own description.
  function clear() {
    cancelAnimationFrame(frame)
    if (!current) return
    const { element, ring, callout, described } = current
    ring.remove()
    callout.remove()
    if (described === null) element.removeAttribute('aria-describedby')
    else element.setAttribute('aria-describedby', described)
    current = undefined
  }

  function show(target, text, { within } = {}) {
    clear()
    const found = locate(target, within ?? doc)
    if (!found.element) return { shown: false, code: found.code }
    if (!style) {
      style = doc.createElement('style')
      style.dataset.agenticGuide = 'style'
      style.textContent = styles
      doc.head.append(style)
    }
    const element = found.element
    const ring = doc.createElement('div')
    ring.dataset.agenticGuide = 'ring'
    const callout = doc.createElement('div')
    callout.dataset.agenticGuide = 'callout'
    callout.id = 'agentic-guide-' + crypto.randomUUID()
    callout.setAttribute('role', 'status')
    callout.textContent = text
    doc.body.append(ring, callout)
    const described = element.getAttribute('aria-describedby')
    element.setAttribute('aria-describedby', [described, callout.id].filter(Boolean).join(' '))
    current = { element, ring, callout, described }
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    place()
    return { shown: true }
  }

  // Destroying a presenter keeps a demonstration pointer resting where it is,
  // so consecutive demonstrations continue from the same place.
  function destroy() {
    clear()
    rest()
    style?.remove()
    style = undefined
  }

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  const pause = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(resolve, reduced() ? 0 : ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason)
    }, { once: true })
  })

  // Demonstration: one visible pointer per page moves to each control and
  // operates it through the real interface, so the app's own handlers run as
  // for a person. The caption travels with the pointer instead of a border.
  async function moveTo(element, { signal, text } = {}) {
    const node = cursorFor(doc)
    node.wake()
    node.track(undefined)
    if (text !== undefined) node.say(text)
    const { x, y } = aim(element)
    const duration = reduced() ? 0 : 750
    node.element.style.transition = duration
      ? `left ${duration}ms cubic-bezier(.45,.05,.3,1), top ${duration}ms cubic-bezier(.45,.05,.3,1), opacity .3s`
      : 'opacity .3s'
    Object.assign(node.element.style, { left: x + 'px', top: y + 'px' })
    node.side(x)
    await pause(duration + 80, signal)
    // Stay on the element even if the layout moves it, such as when a form
    // above it closes or a row is inserted.
    node.track(element)
  }

  async function press(element, { signal } = {}) {
    cursorFor(doc).click()
    await pause(180, signal)
    element.focus({ preventScroll: true })
    element.click()
  }

  // Type one character at a time through the native value setter, so
  // frameworks that track input see every change.
  async function type(element, text, { signal } = {}) {
    element.focus({ preventScroll: true })
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set
    if (!setter) throw Error('not_typable')
    let value = ''
    setter.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
    for (const character of reduced() ? [text] : [...text]) {
      await pause(60, signal)
      value += character
      setter.call(element, value)
      element.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }

  // Leave the pointer over the last control, then fade it out.
  function rest(after) {
    pointers.get(doc)?.rest(after)
  }

  function hideCursor() {
    pointers.get(doc)?.remove()
  }

  return {
    show, clear, destroy, moveTo, press, type, rest, hideCursor,
    get target() { return current?.element }
  }
}

// The pointer's tip sits near the left of the control, vertically centred.
function aim(element) {
  const box = element.getBoundingClientRect()
  return { x: box.left + Math.min(box.width / 2, 24), y: box.top + box.height / 2 }
}

// One shared pointer per document. It rests after a demonstration and fades
// out on its own, or at once when the user clicks or presses a key.
const pointers = new WeakMap()

function cursorFor(doc) {
  const existing = pointers.get(doc)
  if (existing?.element.isConnected) return existing
  const element = doc.createElement('div')
  element.dataset.agenticGuide = 'cursor'
  element.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">' +
    '<path d="M3 2l18 10-8 2-3 8z" fill="#fff" stroke="#1d1d1d" stroke-width="1.6" stroke-linejoin="round"/></svg>' +
    '<span data-agentic-guide="caption" role="status"></span>'
  Object.assign(element.style, {
    position: 'fixed', zIndex: 2147483647, pointerEvents: 'none', left: innerWidth / 2 + 'px',
    top: innerHeight / 2 + 'px', filter: 'drop-shadow(0 2px 3px rgb(0 0 0 / .3))'
  })
  const caption = element.querySelector('span')
  Object.assign(caption.style, {
    position: 'absolute', top: '24px', left: '18px', whiteSpace: 'nowrap', maxWidth: 'min(280px, 80vw)',
    overflow: 'hidden', textOverflow: 'ellipsis', padding: '5px 10px', borderRadius: '8px',
    font: '600 13px/1.4 system-ui, sans-serif', color: 'var(--agentic-guide-text, #fff)',
    background: 'var(--agentic-guide-color, #c26b1a)'
  })
  doc.body.append(element)
  let timer
  let frame
  let followed
  const stop = new AbortController()
  // Re-aim every frame while following, so the pointer never points at the
  // place where its element used to be.
  function follow() {
    if (!followed?.isConnected) return
    const { x, y } = aim(followed)
    const left = parseFloat(element.style.left)
    const top = parseFloat(element.style.top)
    if (Math.abs(left - x) > 1 || Math.abs(top - y) > 1) {
      element.style.transition = 'left .2s ease-out, top .2s ease-out, opacity .3s'
      Object.assign(element.style, { left: x + 'px', top: y + 'px' })
      pointer.side(x)
    }
    frame = requestAnimationFrame(follow)
  }
  const pointer = {
    element,
    track(target) {
      cancelAnimationFrame(frame)
      followed = target
      if (target) frame = requestAnimationFrame(follow)
    },
    say(text) { caption.textContent = text; caption.hidden = !text },
    side(x) {
      const left = x < innerWidth - 300
      Object.assign(caption.style, left ? { left: '18px', right: '' } : { left: '', right: '-4px' })
    },
    wake() {
      clearTimeout(timer)
      element.style.opacity = '1'
    },
    click() {
      element.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(.82)' }, { transform: 'scale(1)' }],
        { duration: 220 })
    },
    rest(after = 4000) {
      clearTimeout(timer)
      timer = setTimeout(() => {
        element.style.opacity = '0'
        timer = setTimeout(pointer.remove, 400)
      }, after)
    },
    remove() {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      followed = undefined
      stop.abort()
      element.remove()
      if (pointers.get(doc) === pointer) pointers.delete(doc)
    }
  }
  const dismiss = (event) => {
    if (event.isTrusted && (event.type === 'pointerdown' || event.key === 'Escape' || event.type === 'keydown'))
      pointer.remove()
  }
  doc.addEventListener('pointerdown', dismiss, { capture: true, signal: stop.signal })
  doc.addEventListener('keydown', dismiss, { capture: true, signal: stop.signal })
  pointers.set(doc, pointer)
  return pointer
}
