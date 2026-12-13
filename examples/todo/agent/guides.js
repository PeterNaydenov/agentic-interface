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

// Observe the real UI. No guide calls a command or synthesizes a gesture.
export function guide(entry, input, steps, filter, update, follow) {
  const create = entry.id === 'todos.create'
  const filtering = entry.id === 'todos.filter'
  const editor = document.querySelector('#editor')
  let form = editor.querySelector('form')
  const events = new AbortController()
  const observer = new MutationObserver(inspect)
  function stop() {
    observer.disconnect()
    events.abort()
  }
  function finish(state) {
    stop()
    update(state)
  }
  function step(index, target) {
    update({ status: 'waiting_for_user', step: { ...steps[index], target } })
  }
  function inspect() {
    if (filtering) {
      if (filter() === input.filter)
        finish({ status: 'succeeded', result: input, evidence: 'filterVisible' })
      else step(0, input.filter)
      return
    }
    if (form && !form.isConnected && create) return finish({ status: 'cancelled', code: 'form_closed' })
    form = editor.querySelector('form')
    if (filter() !== 'All') return step(0, 'All')
    if (create) {
      if (!form) return step(1, 'New todo')
      if (form.elements.title.value.trim() !== input.title.trim()) return step(2, input.title)
      return step(3, 'Save')
    }
    const node = row(input.id)
    if (!node) return finish({ status: 'failed', code: 'missing' })
    if (node.querySelector('input').checked === input.completed) {
      return finish({ status: 'succeeded', result: input, evidence: 'already_visible' })
    }
    step(1, input)
  }

  document.addEventListener(
    'saving',
    (event) => {
      if (filtering) return
      const { input: submitted, pending } = event.detail
      if (create !== (event.target.tagName === 'FORM')) return
      if (!create && input.id !== submitted.id) return
      stop()
      const changed = create
        ? input.title.trim() !== submitted.title.trim()
        : input.completed !== submitted.completed
      follow(pending, changed)
    },
    { signal: events.signal }
  )
  observer.observe(editor, { childList: true })
  observer.observe(document.querySelector('nav'), { subtree: true, attributes: true })
  editor.addEventListener('input', inspect, { signal: events.signal })
  inspect()
  return stop
}
