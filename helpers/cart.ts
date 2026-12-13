import { expect, test, type Dialog, type Page } from '@playwright/test'
import { catalog, cases } from '../data/fr-07.json'

export type CartCase = typeof cases[number]
type Quantities = Record<string, number>
export function product(key: string) {
  if (!Object.hasOwn(catalog, key)) throw Error('Unknown product key ' + key)
  return catalog[key as keyof typeof catalog]
}

export function expectedCart(item: CartCase) {
  const quantities: Quantities = {}
  for (const [id, count] of Object.entries(item.initial)) quantities[id] = count
  const { action, product: key, quantity } = item.input
  if (key && quantity !== undefined) quantities[key] = (quantities[key] ?? 0) + quantity
  if (key && action === 'increment') quantities[key]++
  if (key && action === 'decrement') quantities[key]--
  if (key && action === 'confirmRemove') delete quantities[key]
  const lineTotals = Object.fromEntries(Object.entries(quantities).map(([k, count]) =>
    [k, product(k).unitPrice * count]))
  const totalVnd = Object.values(lineTotals).reduce((sum, amount) => sum + amount, 0)
  const result = { quantities, rowCount: Object.keys(quantities).length, lineTotals, totalVnd }
  const { quantities: counts, rowCount, lineTotals: lines, totalVnd: total } = item.expected
  expect({ quantities: counts, rowCount, lineTotals: lines, totalVnd: total },
    'JSON inconsistent with inputs').toEqual(result)
  return result
}

export const rows = (page: Page) => page.locator('main tbody tr')
export const row = (page: Page, key: string) => rows(page).filter({
  has: page.getByRole('cell', { name: product(key).name, exact: true }),
})
const cartLink = (page: Page) => page.locator('a[href="/cart"]')

async function showCart(page: Page) {
  await cartLink(page).click()
  await expect(page).toHaveURL(/\/cart$/)
  await expect(page.locator('main h2').filter({ hasText: /giỏ hàng/i }).or(page.locator('main a[href="/"]')).first()).toBeVisible()
}

async function detail(page: Page, key: string, quantity: number) {
  const name = product(key).name
  await page.getByRole('link', { name: 'EShop', exact: true }).click()
  const heading = page.getByRole('heading', { name, exact: true })
  await heading.locator('..').getByRole('link', { name: 'Xem chi tiết' }).click()
  await expect(page.getByRole('heading', { name, level: 1, exact: true })).toBeVisible()
  const input = page.getByRole('spinbutton')
  await input.fill(String(quantity))
  await expect(input).toHaveValue(String(quantity))
}

async function snapshot(page: Page) {
  return rows(page).evaluateAll(list => list.map(tr =>
    Array.from(tr.querySelectorAll('td'), cell => cell.textContent?.trim())))
}

const addButton = (page: Page) => page.getByRole('button', { name: 'Thêm vào giỏ hàng', exact: true })
const feedback = (page: Page) => page.getByText('Đã thêm', { exact: true })
  .or(page.getByRole('status')).or(cartLink(page).locator('span')).first()

// Scored actions always use exactly one click, even when the first click is lost.
export async function addOnce(page: Page, key: string, quantity: number, checkFeedback: boolean) {
  await detail(page, key, quantity)
  await addButton(page).click()
  if (checkFeedback) {
    await expect.soft(feedback(page), 'First click must give visual feedback').toBeVisible({ timeout: 1800 })
    await test.info().attach('Detail after one click', {
      body: await page.getByRole('main').screenshot(), contentType: 'image/png',
    })
  }
  await showCart(page)
  test.info().annotations.push({ type: 'After one click', description: JSON.stringify(await snapshot(page)) })
}

async function seedItem(page: Page, key: string, quantity: number) {
  const before = await snapshot(page)
  await detail(page, key, quantity)
  const button = addButton(page)
  await button.click()
  // Only isolate the known first-click defect after checking actual cart state.
  const acknowledged = await feedback(page).isVisible()
  await showCart(page)
  if (acknowledged || JSON.stringify(await snapshot(page)) !== JSON.stringify(before)) return
  test.info().annotations.push({ type: 'Setup workaround', description:
    key + ': no feedback and unchanged cart after first click. Reopening detail via SPA.' })
  await detail(page, key, quantity)
  await button.click()
  if (!await feedback(page).isVisible() && await button.isVisible()) await button.click()
  await showCart(page)
}

