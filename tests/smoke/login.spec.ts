import { test, expect } from '@playwright/test'
import { loginAdmin, loginUser } from '../../helpers/auth'

test('Web – user đăng nhập và xem danh sách sản phẩm', async ({ page }) => {
  await loginUser(page)
  await expect(page.getByText('Danh sách sản phẩm', { exact: true })).toBeVisible()
})

test('Admin – đăng nhập và truy cập Dashboard', async ({ page }, info) => {
  await loginAdmin(page, info.project.metadata.adminURL)
  await expect(page.getByText('Đăng xuất', { exact: true })).toBeVisible()
})
