import { expect, type Page } from '@playwright/test'

export function credentials(role: 'USER' | 'ADMIN') {
  const email = process.env[role + '_EMAIL']
  const password = process.env[role + '_PASSWORD']
  if (!email || !password) throw Error('Missing ' + role + ' credentials in .env')
  return { email, password }
}

export async function loginUser(page: Page, account = credentials('USER')) {
  const { email, password } = account
  await page.goto('/login')
  // Labels have no for/id and both inputs are text fields.
  const form = page.locator('form')
  await form.locator('div').filter({ has: page.getByText('Username', { exact: true }) }).locator('input').fill(email)
  await form.locator('div').filter({ has: page.getByText('Mật khẩu', { exact: true }) }).locator('input').fill(password)
  await form.getByRole('button', { name: 'Sign In' }).click()
  await expect(page.getByRole('button', { name: 'Thoát' })).toBeVisible()
}

export async function loginAdmin(page: Page, adminURL: string) {
  const { email, password } = credentials('ADMIN')
  await page.goto(adminURL)
  await page.getByPlaceholder('Email').fill(email)
  await page.getByPlaceholder('Password').fill(password)
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
}
