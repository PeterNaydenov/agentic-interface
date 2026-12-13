import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'
import { chromium } from 'playwright'

export async function launch(t) {
  const temp = mkdtempSync(join(tmpdir(), 'daybook-'))
  process.env.TODO_DATA = join(temp, 'list.json')
  const server = await preview({
    configFile: 'examples/todo/vite.config.js',
    preview: { port: 0 }
  })
  t.after(() => server.close())
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const url = server.resolvedUrls.local[0]
  return { page, errors, url, browser }
}
