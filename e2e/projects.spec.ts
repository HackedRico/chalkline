import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'

const RECORDED_ADDRESS = '7403 Dartmouth Ave, College Park, MD'
const ADDRESS_THE_GEOCODERS_MISS = '9915 Dartmouth Ave, College Park, MD'
const STAND_IN_AERIAL = '../web/public/sample-job.jpg'

type PageBox = { x: number; y: number; width: number; height: number }

async function recordedProject(request: APIRequestContext): Promise<{ id: string; editKey: string }> {
  const created = await request.post('/api/projects', {
    data: { address: RECORDED_ADDRESS, title: 'Trim and porch repair', contractor_name: 'Harlan & Sons', customer_name: 'Sam Rivera' },
  })
  const project = await created.json()
  return { id: project.id, editKey: project.edit_key }
}

async function boxOf(locator: Locator): Promise<PageBox> {
  const box = await locator.boundingBox()
  if (box === null) {
    throw new Error('The element has no box. Wait for it to be visible first.')
  }
  return box
}

function overlap(a: PageBox, b: PageBox): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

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

test('a contractor places an address the geocoders miss by clicking the building on the aerial photo', async ({ page }) => {
  await page.route('https://basemap.nationalmap.gov/**', (route) => route.fulfill({ path: STAND_IN_AERIAL, contentType: 'image/jpeg' }))
  await page.goto('/')
  await page.getByLabel('Address of the job').fill(ADDRESS_THE_GEOCODERS_MISS)
  await page.getByLabel('What is the job?').fill('New porch')
  await page.getByRole('button', { name: 'Build the model' }).click()

  const picker = page.getByRole('dialog', { name: 'Show Chalkline the building' })
  await expect(picker).toContainText('know Dartmouth Avenue')
  const photo = picker.getByRole('application')
  await expect(photo.locator('img')).toBeVisible()
  await photo.click()
  await expect(picker.getByRole('status')).toHaveText(/^Building picked/)
  await picker.getByRole('button', { name: 'Build the model here' }).click()

  await expect(page).toHaveURL(/\/p\/p_\w+\?key=k_/)
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.getByRole('banner').getByText(ADDRESS_THE_GEOCODERS_MISS)).toBeVisible()
  await page.getByRole('button', { name: 'About this model' }).click()
  await page.getByText('The public records behind it').click()
  await expect(page.getByText("Contractor's pick on the aerial photo")).toBeVisible()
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
  const tile = thumbnail.getByRole('img')
  await expect(tile).toHaveJSProperty('naturalWidth', 320)
  await expect(tile).toHaveJSProperty('naturalHeight', 240)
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

test('a contractor drags the toilet to the wall it is really on, and it stays there for both links', async ({ page, request }) => {
  const { id, editKey } = await recordedProject(request)
  await request.post(`/api/projects/${id}/rooms`, {
    headers: { 'X-Edit-Key': editKey },
    data: { name: 'Hall bath', kind: 'bathroom', width_m: 2.4, depth_m: 3, height_m: 2.4 },
  })
  const bar = page.getByRole('navigation', { name: 'Where you are in the building' })
  const openTheBathroom = async () => {
    await bar.getByRole('button', { name: /^Looking at/ }).click()
    await bar.getByRole('button', { name: 'Hall bath', exact: true }).click()
  }

  await page.goto(`/p/${id}?key=${editKey}`)
  await expect(page.locator('canvas')).toBeVisible()
  await openTheBathroom()
  await bar.getByRole('button', { name: 'Arrange the room' }).click()
  const plan = page.getByRole('group', { name: 'Plan of Hall bath from above' })
  const toilet = await boxOf(page.getByRole('button', { name: /^Toilet on the/ }))
  const sheet = await boxOf(plan)
  await page.mouse.move(toilet.x + toilet.width / 2, toilet.y + toilet.height / 2)
  await page.mouse.down()
  await page.mouse.move(sheet.x + sheet.width / 2, sheet.y + sheet.height * 0.85, { steps: 12 })
  await page.mouse.up()

  await expect(page.getByText('Moved the toilet.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Toilet on the front wall' })).toBeVisible()

  await page.reload()
  await openTheBathroom()
  await bar.getByRole('button', { name: 'Arrange the room' }).click()
  await expect(page.getByRole('button', { name: 'Toilet on the front wall' })).toBeVisible()

  await page.goto(`/p/${id}`)
  await openTheBathroom()
  await expect(bar).toContainText('The doors, windows and fixtures are where the contractor placed them.')
  await expect(bar.getByRole('button', { name: 'Arrange the room' })).toHaveCount(0)
})

