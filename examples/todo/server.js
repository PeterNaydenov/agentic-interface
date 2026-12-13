import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { calendarDay, validChange, validTitle } from './src/model.js'

function seed(now) {
  const monday = -((now.getUTCDay() + 6) % 7)
  return [
    ['Pick up coffee beans', 0],
    ['Send the project brief', 0],
    ['Book train tickets', 1],
    ['Plan the weekend hike', monday + 7],
    ['Water the plants', null],
    ['Pick up coffee beans', monday - 1, true],
    ['Organize desk', 0, true]
  ].map(([title, day, completed = false]) => ({
    id: randomUUID(),
    listId: 'personal',
    title,
    completed,
    dueDate: day === null ? null : calendarDay(now, day)
  }))
}

// Local, single-list fixture. Only the server chooses IDs and list membership.
export function todoApi(file) {
  function persist(items) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file + '.tmp', JSON.stringify(items))
    renameSync(file + '.tmp', file)
  }
  if (!existsSync(file)) persist(seed(new Date()))

  return async (req, res) => {
    const reply = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    try {
      if (req.url !== '/') return reply(404, { code: 'missing' })
      const load = () => JSON.parse(readFileSync(file, 'utf8'))
      if (req.method === 'GET') return reply(200, load())
      if (!['POST', 'PATCH'].includes(req.method)) return reply(405, { code: 'method' })
      if (
        req.headers.origin !== 'http://' + req.headers.host ||
        req.headers['content-type'] !== 'application/json'
      ) {
        return reply(403, { code: 'denied' })
      }
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 65536) return reply(413, { code: 'too_large' })
      }
      let input
      try {
        input = JSON.parse(raw)
      } catch {
        return reply(400, { code: 'invalid' })
      }
      const create = req.method === 'POST'
      if (!(create ? validTitle(input) : validChange(input))) return reply(400, { code: 'invalid' })
      const items = load()
      let item
      if (create) {
        item = {
          id: randomUUID(),
          listId: 'personal',
          title: input.title.trim(),
          completed: false,
          dueDate: null
        }
        items.unshift(item)
      } else {
        item = items.find((row) => row.id === input.id)
        if (!item) return reply(404, { code: 'missing' })
        item.completed = input.completed
      }
      persist(items)
      reply(200, item)
    } catch {
      reply(500, { code: 'storage' })
    }
  }
}
