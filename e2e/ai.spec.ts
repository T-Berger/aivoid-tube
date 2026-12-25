import { expect, test } from '@playwright/test'

import recipe from '../starter.config.json' with { type: 'json' }
import { card, install, lockup, openPopup, rich, row, shelf, shortsPlayer } from './youtube'

const search = 'https://www.youtube.com/results?search_query=x'
const kinds = ['badge000001', 'descr000001', 'dubbd000001', 'plain000001']

test('labelled videos are blurred with a reason, or hidden', async () => {
  const { context, page, setSettings } = await install({
    '/results': kinds.map(row).join('') + shelf('aishr000001', 'short000001'),
    '/': kinds.map(rich).join(''),
    '/feed/subscriptions': kinds.map(rich).join(''),
    '/watch': kinds.map(lockup).join(''),
  })
  try {
    await setSettings({ filterAi: true, hideShorts: false })
    for (const address of ['/results?search_query=x', '/', '/feed/subscriptions', '/watch?v=a']) {
      await page.goto('https://www.youtube.com' + address)
      for (const id of ['badge000001', 'descr000001']) {
        await expect(card(page, id).getByText('YouTube says: made with AI'), address).toBeVisible()
      }
      for (const id of ['dubbd000001', 'plain000001']) {
        await expect(card(page, id), address).not.toHaveAttribute('data-asf')
      }
    }

    await page.goto(search)
    await card(page, 'aishr000001').scrollIntoViewIfNeeded()
    await expect(card(page, 'aishr000001').getByText('made with AI')).toBeAttached()
    await expect(card(page, 'short000001')).not.toHaveAttribute('data-asf')

    // Clicking the cover does not open the video. Show brings it back.
    const labelled = card(page, 'badge000001')
    await labelled.locator('.asf-cover').click({ position: { x: 5, y: 5 } })
    await expect(page).toHaveURL(search)
    await labelled.getByRole('button', { name: 'Show' }).click()
    await expect(labelled.locator('.asf-cover')).toHaveCount(0)
    await expect(card(page, 'descr000001').locator('.asf-cover')).toBeVisible()

    await setSettings({ filterAi: true, hideShorts: false, mode: 'hide' })
    await expect(card(page, 'descr000001')).toBeHidden()
    await expect(card(page, 'plain000001')).toBeVisible()
    await setSettings({ filterAi: false, hideShorts: false })
    await expect(card(page, 'descr000001')).toBeVisible()
    await expect(page.locator('.asf-cover, [data-asf]')).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('only videos on screen are looked up, a few at a time, and only once', async () => {
  const ids = Array.from({ length: 30 }, (_, i) => 'plain0000' + (10 + i))
  const { context, page, setSettings, youtube } = await install({ '*': ids.map(row).join('') })
  try {
    await page.goto(search)
    await page.waitForTimeout(600)
    expect(youtube.lookups).toEqual([])

    await setSettings({ filterAi: true })
    await expect.poll(() => youtube.lookups.length).toBeGreaterThanOrEqual(4)
    await page.waitForTimeout(800)
    const asked = youtube.lookups.map(({ id }) => id)
    expect(asked.length).toBeLessThanOrEqual(6)
    expect(youtube.most).toBeLessThanOrEqual(3)
    expect(asked).not.toContain(ids[20])

    await card(page, ids[20]!).scrollIntoViewIfNeeded()
    await expect.poll(() => youtube.lookups.map(({ id }) => id)).toContain(ids[20])
    await page.waitForTimeout(800)

    const before = youtube.lookups.length
    expect(new Set(youtube.lookups.map(({ id }) => id)).size).toBe(before)
    await page.goto(search)
    await page.waitForTimeout(1200)
    expect(youtube.lookups).toHaveLength(before)
  } finally {
    await context.close()
  }
})

test('a tab in the background looks nothing up until it is shown', async () => {
  const { context, page, setSettings, youtube } = await install({ '*': kinds.map(row).join('') })
  try {
    // Playwright keeps every tab visible, so change what the extension's own script sees.
    const cdp = await context.newCDPSession(page)
    let contextId = 0
    cdp.on('Runtime.executionContextCreated', ({ context }) => {
      if (context.name === recipe.title) contextId = context.id
    })
    await cdp.send('Runtime.enable')
    await page.goto(search)
    await expect.poll(() => contextId).toBeGreaterThan(0)
    const become = (state: string) =>
      cdp.send('Runtime.evaluate', {
        contextId,
        expression: `Object.defineProperty(document, 'visibilityState', {
          configurable: true, get: () => '${state}' })
          document.dispatchEvent(new Event('visibilitychange'))`,
      })
    await become('hidden')
    await setSettings({ filterAi: true })
    await page.waitForTimeout(1000)
    expect(youtube.lookups).toEqual([])
    await become('visible')
    await expect(card(page, 'badge000001').locator('.asf-cover')).toBeVisible()
  } finally {
    await context.close()
  }
})

test('a refusal pauses lookups, keeps videos visible and says so', async () => {
  const { context, browser, id, page, setSettings, youtube } = await install({
    '*': kinds.map(row).join(''),
  })
  try {
    youtube.status = 429
    await setSettings({ filterAi: true })
    await page.goto(search)
    await expect.poll(() => youtube.lookups.length).toBeGreaterThan(0)
    await page.waitForTimeout(1000)
    const refused = youtube.lookups.length
    expect(refused).toBeLessThanOrEqual(3)
    await page.reload()
    await page.waitForTimeout(1000)
    expect(youtube.lookups).toHaveLength(refused)
    for (const video of kinds) await expect(card(page, video)).toBeVisible()

    const popup = await openPopup(browser, id)
    await expect.poll(popup.text).toContain('label checks are paused for 15 min')
    youtube.status = 200
    await popup.click('Try again now')
    await popup.close()
    await expect(card(page, 'badge000001').locator('.asf-cover')).toBeVisible()
  } finally {
    await context.close()
  }
})

test('a card YouTube reuses never keeps the last video’s cover', async () => {
  const { context, page, setSettings } = await install({ '*': row('badge000001') })
  try {
    await setSettings({ filterAi: true })
    await page.goto(search)
    const reused = card(page, 'badge000001')
    await expect(reused.locator('.asf-cover')).toBeVisible()
    const show = (id: string) =>
      reused.evaluate(
        (element, id) =>
          element.querySelectorAll('a').forEach((link) => (link.href = '/watch?v=' + id)),
        id,
      )
    await show('plain000001')
    await expect(reused.locator('.asf-cover')).toHaveCount(0)
    await expect(reused).not.toHaveAttribute('data-asf')
    await show('descr000001')
    await expect(reused.locator('.asf-cover')).toHaveCount(1)
  } finally {
    await context.close()
  }
})

test('AI Shorts are skipped, but not endlessly', async () => {
  const ai = Array.from({ length: 8 }, (_, i) => 'aishr00000' + i)
  const { context, page, setSettings } = await install({
    '*': shortsPlayer(['short000001', ...ai, 'short000002']),
  })
  try {
    await setSettings({ filterAi: true, hideShorts: false })
    await page.goto('https://www.youtube.com/shorts/short000001')
    await page.waitForTimeout(600)
    await expect(page).toHaveURL(/short000001$/)

    await page.goto('https://www.youtube.com/shorts/' + ai[0])
    await expect(page.getByText('5 filtered Shorts in a row')).toBeVisible({ timeout: 15_000 })
    await expect(page).toHaveURL('https://www.youtube.com/shorts/' + ai[5])
    await page.getByRole('button', { name: 'Keep skipping' }).click()
    await expect(page).toHaveURL(/short000002$/)
  } finally {
    await context.close()
  }
})
