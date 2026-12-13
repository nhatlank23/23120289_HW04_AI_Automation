import { expect, type Page, type Response } from '@playwright/test'
import { test } from '../../fixtures/importCsv'
import { api, delta, prepare, type Batch, type ImportCase } from '../../helpers/importCsv'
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
  const rows = preview.locator('tbody tr')
  if (item.inputRows === 0) {
    // Observe the previous preview being cleared rather than matching the initial disabled state.
    // The control file is never submitted, even if the empty selection leaves a stale preview.
    const control = cases.find(c => c.expected.outcome === 'import' && c.inputRows === 1)!
    const previous = prepare(control, 'preview')
    await file.setInputFiles(previous.file)
    await expect(rows).toHaveCount(control.inputRows)
    await expect(button).toBeEnabled()
    await file.setInputFiles(batch.file)
    await expect.soft(rows, 'Empty file must clear the previous preview').toHaveCount(0)
    await expect.soft(button, 'No records to import').toBeDisabled()
    await expect.soft(result.filter({ hasText: /thành công|được thêm/i })).toHaveCount(0)
    return
  }
  await file.setInputFiles(batch.file)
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
  const submitted = await button.isEnabled()
  if (submitted) {
    await button.click()
    await expect.soft(result, 'Import report').toBeVisible({ timeout: 10000 })
  }
  await test.info().attach('Import result', { body: await panel.screenshot(), contentType: 'image/png' })
  const messages = await panel.locator('li').allTextContents()
  const summary = (await result.allTextContents()).join(' ')
  const { expected } = item
  test.info().annotations.push({ type: 'Import UI', description: [summary, ...messages].join(' | ') })
  expect.soft(responses.length, 'At most one batch per click').toBeLessThanOrEqual(1)
  if (expected.outcome === 'import') expect.soft(responses.length, 'Valid file must reach API').toBe(1)
  const response = responses[0]
  if (response) {
    const sent = response.request().postDataJSON().products
    const body = await response.json().catch(() => null)
    expect.soft(body, 'Expected JSON import response').not.toBeNull()
    await test.info().attach('Import exchange', {
      body: JSON.stringify({ sent, status: response.status(), inserted: body?.inserted, errors: body?.errors }),
      contentType: 'application/json',
    })
    expect.soft(sent, 'CSV to JSON projection').toEqual(batch.rows.map(r => ({
      name: r.name, price: r.price, description: r.description, imageUrl: r.imageUrl, category_id: r.category_id,
    })))
    expect.soft(response.status(), 'Server error is not validation').toBeLessThan(500)
    expect.soft([401, 403], 'Admin session must remain authorized').not.toContain(response.status())
    if (expected.outcome === 'import') expect.soft(response.ok()).toBe(true)
    if (body?.inserted !== undefined) expect.soft(body?.inserted, 'Backend insert count').toBe(expected.inserted)
    if (body?.errors && expected.invalidRows !== null) expect.soft(body?.errors).toHaveLength(expected.invalidRows)
  }
  if (expected.errorScope === 'file') {
    // The API receives JSON only. Extension and header validation belong to the web client.
    expect.soft(responses.length, 'Invalid file reached the import API').toBe(0)
    expect.soft(summary).not.toMatch(/[1-9]\d*\s*\/\s*\d+.*được thêm/i)
    if (submitted || summary) {
      expect.soft(summary, 'File rejection reason').toMatch(
        expected.reason === 'header' ? /header|tiêu đề|tên cột/i : /csv|đuôi|định dạng/i)
    }
    return
  }

  expect.soft(summary, 'UI success count').toContain(expected.inserted + '/' + item.inputRows)
  expect.soft(messages, 'UI error count').toHaveLength(expected.invalidRows!)
  for (const line of expected.errorLines) {
    const reason = messages.find(m => m.includes('Hàng ' + line + ':')) ?? ''
    expect.soft(reason, 'Validation reason at CSV line ' + line)
      .toMatch(expected.reason === 'name' ? /tên|name/i : /giá|price/i)
  }
}

for (const item of cases) {
  test.describe(item.id, () => {
    test.use({ item })
    test(item.title, async ({ page, session }) => {
      const { batch, before, read } = session
      await test.step('Preview and submit via Admin UI', () => upload(page, item, batch))
      const after = await read()
      const { original, added } = delta(before, after)
      // The image's alt text also names its cell. Match only the visible product name.
      const nameCell = (name: string) => page.locator('tbody td').and(page.getByText(name, { exact: true }))
      const imported = added.filter(p => p.name?.includes(batch.run))
      await test.info().attach('Catalog delta before cleanup', {
        body: JSON.stringify({ run: batch.run, beforeIds: before.map(p => p.id),
          newIds: added.map(p => p.id), originalCount: original.length,
          imported: imported.map(({ id, name, price, description, imageUrl, category_id }) =>
            ({ id, name, price, description, imageUrl, category_id })) }),
        contentType: 'application/json',
      })
      for (const p of imported) {
        const tr = nameCell(p.name).locator('..')
        await expect.soft(tr, 'Imported row in Admin list').toHaveCount(1)
        if (await tr.count() === 1) {
          await test.info().attach('Persisted row ' + p.id, { body: await tr.screenshot(), contentType: 'image/png' })
        }
      }
      if (item.expected.outcome === 'reject') {
        const requirement = item.expected.rollback
          ? 'Atomicity: no valid sibling may persist when another row fails'
          : 'Rejected input must leave the catalog unchanged'
        expect.soft(after, requirement).toEqual(before)
      }
      expect.soft(original, 'Existing products unchanged').toEqual(before)
      expect.soft(added, 'Persisted product count').toHaveLength(item.expected.inserted)
      for (const product of batch.products) {
        const matches = added.filter(p => p.name === product.name)
        expect.soft(matches, 'Unique imported name').toHaveLength(1)
        expect.soft(matches[0], 'Persisted CSV fields').toMatchObject(product)
        await expect.soft(nameCell(product.name),
          'Admin product list').toHaveCount(1)
      }
    })
  })
}
