import dataPool from '@peter.naydenov/data-pool'
import { validTitle, validChange } from './model.js'

function failure(code) {
  return Object.assign(new Error(code), { code })
}

async function request(method, input) {
  const response = await fetch('/api/todos', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(10000)
  })
  const data = await response.json()
  if (!response.ok) throw failure(data.code || 'storage')
  return data
}

export function createList(render) {
  const pool = dataPool()
  const key = ['items', 'todos']
  const items = () => pool.get(key)
  let busy = false
  let uncertain = false

  async function save(method, input) {
    if (busy) throw failure('busy')
    if (uncertain) throw failure('reconcile')
    if (!(method === 'POST' ? validTitle(input) : validChange(input))) throw failure('invalid')
    busy = true
    try {
      const row = await request(method, input)
      const current = items().filter(item => item.id !== row.id)
      pool.set(key, method === 'POST' ? [row, ...current] :
        items().map(item => item.id === row.id ? row : item))
      render()
      return row
    } catch (error) {
      if (typeof error.code === 'string') throw error
      uncertain = true
      throw failure('unknown')
    } finally {
      busy = false
    }
  }

  return {
    items,
    availability: () => uncertain ? 'reconcile' : busy ? 'busy' : 'ready',
    async load() {
      pool.set(key, await request('GET'))
      render()
    },
    createTodo: input => save('POST', input),
    setCompleted: input => save('PATCH', input)
  }
}