export async function setup(page: Page, item: CartCase) {
  const keys = new Set(Object.keys(item.initial))
  if (item.input.product) keys.add(item.input.product)
  if (keys.size) {
    const response = await page.request.get('http://localhost:3000/api/products', { timeout: 5000 })
    expect(response.ok(), 'Catalog unavailable').toBe(true)
    const products: { name: string; price: number }[] = await response.json()
    for (const key of keys) {
      const { name, unitPrice } = product(key)
      const matches = products.filter(p => p.name === name)
      expect(matches, 'Catalog must contain exactly one ' + name).toHaveLength(1)
      expect(matches[0].price, 'Seed price for ' + name).toBe(unitPrice)
    }
  }
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await showCart(page)
  // The initial empty state is itself under test in the continue-shopping case.
  if (item.input.action === 'continueShopping') return
  await expect(rows(page), 'Fresh guest cart').toHaveCount(0)
  let count = 0
  for (const [key, qty] of Object.entries(item.initial)) {
    await seedItem(page, key, qty)
    await expect(rows(page), 'Setup row count after ' + key).toHaveCount(++count)
  }
  for (const [key, qty] of Object.entries(item.initial)) {
    await expect(row(page, key), 'Setup row ' + key).toHaveCount(1)
    await expect(row(page, key).getByRole('cell').nth(2)).toHaveText(String(qty))
  }
}

function vnd(text: string) {
  const amount = text.replace(/\s/g, '').replace(/(₫|VND)$/, '')
  if (!/^(?:\d+|\d{1,3}(?:[.,]\d{3})+)$/.test(amount)) throw Error('Invalid VND: ' + text)
  return Number(amount.replace(/[.,]/g, ''))
}

export async function checkCart(page: Page, expected: ReturnType<typeof expectedCart>) {
  await expect.soft(rows(page), 'One row per distinct product').toHaveCount(expected.rowCount)
  if (await rows(page).count() === 0) return
  await Promise.all(Object.entries(expected.quantities).map(async ([key, qty]) => {
    const line = row(page, key)
    await expect.soft(line, product(key).name + ' must have one row').toHaveCount(1)
    if (await line.count() !== 1) return // Never silently pick the first duplicate.
    const cells = line.getByRole('cell')
    await expect.soft(cells.nth(2)).toHaveText(String(qty))
    expect.soft(vnd(await cells.nth(1).innerText())).toBe(product(key).unitPrice)
    expect.soft(vnd(await cells.nth(3).innerText())).toBe(expected.lineTotals[key])
  }))
  if (expected.rowCount && await rows(page).count()) {
    const total = totalBlock(page).locator('span')
    await expect(total, 'Cart amount must be visible').toBeVisible()
    expect.soft(vnd(await total.innerText())).toBe(expected.totalVnd)
  }
}

export const totalBlock = (page: Page) => page.locator('main').getByText(/^Tổng/)

export async function remove(page: Page, key: string, confirm: boolean) {
  await test.info().attach('Before removal', {
    body: await page.getByRole('main').screenshot(), contentType: 'image/png',
  })
  const target = row(page, key)
  const button = target.getByRole('button', { name: /^Xóa( sản phẩm)?$/i })
  await expect(button, 'FR-07 requires a remove control').toBeVisible()
  const modal = page.getByRole('dialog').or(page.getByRole('alertdialog'))
  let native: string | undefined
  let handled: Promise<void> | undefined
  const onDialog = (dialog: Dialog) => {
    native = dialog.type()
    handled = confirm && native === 'confirm' ? dialog.accept() : dialog.dismiss()
  }
  page.on('dialog', onDialog)
  try {
    await button.click()
    await expect.poll(async () => Boolean(native) || await modal.isVisible() ||
      await target.count() === 0, { message: 'Expected a confirmation dialog before deletion' }).toBe(true)
    if (native) {
      await handled
      expect(native, 'A notice alone does not allow cancellation').toBe('confirm')
    } else if (await modal.isVisible()) {
      await expect(target, 'Item must remain until confirmation').toHaveCount(1)
      const choice = confirm ? /^(Xác nhận|Xóa|Đồng ý|OK)$/i : /^(Hủy|Huỷ|Cancel)$/i
      await modal.getByRole('button', { name: choice }).click()
      await expect(modal).toBeHidden()
    } else {
      expect.soft(false, 'FR-07: product disappeared without a confirmation dialog').toBe(true)
      test.info().annotations.push({ type: 'Missing control',
        description: 'No confirm/cancel choice. Checking actual cart after immediate removal.' })
    }
  } finally {
    page.off('dialog', onDialog)
  }
}

export async function observeReload(page: Page) {
  const read = async () => ({
    rows: await snapshot(page),
    total: await totalBlock(page).allTextContents(),
  })
  // This observation never replaces the scored pre-reload assertions.
  try {
    const before = await read()
    await test.info().attach('Cart before exploratory reload', {
      body: await page.getByRole('main').screenshot(), contentType: 'image/png',
    })
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 6000 })
    await page.locator('main h2').filter({ hasText: /giỏ hàng/i }).waitFor({ timeout: 3000 })
    test.info().annotations.push({ type: 'Exploratory reload',
      description: JSON.stringify({ before, after: await read() }) })
  } catch (error) {
    test.info().annotations.push({ type: 'Exploratory reload unavailable', description: String(error) })
  }
}
