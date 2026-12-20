import test from 'node:test'
import assert from 'node:assert/strict'
import { launch } from './browser.js'

// Update cost must not grow with the list. These structural checks hold at
// any size, so they stay fast and stable where timing assertions would not.

test('completing one task touches only that row', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await page.waitForSelector('#list li')
  const touched = await page.evaluate(async () => {
    const rows = new Set()
    const observer = new MutationObserver((records) => {
      for (const { target } of records) {
        const element = target.nodeType === 1 ? target : target.parentElement
        rows.add(element.closest('li')?.dataset.id ?? 'outside a row')
      }
    })
    observer.observe(document.querySelector('#list'),
      { subtree: true, childList: true, attributes: true, characterData: true })
    const box = document.querySelector('#list li input:not(:checked)')
    box.click()
    // Wait for the save to finish and the checkbox to be enabled again.
    while (box.disabled || !box.checked) await new Promise((resolve) => setTimeout(resolve, 20))
    observer.disconnect()
    return [...rows]
  })
  assert.equal(touched.length, 1, 'changed: ' + touched.join(', '))
  assert.notEqual(touched[0], 'outside a row')
  assert.deepEqual(errors, [])
})

test('a filter switch keeps the rows both views share', async (t) => {
  const { page, url, errors } = await launch(t)
  await page.goto(url)
  await page.waitForSelector('#list li')
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await click('Completed')
  const shared = await page.evaluate(() => [...document.querySelectorAll('#list li')].map((row) => {
    row.benchKept = true
    return row.dataset.id
  }))
  assert(shared.length > 0)
  await click('All')
  const kept = await page.evaluate((ids) => ids.filter((id) =>
    document.querySelector('#list li[data-id="' + CSS.escape(id) + '"]')?.benchKept), shared)
  assert.deepEqual(kept, shared)
  const order = await page.evaluate(() => [...document.querySelectorAll('#list li')].map((row) => row.dataset.id))
  const saved = (await (await fetch(url + 'api/todos')).json()).map((item) => item.id)
  assert.deepEqual(order, saved)
  assert.deepEqual(errors, [])
})
