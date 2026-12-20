import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, preview } from 'vite'
import { chromium } from 'playwright'

export async function launch(t, { dev = false, webmcp = false } = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'daybook-'))
  process.env.TODO_DATA = join(temp, 'list.json')
  const configFile = 'vite.config.js'
  const server = dev
    ? await createServer({ configFile, cacheDir: join(temp, 'cache'), server: { port: 0 } })
    : await preview({ configFile, preview: { port: 0 } })
  if (dev) await server.listen()
  t.after(() => server.close())
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const browser = await chromium.launch(webmcp ? {
    args: ['--enable-experimental-web-platform-features', '--enable-features=WebMCPTesting']
  } : {})
  t.after(() => browser.close())
  const context = await browser.newContext()
  context.setDefaultTimeout(4000)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const url = server.resolvedUrls.local[0]
  return { page, errors, url, browser }
}

// Pair a tab the way an operating agent does: request access, then approve it
// in the intended page. Ordinary pages show no connect control.
export async function pair(page, url = page.url()) {
  const { call } = await import('../../../skills/use-agentic-interface/scripts/call.mjs')
  await page.waitForFunction(() => !!window.provideAgent)
  const reply = await call(url, null, 'connect')
  if (reply.status !== 'waiting_for_user') throw Error('Pairing failed: ' + JSON.stringify(reply))
  await page.getByRole('button', { name: 'Allow connection' }).click()
  await page.getByText('Agent connected', { exact: true }).waitFor()
}

// The page is loaded and shows no agent connection controls.
export function idle(page) {
  return page.waitForFunction(() => !!window.provideAgent && document.querySelector('#channel').hidden)
}
