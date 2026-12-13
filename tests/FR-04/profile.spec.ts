import { expect, type Page } from '@playwright/test'
import { test } from '../../fixtures/profile'
import { loginUser } from '../../helpers/auth'
import { baseline, cases, path } from '../../data/fr-04.json'

function profile(page: Page) {
  const form = page.locator('form')
  const field = (label: string) => form.locator('div').filter({
    has: page.getByText(label, { exact: true }),
  }).locator('input, textarea')
  return {
    email: field('Email (Không đổi)'),
    name: field('Họ Tên'),
    phone: field('Số điện thoại'),
    shipping_address: field('Địa chỉ giao hàng'),
    submit: form.getByRole('button', { name: 'Cập nhật', exact: true }),
  }
}

async function openProfile(page: Page, account: { email: string; password: string }) {
  await loginUser(page, account)
  await page.locator('a[href="' + path + '"]').click()
  await expect(page.getByRole('heading', { name: 'Hồ sơ của bạn' })).toBeVisible()
  const fields = profile(page)
  await expect(fields.email).toHaveValue(account.email)
  await expect(fields.email).not.toBeEditable()
  return fields
}

async function submitAndReload(page: Page) {
  // Client validation can end in an alert without sending any PUT.
  const dialogHandled = page.waitForEvent('dialog', { timeout: 10000 }).then(async dialog => {
    const message = dialog.message()
    await dialog.accept()
    return message
  })
  const [message] = await Promise.all([dialogHandled, profile(page).submit.click()])
  test.info().annotations.push({ type: 'Profile dialog', description: message })
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'GET' &&
      new URL(r.url()).pathname === '/api/users/me'),
    page.reload(),
  ])
  expect(response.ok()).toBe(true)
  const { id, role, email, name, phone, shipping_address } = await response.json()
  return { id, role, email, name, phone, shipping_address }
}

for (const item of cases.filter(c => /^FR04-UI-0[1-7]$/.test(c.id))) {
  test(item.id + ' · ' + item.title, async ({ page, account }) => {
    const { input, expected } = item
    const after = expected.afterReload
    if (!after || !input.phone) throw Error('Incomplete phone case ' + item.id)
    expect(/^0[0-9]{9,10}$/.test(input.phone)).toBe(expected.outcome === 'save')
    const fields = await openProfile(page, account)
    for (const key of Object.keys(baseline) as (keyof typeof baseline)[]) {
      await expect(fields[key]).toHaveValue(baseline[key])
      if (input[key] !== undefined) await fields[key].fill(input[key])
    }
    await expect(fields.phone).toHaveValue(input.phone)
    const saved = await submitAndReload(page)
    const { id, role, email } = account
    expect.soft(saved).toMatchObject({ id, role, email, ...after })
    await expect(fields.email).toHaveValue(email)
    await expect(fields.email).not.toBeEditable()
    if (expected.outcome === 'reject') await expect.soft(fields.phone).not.toHaveValue(input.phone)
    for (const key of Object.keys(after) as (keyof typeof baseline)[]) {
      await expect.soft(fields[key]).toHaveValue(after[key])
    }
  })
}
