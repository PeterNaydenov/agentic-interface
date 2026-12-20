// Ordinary visitors download no agent code or knowledge and see no agent UI.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { openPage, resetList, root, startApp } from './harness.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const agentOnly = /\/assets\/runtime-|agentic-interface\.json|\/api\/agent/

test('ordinary use loads no agent assets and shows no agent controls', async () => {
  await resetList(['Water the plants', 'Organize desk'])
  const { page, context, requests } = await openPage(app.browser)
  // Normal use: shortcut, form, checkbox, filters, idle.
  await page.keyboard.press('n')
  await page.getByRole('textbox', { name: 'Title' }).fill('Call the dentist')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('checkbox', { name: 'Call the dentist' }).waitFor()
  await page.getByRole('checkbox', { name: 'Organize desk' }).check()
  await page.getByRole('button', { name: 'Completed' }).click()
  await page.getByRole('button', { name: 'All' }).click()
  await page.keyboard.press('n')
  await page.keyboard.press('Escape')
  // Detection alone must not activate anything.
  assert.equal(await page.evaluate(() => typeof window.provideAgent), 'function')
  await page.waitForTimeout(800)
  assert.deepEqual(requests.filter((url) => agentOnly.test(url)), [])
  assert.equal(await page.locator('.agent-link, #invite, [data-agentic-guide]').count(), 0)
  assert.equal(await page.locator('#progress').textContent(), '1 of 3 completed')
  await context.close()
})

test('the initial build carries no agent knowledge, guides or presenter', () => {
  const dist = join(root, 'dist')
  const html = readFileSync(join(dist, 'index.html'), 'utf8')
  const initial = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((match) => match[1])
  assert.ok(initial.some((file) => file.endsWith('.js')) && initial.some((file) => file.endsWith('.css')))
  assert.ok(!/runtime-/.test(html), 'no preload of the agent runtime')
  for (const file of initial) {
    const text = readFileSync(join(dist, file), 'utf8')
    for (const marker of ['todos.setCompletedMany', 'Choose New todo', 'data-agentic-guide', 'places.list', 'api/agent'])
      assert.ok(!text.includes(marker), file + ' contains ' + marker)
  }
  const lazy = readdirSync(join(dist, 'assets')).filter((file) => file.startsWith('runtime-'))
  assert.equal(lazy.length, 1, 'the agent runtime is a separate lazy chunk')
})
