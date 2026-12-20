import { expectedValues } from '../src/model.js'

// Keep highlighted text and draft values in the page. Only title intersections
// count, and a range extending beyond the list cannot select tasks.
function highlighted() {
  const selection = window.getSelection()
  const root = document.querySelector('#list')
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1 ||
      !root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return []
  const range = selection.getRangeAt(0)
  return [...root.querySelectorAll('li[data-id] .title')]
    .filter((node) => range.intersectsNode(node))
    .map((node) => node.closest('li').dataset.id)
}

export function trackContext(list, filter) {
  let selected
  let sequence = 0
  const changes = []
  const unsubscribe = list.onSave(({ source, command, ids }) => {
    if (selected && ids.some((id) => selected.ids.includes(id))) selected = undefined
    changes.push({ sequence: ++sequence, source, command, ids })
    if (changes.length > 50) changes.shift()
  })

  function current() {
    const ids = highlighted()
    if (!ids.length || ids.length > 100) {
      selected = undefined
    } else if (!selected || selected.ids.length !== ids.length ||
        ids.some((id, i) => id !== selected.ids[i])) {
      const byId = new Map(list.items().map((row) => [row.id, row]))
      const rows = ids.map((id) => byId.get(id))
      selected = rows.every(Boolean)
        ? { ref: crypto.randomUUID(), ids, expected: rows.map(expectedValues) }
        : undefined
    }
    return {
      place: document.querySelector('#editor form') ? 'editor' : 'places.list',
      filter: filter.current(),
      hasDraft: !!document.querySelector('#title')?.value,
      selectedCount: ids.length,
      selection: selected?.ref ?? null,
      sequence
    }
  }

  return {
    current,
    // The tab's change counter. Every save from the UI, an agent or another
    // writer advances it, so a jump shows that someone else changed the list.
    sequence: () => sequence,
    resolve(ref) {
      if (!ref || current().selection !== ref) return
      return { ids: selected.ids, expected: selected.expected }
    },
    changes(after) {
      return {
        sequence,
        missed: after < sequence - changes.length || after > sequence,
        events: changes.filter((change) => change.sequence > after)
      }
    },
    close() {
      unsubscribe()
      changes.length = 0
      selected = undefined
    }
  }
}
