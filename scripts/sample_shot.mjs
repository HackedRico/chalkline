import { createRequire } from 'node:module'

const require = createRequire(new URL('../e2e/package.json', import.meta.url))
const { chromium } = require('@playwright/test')

const SOFTWARE_WEBGL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const VIEWER_MOVED_KEY = 'chalkline.viewer.moved'
const CAMERA_SETTLE_MS = 3000
const LAYOUT_WIDTH = 1440
const LAYOUT_HEIGHT = 900
const SHOT_WIDTH = 1280

const [, , customerLink, outPath] = process.argv
if (!customerLink || !outPath) {
  throw new Error('Usage: node scripts/sample_shot.mjs <customer link> <output .jpg>')
}

const browser = await chromium.launch({ args: SOFTWARE_WEBGL })
const page = await browser.newPage({
  viewport: { width: LAYOUT_WIDTH, height: LAYOUT_HEIGHT },
  deviceScaleFactor: SHOT_WIDTH / LAYOUT_WIDTH,
})
await page.addInitScript((key) => window.sessionStorage.setItem(key, 'yes'), VIEWER_MOVED_KEY)
await page.goto(customerLink)
await page.locator('canvas').first().waitFor()
await page.waitForLoadState('networkidle')
await page.waitForTimeout(CAMERA_SETTLE_MS)
await page.screenshot({ path: outPath, type: 'jpeg', quality: 85 })
await browser.close()
console.log(`Wrote ${outPath} from ${customerLink}`)
