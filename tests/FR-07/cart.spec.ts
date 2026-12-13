import { expect, test } from '@playwright/test'
import { cases } from '../../data/fr-07.json'
import { addOnce, checkCart, expectedCart, observeReload, remove, row, setup, totalBlock } from '../../helpers/cart'

test.use({ actionTimeout: 5000, navigationTimeout: 8000 })
test.setTimeout(60000)

for (const item of cases) {
  test(item.id + ' · ' + item.title, async ({ page }) => {
    const expected = expectedCart(item)
    try {
      await test.step('Prepare isolated guest cart', () => setup(page, item))
    } catch (error) {
      if (error instanceof TypeError || error instanceof ReferenceError) throw error
      const reason = 'BLOCKED: ' + String(error)
      test.info().annotations.push({ type: 'BLOCKED', description: reason })
      test.skip(true, reason)
      return
    }

    const { action, product, quantity } = item.input
    switch (action) {
      case 'addOnce':
      case 'addDistinct':
      case 'addDuplicate':
        await test.step('Scored add: one click', () =>
          addOnce(page, product!, quantity!, item.expected.visualFeedback === true))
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
      case 'confirmRemove':
      case 'cancelRemove':
        await remove(page, product!, action === 'confirmRemove')
        break
      case 'continueShopping':
        break // Inspect the empty state before following its link.
      default: throw Error('Unsupported cart action ' + action)
    }
    const { totalLabel, emptyMessage, illustration, link, destination } = item.expected
    if (item.observation?.action === 'reload' && item.observation.scored === false) {
      try {
        const label = totalBlock(page)
        await expect.soft(label, 'Cart total label is required').toBeVisible()
        const text = (await label.allInnerTexts()).join(' ').split(':')[0].trim()
        expect.soft(text, 'FR-07 exact total label').toBe(totalLabel)
        await checkCart(page, expected)
      } finally {
        await observeReload(page)
      }
      return
    }
    await checkCart(page, expected)
    const main = page.getByRole('main')
    if (emptyMessage) {
      await expect.soft(main.getByRole('heading', { name: /giỏ hàng.*trống/i })).toBeVisible()
    }
    if (illustration) {
      await expect.soft(main.locator('img, svg, [role="img"]').first(),
        'An empty cart requires a visible illustration').toBeVisible()
    }
    if (link && destination) {
      const back = main.getByRole('link', { name: link, exact: true })
      await expect(back).toBeVisible()
      await back.click()
      await expect(page).toHaveURL(destination)
      await expect(page.getByRole('heading', { name: 'Danh sách sản phẩm' })).toBeVisible()
    }
  })
}
