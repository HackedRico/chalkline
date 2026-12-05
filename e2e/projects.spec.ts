import { expect, test } from '@playwright/test'

const RECORDED_ADDRESS = '7403 Dartmouth Ave, College Park, MD'

test('a contractor scopes a job on the model and the customer agrees to it', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Address of the job').fill(RECORDED_ADDRESS)
  await page.getByLabel('What is the job?').fill('Trim and porch repair')
  await page.getByRole('button', { name: 'Build the model' }).click()

  await expect(page).toHaveURL(/\/p\/p_\w+\?key=k_/)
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

  await page.goto(new URL(page.url()).pathname)
  await expect(pin).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add a line' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Agree to this work and price' }).click()
  await page.getByRole('button', { name: 'I agree to $450' }).click()

  await expect(page.getByText(/^Agreed on /)).toBeVisible()
})

test('a contractor pins a line by naming the place, and the customer sees the pin', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Address of the job').fill(RECORDED_ADDRESS)
  await page.getByLabel('What is the job?').fill('Trim and porch repair')
  await page.getByRole('button', { name: 'Build the model' }).click()
  await expect(page.locator('canvas')).toBeVisible()

  await page.getByRole('button', { name: 'Add a line' }).click()
  await page.getByLabel('What is the work?').fill('Replace the corner board')
  await page.getByLabel('Where on the building?').selectOption('Front left corner')
  await page.getByRole('button', { name: 'Add the line' }).click()

  const pin = page.getByRole('button', { name: 'Line 1, In the price: Replace the corner board' })
  await expect(pin).toBeVisible()
  await expect(page.getByText('Pick the spot on the model')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Replace the corner board/ })).toContainText('Front left corner')

  await page.goto(new URL(page.url()).pathname)
  await expect(pin).toBeVisible()
})
