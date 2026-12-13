import { expect, type Page, type Response } from '@playwright/test'
import { test } from '../../fixtures/importCsv'
import { api, delta, type Batch, type ImportCase } from '../../helpers/importCsv'
import { cases } from '../../data/fr-16.json'

test.setTimeout(60000)

async function upload(page: Page, item: ImportCase, batch: Batch) {
  await page.getByText('Sản phẩm', { exact: true }).click()
  const panel = page.getByRole('heading', { name: /Import sản phẩm từ CSV/ }).locator('../..')
  const file = panel.locator('input[type=file]')
  const button = panel.getByRole('button', { name: /^Import/ })
  const preview = panel.getByRole('table')
  const result = panel.locator('p').filter({ hasText: /✅|❌/ })
  await expect(button).toBeDisabled()
  await file.setInputFiles(batch.file)
  const rows = preview.locator('tbody tr')
  await expect(preview.or(result)).toBeVisible()
  if (await preview.isVisible()) {
    await expect.soft(preview.getByRole('columnheader'), 'CSV headers').toHaveText(batch.headers)
    await expect.soft(rows, 'Preview row count').toHaveCount(item.inputRows)
    for (const [i, row] of batch.rows.entries()) {
      await expect.soft(rows.nth(i).getByRole('cell'), 'Frontend CSV parsing, line ' + (i + 2))
        .toHaveText(row.values)
    }
    await test.info().attach('CSV preview', { body: await panel.screenshot(), contentType: 'image/png' })
  }

  const responses: Response[] = []
  page.on('response', r => {
    if (r.url() === api + '/admin/import-products' && r.request().method() === 'POST') responses.push(r)
  })
  if (item.expected.outcome === 'import') await expect.soft(button).toBeEnabled()
  if (await button.isEnabled()) {
    await button.click()
    await expect.soft(result, 'Import report').toBeVisible({ timeout: 10000 })
  }
  const messages = await panel.locator('li').allTextContents()
  const summary = (await result.allTextContents()).join(' ')
  const { expected } = item
  test.info().annotations.push({ type: 'Import UI', description: [summary, ...messages].join(' | ') })
  expect.soft(responses.length, 'At most one batch per click').toBeLessThanOrEqual(1)
  if (expected.outcome === 'import') expect.soft(responses).toHaveLength(1)
  const response = responses[0]
  if (response) {
    const sent = response.request().postDataJSON().products
    const body = await response.json()
    await test.info().attach('Import exchange', {
      body: JSON.stringify({ sent, status: response.status(), inserted: body.inserted, errors: body.errors }),
      contentType: 'application/json',
    })
    expect.soft(sent, 'CSV to JSON projection').toEqual(batch.rows.map(r => ({
      name: r.name, price: r.price, description: r.description, imageUrl: r.imageUrl, category_id: r.category_id,
    })))
    expect.soft(response.status(), 'Server error is not validation').toBeLessThan(500)
    if (expected.outcome === 'import') expect.soft(response.ok()).toBe(true)
    if (body.inserted !== undefined) expect.soft(body.inserted, 'Backend insert count').toBe(expected.inserted)
    if (body.errors && expected.invalidRows !== null) expect.soft(body.errors).toHaveLength(expected.invalidRows)
  }
  expect.soft(summary, 'UI success count').toContain(expected.inserted + '/' + item.inputRows)
  expect.soft(messages, 'UI errors').toHaveLength(expected.invalidRows!)
  for (const line of expected.errorLines) {
    const reason = messages.find(m => m.includes('Hàng ' + line + ':')) ?? ''
    expect.soft(reason, 'Price validation at line ' + line).toMatch(/giá|price/i)
  }
}

for (const item of cases.slice(0, 6)) {
  test.describe(item.id, () => {
    test.use({ item })
    test(item.title, async ({ page, session }) => {
      const { batch, before, read } = session
      await test.step('Preview and submit via Admin UI', () => upload(page, item, batch))
      const after = await read()
      const { original, added } = delta(before, after)
      expect.soft(original, 'Existing products unchanged').toEqual(before)
      expect.soft(added, 'Persisted product count').toHaveLength(item.expected.inserted)
      for (const product of batch.products) {
        const matches = added.filter(p => p.name === product.name)
        expect.soft(matches, 'Unique imported name').toHaveLength(1)
        expect.soft(matches[0], 'Persisted CSV fields').toMatchObject(product)
        await expect.soft(page.getByRole('cell', { name: product.name, exact: true }),
          'Admin product list').toHaveCount(1)
      }
    })
  })
}
