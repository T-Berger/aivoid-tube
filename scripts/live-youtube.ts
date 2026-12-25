/*
 * Optional check against the real youtube.com. Run it before a release: npm run check:live
 * It loads the packaged extension in a clean, signed-out browser, opens a handful of pages and
 * reports whether the Shorts layouts and AI labels are still recognized. YouTube changes often,
 * and results differ by country and day, so this is not part of npm run check:all.
 */
import { chromium, type Page, type Request } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

import recipe from '../starter.config.json' with { type: 'json' }

const youtube = 'https://www.youtube.com'
const pictures = 'test-results/live'
const dir = resolve('dist')
mkdirSync(pictures, { recursive: true })

const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  locale: 'en-US',
  viewport: { width: 1280, height: 900 },
  args: [
    '--enable-unsafe-extension-debugging',
    '--disable-extensions-except=' + dir,
    '--load-extension=' + dir,
  ],
})
const results: { check: string; ok: boolean; detail: string }[] = []
const report = (check: string, ok: boolean, detail: unknown) =>
  results.push({ check, ok, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) })

/** Lookups are the only such requests that ask as a viewer in the US. */
const isLookup = (request: Request) =>
  request.url().includes('/youtubei/v1/next') &&
  (request.postData()?.includes('"gl":"US"}}') ?? false)
let lookups = 0
let inspected = 0
let cookies = 0
const refusals: number[] = []
context.on('request', async (request) => {
  if (!isLookup(request)) return
  lookups += 1
  // Lookups still running when the browser closes cannot be inspected.
  const headers = await request.allHeaders().catch(() => null)
  if (!headers) return
  inspected += 1
  if (headers.cookie) cookies += 1
})
// Leaving a page cancels its lookups, so only real replies count.
context.on('response', (response) => {
  if (isLookup(response.request()) && response.status() !== 200) refusals.push(response.status())
})

async function set(page: Page, change: object) {
  const settings = { hideShorts: true, filterAi: false, mode: 'blur', ...change }
  const other = await context.newPage()
  await other.goto(settingsPage)
  await other.evaluate((value) => chrome.storage.local.set({ settings: value }), settings)
  await other.close()
  await page.bringToFront()
}

/** Shorts links in the page, and those a person could see. */
const shorts = (page: Page) =>
  page.evaluate(() => {
    const links = [...document.querySelectorAll('a[href^="/shorts/"]')]
    const seen = links.filter((link) => link.checkVisibility() && link.getClientRects().length)
    return {
      links: links.length,
      visible: seen.length,
      where: [
        ...new Set(seen.map((link) => link.parentElement?.closest('[id], ytd-app')?.localName)),
      ],
    }
  })

async function open(page: Page, path: string, ready: string) {
  await page.goto(youtube + path)
  await page.locator(ready).first().waitFor({ state: 'attached', timeout: 20_000 })
  await page.waitForTimeout(2500)
}

let settingsPage = ''
try {
  const browser = await context.browser()!.newBrowserCDPSession()
  const { extensions } = await browser.send('Extensions.getExtensions')
  const { id } = extensions.find((item) => item.name === recipe.title)!
  settingsPage = 'chrome-extension://' + id + '/options.html'
  const page = context.pages()[0]!

  // Choose the most private option if YouTube asks about cookies. Some countries are not asked.
  await page.goto(youtube + '/results?search_query=funny+cats')
  const reject = page.getByRole('button', { name: /^Reject/ }).first()
  await reject.click({ timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(1500)

  const layouts = [
    ['Shorts in search shelves', '/results?search_query=funny+cats', 'ytd-video-renderer'],
    ['Shorts in search rows', '/results?search_query=woodworking+tutorial', 'ytd-video-renderer'],
    ['Shorts on a channel', '/@NASA', 'yt-lockup-view-model'],
    ['Shorts beside a video', '/watch?v=jNQXAC9IVRw', 'yt-lockup-view-model'],
  ] as const
  await Promise.all(
    layouts.map(async ([name, path, ready]) => {
      const tab = await context.newPage()
      await open(tab, path, ready)
      const found = await shorts(tab)
      const detail = found.links ? found : 'YouTube offered none here, so nothing was tested'
      report(name, found.visible === 0, detail)
      await tab.close()
    }),
  )
  report('No lookups while the AI filter is off', lookups === 0, lookups + ' lookups')

  await page.goto(youtube + '/shorts/yxT3QUeCyqU', { waitUntil: 'commit' })
  await page.waitForURL(/\/watch\?v=yxT3QUeCyqU/, { timeout: 15_000 }).catch(() => {})
  report('A Shorts link opens the normal player', page.url().includes('/watch?v='), page.url())

  await set(page, { filterAi: true })
  await open(page, '/results?search_query=ai+generated+short+film+veo', 'ytd-video-renderer')
  // Only videos on screen are checked, and the first ones may have no label, so scroll to one.
  let covers = 0
  for (let turn = 0; turn < 8 && !covers; turn += 1) {
    if (turn) await page.mouse.wheel(0, 700)
    await page.waitForTimeout(3000)
    covers = await page.locator('.asf-cover').count()
  }
  report('AI-labelled videos in search are blurred', covers > 0, covers + ' covered')
  await page.screenshot({ path: pictures + '/ai-search.png' })

  const before = lookups
  await open(page, '/watch?v=q98WM0Gta0A', 'yt-lockup-view-model')
  await page.waitForTimeout(3000)
  report(
    'Videos beside a playing video are checked',
    lookups > before,
    lookups - before + ' lookups',
  )
  await page.screenshot({ path: pictures + '/watch.png' })

  await set(page, { filterAi: true, hideShorts: false })
  await page.goto(youtube + '/shorts/yxT3QUeCyqU', { waitUntil: 'commit' })
  await page
    .waitForURL((url) => !url.pathname.endsWith('yxT3QUeCyqU'), { timeout: 20_000 })
    .catch(() => {})
  report('An AI-labelled Short is skipped', !page.url().includes('yxT3QUeCyqU'), page.url())
  await page.screenshot({ path: pictures + '/shorts.png' })

  report(
    'Lookups carried no cookies',
    inspected > 0 && cookies === 0,
    `${cookies} of ${inspected} inspected`,
  )
  report('YouTube answered every lookup', refusals.length === 0, refusals)
} catch (error) {
  report('The check could finish', false, String(error).split('\n')[0]!)
} finally {
  await context.close()
}

for (const { check, ok, detail } of results) {
  console.log((ok ? 'ok    ' : 'FAIL  ') + check.padEnd(46) + detail)
}
console.log('\nSigned-in Home and Subscriptions need a check by hand. Pictures: ' + pictures)
process.exitCode = results.every(({ ok }) => ok) ? 0 : 1
