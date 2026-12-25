import { expect, test } from '@playwright/test'

import { card, install, lockup, rich, richShelf, row, shelf } from './youtube'

const pages = {
  '/results':
    row('plain000001') +
    row('short000001') +
    shelf('short000002', 'short000003') +
    row('plain000002'),
  '/': rich('plain000001') + richShelf('short000001', 'short000002') + rich('plain000002'),
  '/feed/subscriptions': rich('plain000001') + rich('short000001') + rich('plain000002'),
  '/watch':
    lockup('plain000001') +
    `<ytd-reel-shelf-renderer>${row('short000004')}</ytd-reel-shelf-renderer>` +
    `<p><a id="described" href="/shorts/short000009">a Short in a description</a></p>`,
}

test('Shorts disappear from every page and come back without a reload', async () => {
  const { context, page, setSettings, youtube } = await install(pages)
  try {
    const shorts = page.locator('ytd-app a[href^="/shorts/"]:not(#described)')
    for (const address of ['/results?search_query=x', '/', '/feed/subscriptions', '/watch?v=a']) {
      await page.goto('https://www.youtube.com' + address)
      await expect(card(page, 'plain000001')).toBeVisible()
      expect(await shorts.count(), address).toBeGreaterThan(2)
      await expect(shorts.filter({ visible: true }), address).toHaveCount(0)
      await expect(page.getByRole('heading', { name: 'Shorts', exact: true })).toHaveCount(0)
    }

    // The next ordinary video moves up, so no gap is left.
    await page.goto('https://www.youtube.com/results?search_query=x')
    const first = (await card(page, 'plain000001').boundingBox())!
    const second = (await card(page, 'plain000002').boundingBox())!
    expect(second.y).toBe(first.y + first.height)

    const elements = await shorts.count()
    await setSettings({ hideShorts: false })
    await expect(shorts.filter({ visible: true })).toHaveCount(elements)
    await setSettings({ hideShorts: true })
    await expect(shorts.filter({ visible: true })).toHaveCount(0)
    expect(await shorts.count()).toBe(elements)
    expect(youtube.lookups).toEqual([])
  } finally {
    await context.close()
  }
})

test('Shorts links play in the normal player, and Back works', async () => {
  const { context, page, setSettings } = await install(pages)
  try {
    await page.goto('https://www.youtube.com/results?search_query=x')
    await page.goto('https://www.youtube.com/shorts/short000001')
    await expect(page).toHaveURL('https://www.youtube.com/watch?v=short000001')
    await page.goBack()
    await expect(page).toHaveURL('https://www.youtube.com/results?search_query=x')

    await page.goto('https://www.youtube.com/watch?v=plain000001')
    await page.locator('#described').click()
    await expect(page).toHaveURL('https://www.youtube.com/watch?v=short000009')
    await page.goBack()
    await expect(page).toHaveURL('https://www.youtube.com/watch?v=plain000001')

    // YouTube also changes the address without loading a page.
    await page.evaluate(() => {
      history.pushState({}, '', '/shorts/short000005')
      document.body.append(document.createElement('hr'))
    })
    await expect(page).toHaveURL('https://www.youtube.com/watch?v=short000005')
    await page.goBack()
    await expect(page).toHaveURL('https://www.youtube.com/watch?v=plain000001')

    await page.goto('https://www.youtube.com/shorts/')
    await expect(page).toHaveURL('https://www.youtube.com/')

    await setSettings({ hideShorts: false })
    await page.goto('https://www.youtube.com/shorts/short000001')
    await page.waitForTimeout(500)
    await expect(page).toHaveURL('https://www.youtube.com/shorts/short000001')
  } finally {
    await context.close()
  }
})
