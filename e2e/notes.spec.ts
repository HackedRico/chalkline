import { expect, test } from '@playwright/test'

test('a note added in the browser is still there after a reload', async ({ page }) => {
  const text = `note ${Date.now()}`
  await page.goto('/notes')
  await page.getByLabel('New note').fill(text)
  await page.getByRole('button', { name: 'Add' }).click()
  await expect(page.getByText(text)).toBeVisible()

  await page.reload()

  await expect(page.getByText(text)).toBeVisible()
})
