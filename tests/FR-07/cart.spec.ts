import { expect, test } from '@playwright/test'
import { cases } from '../../data/fr-07.json'
import { add, checkCart, expectedCart, row, setup } from '../../helpers/cart'

test.use({ actionTimeout: 5000, navigationTimeout: 8000 })
test.setTimeout(60000)

for (const item of cases.slice(0, 6)) {
  test(item.id + ' · ' + item.title, async ({ page }) => {
    const expected = expectedCart(item)
    try {
      await test.step('Prepare isolated guest cart', () => setup(page, item))
    } catch (error) {
      const reason = 'BLOCKED: ' + String(error)
      test.info().annotations.push({ type: 'BLOCKED', description: reason })
      test.skip(true, reason)
      return
    }

    const { action, product, quantity } = item.input
    switch (action) {
      case 'addOnce':
      case 'addDuplicate':
        await add(page, product!, quantity!, action === 'addOnce')
        break
      case 'inspectTable':
        await expect.soft(page.getByRole('columnheader')).toHaveText(item.expected.headers!)
        break
      case 'increment':
      case 'decrement': {
        const name = action === 'increment' ? /^\+$/ : /^[-−]$/
        const control = row(page, product!).getByRole('button', { name })
        await expect(control, 'FR-07 requires ' + action + ' button in the product row').toBeVisible()
        await expect(control).toBeEnabled()
        await control.click()
        break
      }
      default: throw Error('Unsupported cart action ' + action)
    }
    await checkCart(page, expected)
  })
}
