import { expect, test } from '@playwright/test'

const RECORDED_ADDRESS = '7403 Dartmouth Ave, College Park, MD'

test('a contractor scopes a job on the model and the customer agrees to it', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Address of the job').fill(RECORDED_ADDRESS)
  await page.getByLabel('What is the job?').fill('Trim and porch repair')
  await page.getByRole('button', { name: 'Build the model' }).click()

  await expect(page).toHaveURL(/\/p\/p_/)
  const model = page.locator('canvas')
  await expect(model).toBeVisible()

  await page.getByRole('button', { name: 'Add a line' }).click()
  await page.getByLabel('What is the work?').fill('Replace the corner trim')
  await page.getByLabel('Price for this line').fill('450')
  await page.getByRole('button', { name: 'Add, then pin it' }).click()
  await expect(page.getByRole('status')).toContainText('Pick the spot on the model')
  await model.click()

  const pin = page.getByRole('button', { name: 'Line 1, In the price: Replace the corner trim' })
  await expect(pin).toBeVisible()

  await page.goto(`${new URL(page.url()).pathname}?as=customer`)
  await expect(pin).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add a line' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Agree to this work and price' }).click()
  await page.getByRole('button', { name: 'I agree to $450' }).click()

  await expect(page.getByText(/^Agreed on /)).toBeVisible()
})