test('a person who never drags looks around with the buttons and the keyboard', async ({ page, request }) => {
  const { id } = await recordedProject(request)
  await page.goto(`/p/${id}`)
  await expect(page.locator('canvas')).toBeVisible()

  const lookAround = page.getByRole('group', { name: 'Look around' })
  const hint = page.getByText('Drag to turn the model. Scroll to zoom.')
  const startView = lookAround.getByRole('button', { name: 'Start view' })
  const fromAbove = lookAround.getByRole('button', { name: 'From above' })

  await expect(hint).toBeVisible()
  await expect(lookAround).toContainText('Looking at the front, from the street')
  await expect(startView).toHaveAttribute('aria-current', 'true')

  await lookAround.getByRole('button', { name: 'Turn left' }).click()
  await expect(lookAround).toContainText('Looking at the front right corner')
  await expect(hint).toBeHidden()
  await expect(startView).not.toHaveAttribute('aria-current')

  await lookAround.getByRole('button', { name: 'Turn left' }).click()
  await expect(lookAround).toContainText('Looking at the right side')

  await fromAbove.click()
  await expect(lookAround).toContainText('Looking down from above')
  await expect(fromAbove).toHaveAttribute('aria-current', 'true')

  await startView.click()
  await expect(lookAround).toContainText('Looking at the front, from the street')
  await expect(startView).toHaveAttribute('aria-current', 'true')

  await lookAround.getByRole('button', { name: 'Zoom in' }).click()
  await expect(startView).not.toHaveAttribute('aria-current')

  await page.getByRole('application', { name: '3D model of the building from outside' }).focus()
  await page.keyboard.press('Home')
  await expect(startView).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(lookAround).toContainText('Looking at the front left corner')
  await page.keyboard.press('-')
  await page.keyboard.press('Home')
  await expect(startView).toHaveAttribute('aria-current', 'true')

  await page.reload()
  await expect(page.locator('canvas')).toBeVisible()
  await expect(lookAround).toContainText('Looking at the front, from the street')
  await expect(hint).toBeHidden()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the label of a selected pin stays inside the model and clear of everything laid over it', async ({ page, request }) => {
    const { id, editKey } = await recordedProject(request)
    await request.post(`/api/projects/${id}/lines`, {
      headers: { 'X-Edit-Key': editKey },
      data: {
        title: 'Rebuild the porch steps and the handrail on the right side',
        reason: '',
        status: 'included',
        price_cents: 128000,
        space: 'exterior',
        anchor: null,
        place: 'front_right_corner',
      },
    })
    await page.goto(`/p/${id}`)
    await expect(page.locator('canvas')).toBeVisible()
    await expect(page.getByText('Drag with one finger to turn. Pinch to zoom.')).toBeVisible()

    const lookAround = page.getByRole('group', { name: 'Look around' })
    await expect(lookAround.getByRole('button')).toHaveText(['Turn left', 'Turn right', 'From above', 'Start view'])

    await page.getByRole('button', { name: /^Line 1, In the price: Rebuild the porch steps/ }).tap()
    const label = page.locator('.sv-callout')
    await expect(label).toContainText('$1,280')

    const laidOver = [page.getByRole('banner'), page.getByRole('navigation', { name: 'Where you are in the building' }), lookAround]
    for (const turn of ['Turn left', 'Turn left', 'Turn right', 'Turn right', 'Turn right', 'Turn right']) {
      await lookAround.getByRole('button', { name: turn }).tap()
      await page.waitForTimeout(1500)
      const model = await boxOf(page.locator('canvas'))
      const labelBox = await boxOf(label)
      expect(labelBox.x).toBeGreaterThanOrEqual(model.x)
      expect(labelBox.y).toBeGreaterThanOrEqual(model.y)
      expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(model.x + model.width)
      expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(model.y + model.height)
      for (const cover of laidOver) {
        expect(overlap(labelBox, await boxOf(cover))).toBe(false)
      }
    }
  })
})
