// Compare two saved benchmark runs, metric by metric, for every app found in
// both. Usage: node compare.mjs results/before.json results/after.json
import { readFileSync } from 'node:fs'

// Every comparable median as [label, value, unit], keyed by a stable path.
function metrics(app) {
  const out = new Map()
  const put = (key, label, value, unit) => { if (typeof value === 'number') out.set(key, { label, value, unit }) }
  if (app.size) {
    put('size.js', 'Initial JS (gzip)', app.size.initialJs.gzip / 1024, 'kB')
    put('size.lazy', 'Agent layer (JS gzip)', (app.size.lazyJs.gzip ?? 0) / 1024, 'kB')
  }
  for (const [count, at] of Object.entries(app)) {
    if (!/^\d+$/.test(count)) continue
    for (const [profile, load] of Object.entries(at.load ?? {}))
      for (const metric of ['fcp', 'ready'])
        put(`${count}.load.${profile}.${metric}`, `${count} tasks · ${profile} load · ${metric === 'fcp' ? 'first paint' : 'list ready'}`, load[metric]?.median, 'ms')
    if (at.memory) {
      put(`${count}.heap`, `${count} tasks · JS heap`, at.memory.heapMB, 'MB')
      put(`${count}.nodes`, `${count} tasks · DOM nodes`, at.memory.domNodes, '')
    }
    for (const [profile, actions] of Object.entries(at.interaction ?? {}))
      for (const [action, m] of Object.entries(actions))
        put(`${count}.ui.${profile}.${action}`, `${count} tasks · ${profile} · ${action}`, m.dom.median, 'ms')
    if (at.agent?.available)
      for (const key of ['read', 'filter', 'create', 'batch', 'render'])
        put(`${count}.agent.${key}`, `${count} tasks · agent · ${key}`, at.agent[key]?.median, 'ms')
  }
  return out
}

export function compare(before, after) {
  const lines = ['# Benchmark comparison', '',
    `Before: ${before.date} · After: ${after.date}. Medians. A negative change is faster or smaller. ✓ and ✗ mark changes of at least 5% and 1 ms (0.5 kB, 0.2 MB).`]
  for (const name of Object.keys(after.apps)) {
    if (!before.apps[name]) continue
    const old = metrics(before.apps[name])
    const now = metrics(after.apps[name])
    lines.push('', '## ' + name, '', '| Metric | Before | After | Change |', '|---|---|---|---|')
    for (const [key, { label, value, unit }] of now) {
      const prior = old.get(key)
      if (!prior) continue
      const change = prior.value ? (value - prior.value) / prior.value * 100 : 0
      // Ignore noise: a mark needs 5% and a minimum absolute difference.
      const floor = { ms: 1, kB: 0.5, MB: 0.2, '': 1 }[unit]
      const real = Math.abs(change) >= 5 && Math.abs(value - prior.value) >= floor
      const mark = !real ? '' : change < 0 ? ' ✓' : ' ✗'
      const show = (v) => (unit === '' ? Math.round(v) : v.toFixed(1)) + (unit ? ' ' + unit : '')
      lines.push(`| ${label} | ${show(prior.value)} | ${show(value)} | ${change > 0 ? '+' : ''}${change.toFixed(0)}%${mark} |`)
    }
  }
  return lines.join('\n') + '\n'
}

if (import.meta.main) {
  const [before, after] = process.argv.slice(2)
  if (!before || !after) {
    console.error('Usage: node compare.mjs results/before.json results/after.json')
    process.exitCode = 1
  } else {
    console.log(compare(JSON.parse(readFileSync(before, 'utf8')), JSON.parse(readFileSync(after, 'utf8'))))
  }
}
