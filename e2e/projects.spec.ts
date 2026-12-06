import { expect, test, type Page } from '@playwright/test'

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

const WRITTEN_BY_THE_PHONE = 'GPS 38.9809 N 76.9380 W, taken on a phone'

function withPhoneData(jpeg: Buffer): Buffer {
  const emptyTiff = Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0])
  const exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), emptyTiff, Buffer.from(WRITTEN_BY_THE_PHONE)])
  const segmentLength = exif.length + 2
  const segmentStart = Buffer.from([0xff, 0xe1, segmentLength >> 8, segmentLength & 0xff])
  return Buffer.concat([jpeg.subarray(0, 2), segmentStart, exif, jpeg.subarray(2)])
}

async function phonePhoto(page: Page, size: { width: number; height: number }) {
  const jpeg = await page.evaluate(({ width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('This browser has no 2D canvas.')
    context.fillStyle = '#7a4a2a'
    context.fillRect(0, 0, width, height)
    return canvas.toDataURL('image/jpeg').replace('data:image/jpeg;base64,', '')
  }, size)
  return {
    name: 'corner-board.jpg',
    mimeType: 'image/jpeg',
    buffer: withPhoneData(Buffer.from(jpeg, 'base64')),
  }
}

test('a photo the contractor adds reaches the customer smaller and without what the phone wrote into it', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Address of the job').fill(RECORDED_ADDRESS)
  await page.getByLabel('What is the job?').fill('Trim and porch repair')
  await page.getByRole('button', { name: 'Build the model' }).click()
  await expect(page.locator('canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Add a line' }).click()
  await page.getByLabel('What is the work?').fill('Replace the corner board')
  await page.getByLabel('Where on the building?').selectOption('Front left corner')
  await page.getByRole('button', { name: 'Add the line' }).click()

  const photo = await phonePhoto(page, { width: 3200, height: 2400 })
  expect(photo.buffer.includes(WRITTEN_BY_THE_PHONE)).toBe(true)
  await page.getByLabel('Photo for line 1').setInputFiles(photo)

  const thumbnail = page.getByRole('button', { name: 'Photo for Replace the corner board' })
  await expect(thumbnail).toBeVisible()

  await page.goto(new URL(page.url()).pathname)
  const line = page.getByRole('button', { name: /^Replace the corner board/ })
  await expect(line).toContainText('1 photo')
  await line.click()
  await thumbnail.click()

  const large = page.getByRole('dialog', { name: 'Photo for line 1' }).getByRole('img')
  await expect(large).toBeVisible()
  await expect(large).toHaveJSProperty('naturalWidth', 1600)
  await expect(large).toHaveJSProperty('naturalHeight', 1200)
  await expect(page.getByRole('button', { name: 'Remove this photo' })).toHaveCount(0)

  const kept = await page.request.get((await large.getAttribute('src')) ?? '')
  const keptBytes = await kept.body()
  expect(kept.headers()['content-type']).toBe('image/jpeg')
  expect(keptBytes.includes(WRITTEN_BY_THE_PHONE)).toBe(false)
  expect(keptBytes.includes('Exif')).toBe(false)
})

test('a contractor puts a kitchen in a corner of the house, and the customer finds it on its floor', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Address of the job').fill(RECORDED_ADDRESS)
  await page.getByLabel('What is the job?').fill('Kitchen refit')
  await page.getByRole('button', { name: 'Build the model' }).click()
  await expect(page.locator('canvas')).toBeVisible()

  const bar = page.getByRole('navigation', { name: 'Where you are in the building' })
  const lookingAt = bar.getByRole('button', { name: /^Looking at/ })

  await bar.getByRole('button', { name: 'Add a room' }).click()
  const dialog = page.getByRole('dialog')
  const whereItIs = dialog.getByRole('status')
  await expect(dialog.getByRole('radio', { name: 'Kitchen' })).toBeChecked()
  await expect(whereItIs).toContainText('First floor, back left corner of the house. 2 outside walls')

  await dialog.getByRole('application').focus()
  await page.keyboard.press('Shift+ArrowRight')
  await expect(whereItIs).toContainText('First floor, back left of the house. One outside wall')
  await page.keyboard.press('Shift+ArrowLeft')
  await expect(whereItIs).toContainText('First floor, back left corner of the house. 2 outside walls')

  await dialog.getByRole('button', { name: 'Add the kitchen' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(lookingAt).toContainText('Kitchen')
  await expect(lookingAt).toContainText('First floor, back left corner of the house')
  await expect(bar.getByRole('img', { name: /^Plan of the first floor, with the street at the bottom\. Kitchen/ })).toBeVisible()

  await page.goto(new URL(page.url()).pathname)
  await expect(lookingAt).toContainText('Outside')
  await expect(lookingAt).toContainText('1 room inside')
  await expect(bar.getByRole('button', { name: 'Add a room' })).toHaveCount(0)

  await lookingAt.click()
  await expect(bar.getByRole('group', { name: 'Places in the building' })).toContainText('First floor')
  await bar.getByRole('button', { name: 'Kitchen', exact: true }).click()
  await expect(lookingAt).toContainText('First floor, back left corner of the house')
})
