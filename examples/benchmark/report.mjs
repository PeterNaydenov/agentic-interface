// Render a saved run as RESULTS.md. Usage: node report.mjs results/<run>.json
import { readFileSync } from 'node:fs'

export function report(r) {
  const sizes = [...new Set(Object.values(r.apps).flatMap((app) => Object.keys(app).filter((key) => /^\d+$/.test(key)).map(Number)))].sort((a, b) => a - b)
  const names = Object.keys(r.apps)
  const kb = (b) => (b / 1024).toFixed(1) + ' kB'
  const ms = (s) => s ? s.median.toFixed(1) + ' ms' : '—'
  const row = (label, get) => '| ' + label + ' | ' + names.map((n) => { try { return get(r.apps[n]) ?? '—' } catch { return '—' } }).join(' | ') + ' |'
  const head = (title) => ['', '### ' + title, '', '| | ' + names.join(' | ') + ' |', '|---|' + names.map(() => '---').join('|') + '|']
  const lines = ['# Daybook stack comparison', '',
    `${r.date.slice(0, 10)} · ${r.platform} · Node ${r.node} · Chromium ${r.browser}. Medians; production builds served by \`vite preview\` with the same local backend.`]
  if (names.some((n) => r.apps[n].size)) {
    lines.push(...head('Size (ordinary visit)'),
      row('Initial JS (raw)', (a) => kb(a.size.initialJs.raw)),
      row('Initial JS (gzip)', (a) => kb(a.size.initialJs.gzip)),
      row('Initial JS (brotli)', (a) => kb(a.size.initialJs.brotli)),
      row('Initial CSS (gzip)', (a) => kb(a.size.initialCss.gzip)),
      row('Agent layer, loaded on request (JS gzip)', (a) => kb(a.size.lazyJs.gzip ?? 0)),
      row('Agent knowledge, loaded on request (JSON gzip)', (a) => kb(a.size.lazyJson.gzip ?? 0)))
  }
  for (const count of sizes) {
    const has = (k) => names.some((n) => r.apps[n][count]?.[k])
    if (has('load')) {
      lines.push(...head(`Load — ${count} tasks`))
      for (const profile of ['desktop', 'mobile']) {
        if (!names.some((n) => r.apps[n][count].load[profile])) continue
        lines.push(row(`${profile}: first contentful paint`, (a) => ms(a[count].load[profile].fcp)),
          row(`${profile}: list ready`, (a) => ms(a[count].load[profile].ready)))
      }
      lines.push(row('Transferred', (a) => kb(a[count].load.desktop.bytes.median)))
    }
    if (has('memory')) {
      lines.push(...head(`Memory — ${count} tasks`),
        row('JS heap after GC', (a) => a[count].memory.heapMB + ' MB'),
        row('DOM nodes', (a) => a[count].memory.domNodes))
    }
    if (has('interaction')) {
      lines.push(...head(`Interactions — ${count} tasks (DOM updated / next frame)`))
      for (const profile of ['desktop', 'cpu4x']) {
        if (!names.some((n) => r.apps[n][count].interaction[profile])) continue
        for (const [key, label] of [['filterCompleted', 'Filter → Completed'], ['filterOpen', 'Filter → Open'],
          ['filterAll', 'Filter → All'], ['toggle', 'Complete task (incl. save)'], ['openForm', 'Open form'],
          ['create', 'Create task (incl. save)']]) {
          lines.push(row(`${profile}: ${label}`, (a) => {
            const m = a[count].interaction[profile][key]
            return m.dom.median.toFixed(1) + ' / ' + m.frame.median.toFixed(1) + ' ms'
          }))
        }
      }
    }
    if (has('agent')) {
      lines.push(...head(`Agent operations in the page — ${count} tasks`),
        row('Overview', (a) => a[count].agent.available ? a[count].agent.overview.toFixed(1) + ' ms' : 'not available'),
        row('Describe one task', (a) => a[count].agent.available ? a[count].agent.describe.toFixed(1) + ' ms' : '—'))
      for (const [key, label] of [['read', 'Read open tasks'], ['filter', 'Switch filter'], ['create', 'Create task'],
        ['batch', 'Complete by title'], ['render', 'Render list view']])
        lines.push(row(label, (a) => a[count].agent.available ? ms(a[count].agent[key]) : '—'))
    }
  }
  return lines.join('\n') + '\n'
}

if (import.meta.main) {
  const [file] = process.argv.slice(2)
  if (!file) {
    console.error('Usage: node report.mjs results/<run>.json')
    process.exitCode = 1
  } else {
    console.log(report(JSON.parse(readFileSync(file, 'utf8'))))
  }
}
