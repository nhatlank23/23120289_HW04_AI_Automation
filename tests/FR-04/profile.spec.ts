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
  // Wait for AuthContext to hydrate before edits, so late data cannot overwrite input.
  const [initial] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'GET' &&
      new URL(r.url()).pathname === '/api/users/me'),
    loginUser(page, account),
  ])
  expect(initial.ok()).toBe(true)
  await initial.finished()
  await page.locator('a[href="' + path + '"]').click()
  await expect(page.getByRole('heading', { name: 'Hồ sơ của bạn' })).toBeVisible()
  const fields = profile(page)
  await expect(fields.email).toHaveValue(account.email)
  await expect(fields.email).not.toBeEditable()
  return fields
}

async function submitAndReload(page: Page) {
  // Client validation can end in an alert without sending any PUT.
  let updateStatus: number | undefined
  page.on('response', response => {
    if (response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === '/api/users/me') {
      updateStatus = response.status()
    }
  })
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
  return { saved: { id, role, email, name, phone, shipping_address }, message, updateStatus }
}

const keys = Object.keys(baseline) as (keyof typeof baseline)[]
for (const item of cases) {
  const title = item.id + ' · ' + item.title
  const { input, expected } = item

  if (item.session === 'guest' && expected.outcome === 'loginRequired') {
    test(title, async ({ page }) => {
      await page.goto(path)
      const prompt = page.getByText('Vui lòng đăng nhập', { exact: true })
      const login = page.getByRole('button', { name: 'Sign In', exact: true })
      await expect(prompt.or(login)).toBeVisible()
      await expect(profile(page).submit).toHaveCount(0)
      await expect(profile(page).phone).toHaveCount(0)
    })
    continue
  }

  if (expected.outcome === 'emailLocked') {
    test(title, async ({ page, account }) => {
      const fields = await openProfile(page, account)
      await expect(fields.email).toBeVisible()
      expect(await fields.email.isEditable()).toBe(expected.editable)
    })
    continue
  }

  if (item.action !== 'submit' || !expected.afterReload ||
      !['save', 'reject'].includes(expected.outcome)) {
    throw Error('Unsupported profile case ' + item.id)
  }
  const after = expected.afterReload
  test(title, async ({ page, account }) => {
    const submitted = { ...baseline, ...input }
    expect(/^0[0-9]{9,10}$/.test(submitted.phone)).toBe(expected.outcome === 'save')
    const fields = await openProfile(page, account)
    for (const key of keys) await expect(fields[key]).toHaveValue(baseline[key])
    for (const key of keys) {
      if (input[key] !== undefined) await fields[key].fill(input[key])
    }
    for (const key of keys) await expect(fields[key]).toHaveValue(submitted[key])

    const { saved, message, updateStatus } = await submitAndReload(page)
    const { id, role, email } = account
    expect.soft(saved).toMatchObject({ id, role, email, ...after })
    await expect(fields.email).toHaveValue(email)
    await expect(fields.email).not.toBeEditable()
    if (expected.outcome === 'reject') {
      // A network failure can leave the baseline unchanged without validating anything.
      const rejected = /số điện thoại.*không hợp lệ/i.test(message) ||
        updateStatus === 400 || updateStatus === 422
      expect.soft(rejected, 'Expected phone validation, received: ' + message).toBe(true)
      await expect.soft(fields.phone).not.toHaveValue(submitted.phone)
    }
    for (const key of keys) await expect.soft(fields[key]).toHaveValue(after[key])
  })
}
