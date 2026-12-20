// Shared test setup: a production preview on port 5174 with a temporary
// TODO_DATA file, and Chromium through the playwright library.
import { spawn, execFile } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { chromium } from 'playwright'

export const root = fileURLToPath(new URL('..', import.meta.url))
export const origin = 'http://127.0.0.1:5174'
export const callScript = join(root, '../../skills/use-agentic-interface/scripts/call.mjs')
const run = promisify(execFile)

export async function startApp() {
  const dir = mkdtempSync(join(tmpdir(), 'daybook-test-'))
  const data = join(dir, 'list.json')
  const server = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'preview'], {
    cwd: root, env: { ...process.env, TODO_DATA: data }, stdio: ['ignore', 'pipe', 'pipe']
  })
  let log = ''
  server.stdout.on('data', (chunk) => { log += chunk })
  server.stderr.on('data', (chunk) => { log += chunk })
  const deadline = Date.now() + 15000
  for (;;) {
    if (server.exitCode !== null) throw Error('Preview exited:\n' + log)
    try {
      if ((await fetch(origin + '/api/todos')).ok) break
    } catch {}
    if (Date.now() > deadline) throw Error('Preview did not start:\n' + log)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  const browser = await chromium.launch()
  return {
    browser, data, log: () => log,
    async stop() {
      await browser.close()
      const exited = new Promise((resolve) => server.once('exit', resolve))
      server.kill('SIGTERM')
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3000))])
      if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

// Reset the list between tests through the public API only.
export async function resetList(titles) {
  const items = await (await fetch(origin + '/api/todos')).json()
  const json = (method, body, path = '') => fetch(origin + '/api/todos' + path, {
    method, headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body)
  }).then(async (response) => {
    if (!response.ok) throw Error(method + ' ' + response.status + ' ' + await response.text())
    return response.json()
  })
  if (items.length) await json('DELETE', { ids: items.map((item) => item.id) })
  if (titles?.length) await json('POST', { mutationId: crypto.randomUUID(), titles })
  return (await fetch(origin + '/api/todos')).json()
}

export async function openPage(browser, { initScript } = {}) {
  const context = await browser.newContext()
  const page = await context.newPage()
  if (initScript) await page.addInitScript(initScript)
  const requests = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto(origin + '/')
  await page.getByRole('button', { name: 'New todo' }).waitFor()
  await page.waitForFunction(() => !document.getElementById('new').disabled)
  return { page, context, requests }
}

// Approve a page-hook session in this page and keep it as window.__agent.
export async function connectPage(page) {
  const pending = page.evaluate(async () => {
    window.__agent = await window.provideAgent()
    return (await window.__agent.overview()).app
  })
  const dialog = page.getByRole('dialog', { name: 'Allow an agent in this tab?' })
  // A remembered grant connects without a prompt.
  const first = await Promise.race([pending.then(() => 'connected'),
    dialog.waitFor({ timeout: 5000 }).then(() => 'asked', () => 'none')])
  if (first === 'asked') await dialog.getByRole('button', { name: 'Allow' }).click()
  return pending
}

export const agent = (page, method, ...args) =>
  page.evaluate(([name, list]) => window.__agent[name](...list), [method, args])

export async function waitStatus(page, requestId, accept, timeout = 15000) {
  const end = Date.now() + timeout
  for (;;) {
    const status = await agent(page, 'status', requestId)
    if (accept.includes(status.status)) return status
    if (Date.now() > end) throw Error('Timed out at ' + JSON.stringify(status))
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

// The operating skill's local helper, run exactly as an agent would.
export async function call(args, tab) {
  try {
    const { stdout } = await run(process.execPath, [callScript, origin + '/', JSON.stringify(args), ...(tab ? [tab] : [])],
      { cwd: join(root, '../../skills/use-agentic-interface'), timeout: 20000 })
    return JSON.parse(stdout)
  } catch (error) {
    if (error.stderr) return { exit: error.code, ...JSON.parse(error.stderr) }
    throw error
  }
}

export async function waitStep(page, requestId, index, timeout = 10000) {
  const end = Date.now() + timeout
  for (;;) {
    const status = await agent(page, 'status', requestId)
    if (status.step?.index === index) return status
    if (Date.now() > end) throw Error('Timed out at ' + JSON.stringify(status))
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}
