import { expect, test, type Page } from '@playwright/test'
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
  const lineTotals = Object.fromEntries(Object.entries(quantities).map(([k, count]) =>
    [k, product(k).unitPrice * count]))
  const totalVnd = Object.values(lineTotals).reduce((sum, amount) => sum + amount, 0)
  const result = { quantities, rowCount: Object.keys(quantities).length, lineTotals, totalVnd }
  expect(item.expected, 'JSON inconsistent with inputs').toMatchObject(result)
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

export async function add(page: Page, key: string, quantity: number, once = false) {
  const before = await snapshot(page)
  await detail(page, key, quantity)
  const button = page.getByRole('button', { name: 'Thêm vào giỏ hàng', exact: true })
  const feedback = page.getByText('Đã thêm', { exact: true })
    .or(page.getByRole('status')).or(cartLink(page).locator('span'))
  await button.click()
  if (once) {
    await expect.soft(feedback.first(), 'First click must give visual feedback').toBeVisible({ timeout: 1800 })
    await showCart(page)
    return
  }

  // Only isolate the known first-click defect after checking actual cart state.
  const acknowledged = await feedback.first().isVisible()
  await showCart(page)
  if (acknowledged || JSON.stringify(await snapshot(page)) !== JSON.stringify(before)) return
  test.info().annotations.push({ type: 'Workaround', description:
    key + ': no feedback and unchanged cart after first click. Reopening detail via SPA.' })
  await detail(page, key, quantity)
  await button.click()
  if (!await feedback.first().isVisible() && await button.isVisible()) await button.click()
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
  await expect(rows(page), 'Fresh guest cart').toHaveCount(0)
  let count = 0
  for (const [key, qty] of Object.entries(item.initial)) {
    await add(page, key, qty)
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
  for (const [key, qty] of Object.entries(expected.quantities)) {
    const line = row(page, key)
    await expect.soft(line, product(key).name + ' must have one row').toHaveCount(1)
    if (await line.count() !== 1) continue // Never silently pick the first duplicate.
    const cells = line.getByRole('cell')
    await expect.soft(cells.nth(2)).toHaveText(String(qty))
    expect.soft(vnd(await cells.nth(1).innerText())).toBe(product(key).unitPrice)
    expect.soft(vnd(await cells.nth(3).innerText())).toBe(expected.lineTotals[key])
  }
  if (expected.rowCount && await rows(page).count()) {
    const total = page.getByText(/^Tổng/).locator('span')
    expect.soft(vnd(await total.innerText())).toBe(expected.totalVnd)
  }
}
