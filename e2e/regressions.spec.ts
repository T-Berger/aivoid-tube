import { expect, test, type Page } from '@playwright/test'

import { card, install, lockup, openPopup, row, shelf, type Installed, type Pages } from './youtube'

/*
 * Behaviour that is easy to break without noticing. The comment above a test says what goes wrong
 * for the viewer. Bugs that were found on the real YouTube say so.
 */

const search = 'https://www.youtube.com/results?search_query=x'
const home = 'https://www.youtube.com/'
const cover = (page: Page, id: string) => card(page, id).locator('.asf-cover')

let run: Installed | undefined
const start = async (pages: Pages) => (run = await install(pages))
test.afterEach(async () => {
  await run?.context.close()
  run = undefined
})

/** A Shorts player whose Next button does nothing for the first `ignored` clicks. */
const stubbornPlayer = (ids: string[], ignored: number) => `<ytd-shorts>
  <div id="navigation-button-down"><button>Next</button></div></ytd-shorts>
  <script>
    const ids = ${JSON.stringify(ids)}
    window.clicks = 0
    window.go = (id) => {
      history.replaceState({}, '', '/shorts/' + id)
      document.body.append(document.createElement('hr'))
    }
    document.querySelector('#navigation-button-down button').onclick = () => {
      window.clicks += 1
      const next = ids[ids.indexOf(location.pathname.split('/').pop()) + 1]
      if (window.clicks > ${ignored} && next) window.go(next)
    }
  </script>`
const clicks = (page: Page) => page.evaluate(() => (window as unknown as { clicks: number }).clicks)
const go = (page: Page, id: string) =>
  page.evaluate((to) => (window as unknown as { go: (id: string) => void }).go(to), id)

// Found on the real YouTube: Next does nothing while the player loads, so the AI Short kept playing.
test('an AI Short is skipped even when YouTube ignores the first clicks', async () => {
  const { page, setSettings } = await start({
    '*': stubbornPlayer(['aishr000001', 'short000001'], 2),
  })
  await setSettings({ filterAi: true, hideShorts: false })
  await page.goto('https://www.youtube.com/shorts/aishr000001')
  await expect(page).toHaveURL(/short000001$/, { timeout: 10_000 })
  expect(await clicks(page)).toBe(3)

  // Going back to a skipped Short is a choice, so it plays.
  await go(page, 'aishr000001')
  await page.waitForTimeout(1500)
  await expect(page).toHaveURL(/aishr000001$/)
  expect(await clicks(page)).toBe(3)
})

// Otherwise the extension would keep pressing Next after the viewer has turned the filter off.
test('turning the filter off stops a skip that is under way', async () => {
  const { page, setSettings } = await start({
    '*': stubbornPlayer(['aishr000001', 'short000001'], 99),
  })
  await setSettings({ filterAi: true, hideShorts: false })
  await page.goto('https://www.youtube.com/shorts/aishr000001')
  await expect.poll(() => clicks(page)).toBeGreaterThan(0)
  await setSettings({ filterAi: false, hideShorts: false })
  const before = await clicks(page)
  await page.waitForTimeout(2500)
  expect(await clicks(page)).toBe(before)
  await expect(page).toHaveURL(/aishr000001$/)
})

// Otherwise the second of two quick changes puts back what the first one changed.
test('two settings changed at the same moment are both kept', async () => {
  const { browser, id, page, setSettings } = await start({
    '*': row('badge000001') + shelf('short000001'),
  })
  await setSettings({ filterAi: true })
  await page.goto(search)
  await expect(cover(page, 'badge000001')).toBeVisible()
  const popup = await openPopup(browser, id)
  await expect.poll(popup.text).toContain('Blur')
  await Promise.all([popup.click('Hide'), popup.click('Hide Shorts')])
  await expect(card(page, 'badge000001')).toBeHidden()
  await expect(card(page, 'short000001')).toBeVisible()
  await page.waitForTimeout(300)
  await expect(card(page, 'badge000001')).toBeHidden()
  await popup.close()
})

// Otherwise every open tab would go on asking after YouTube has refused.
test('a refusal in one tab also stops lookups in the others', async () => {
  const { context, page, setSettings, youtube } = await start({
    '/results': '<main>' + row('plain000001') + '</main>',
    '/': '<main>' + row('plain000002') + '</main>',
  })
  await setSettings({ filterAi: true })
  await page.goto(search)
  const other = await context.newPage()
  await other.goto(home)
  await expect.poll(() => youtube.lookups.length).toBe(2)
  await page.waitForTimeout(400)

  const add = (tab: Page, id: string) =>
    tab.locator('main').evaluate((main, html) => (main.innerHTML = html), row(id))
  youtube.status = 429
  await add(page, 'badge000001')
  await expect.poll(() => youtube.lookups.length).toBe(3)
  await page.waitForTimeout(500)
  youtube.status = 200
  await add(other, 'badge000002')
  await other.waitForTimeout(1000)
  expect(youtube.lookups.map(({ id }) => id)).not.toContain('badge000002')
  await expect(card(other, 'badge000002')).toBeVisible()
})

// Otherwise the tab that saves last throws away what the other one learned, and YouTube is asked again.
test('answers from two tabs at once are all remembered', async () => {
  const ids = Array.from({ length: 6 }, (_, i) => 'plain00000' + i)
  const { context, page, setSettings, youtube } = await start({
    '/results': ids.slice(0, 3).map(row).join(''),
    '/': ids.slice(3).map(row).join(''),
    '/watch': ids.map(row).join('') + row('badge000001'),
  })
  await setSettings({ filterAi: true })
  const other = await context.newPage()
  await Promise.all([page.goto(search), other.goto(home)])
  await expect.poll(() => youtube.lookups.length).toBe(6)
  await page.waitForTimeout(500)
  await page.setViewportSize({ width: 1000, height: 1600 })
  await page.goto('https://www.youtube.com/watch?v=a')
  await expect(cover(page, 'badge000001')).toBeVisible()
  expect(youtube.lookups.map(({ id }) => id).toSorted()).toEqual(['badge000001', ...ids])
})

// Otherwise clicking through YouTube quickly would look like a refusal and pause the filter.
test('leaving a page during its lookups does not pause the filter', async () => {
  const { page, setSettings, youtube } = await start({
    '/results': ['plain000001', 'plain000002', 'plain000003'].map(row).join(''),
    '/': row('badge000001'),
  })
  youtube.delay = 1500
  await setSettings({ filterAi: true })
  await page.goto(search)
  await expect.poll(() => youtube.lookups.length).toBe(3)
  youtube.delay = 50
  await page.goto(home)
  await expect(cover(page, 'badge000001')).toBeVisible()
})

// Otherwise a change on YouTube's side would mean endless requests that never give an answer.
test('unreadable answers pause the checks and leave videos visible', async () => {
  const ids = Array.from({ length: 12 }, (_, i) => 'weird000' + (100 + i))
  const { browser, id, page, setSettings, youtube } = await start({ '*': ids.map(row).join('') })
  await page.setViewportSize({ width: 1000, height: 2400 })
  await setSettings({ filterAi: true })
  await page.goto(search)
  await expect.poll(() => youtube.lookups.length).toBeGreaterThanOrEqual(5)
  await page.waitForTimeout(1000)
  // Two more can already be on their way when the fifth answer arrives.
  expect(youtube.lookups.length).toBeLessThanOrEqual(7)
  for (const video of ids) await expect(card(page, video)).toBeVisible()
  const popup = await openPopup(browser, id)
  await expect.poll(popup.text).toContain('label checks are paused for 15 min')
  await popup.close()
})

// Otherwise a label from long ago would count forever.
test('an answer that is out of date is asked for again', async () => {
  const { page, setSettings, store, youtube } = await start({ '*': row('plain000001') })
  const time = Date.now() - 31 * 24 * 60 * 60_000
  await store({ 'answer:plain000001': { label: 'badge', channel: null, time } })
  await setSettings({ filterAi: true })
  await page.goto(search)
  await expect.poll(() => youtube.lookups.map(({ id }) => id)).toEqual(['plain000001'])
  await page.waitForTimeout(400)
  await expect(card(page, 'plain000001')).not.toHaveAttribute('data-asf')
})

// A mix opens many videos, so the label of its first one says little about it.
test('playlists and mixes are neither looked up nor covered', async () => {
  const mix = row('badge000001').replaceAll('?v=badge000001', '?v=badge000001&amp;list=RDx')
  const { page, setSettings, youtube } = await start({ '*': mix + row('badge000002') })
  await setSettings({ filterAi: true })
  await page.goto(search)
  await expect(cover(page, 'badge000002')).toBeVisible()
  await expect(card(page, 'badge000001')).not.toHaveAttribute('data-asf')
  expect(youtube.lookups.map(({ id }) => id)).toEqual(['badge000002'])
})

// YouTube keeps earlier pages in the document, which would make the numbers in the popup too high.
test('the popup does not count pages YouTube keeps hidden', async () => {
  const { browser, id, page, setSettings } = await start({
    '*': `<ytd-page-manager>
      <div hidden>${row('badge000001')}${shelf('short000001', 'short000002')}</div>
      <div>${row('badge000002')}${shelf('short000003')}</div></ytd-page-manager>`,
  })
  await setSettings({ filterAi: true })
  await page.goto(search)
  await expect(cover(page, 'badge000002')).toBeVisible()
  const popup = await openPopup(browser, id)
  await expect.poll(popup.text).toMatch(/Shorts\s*1\s*Labelled AI\s*1/)
  await popup.close()
})

// YouTube rebuilds parts of its page at any time, and could take the button with it.
test('the filter button comes back when YouTube removes it', async () => {
  const { page } = await start({ '*': row('plain000001') + row('plain000002') })
  await page.goto(search)
  const button = page.getByRole('button', { name: 'Filter options for this video' })
  for (let time = 0; time < 2; time += 1) {
    await card(page, 'plain000001').locator('#thumbnail').hover()
    await expect(button).toBeVisible()
    await page.locator('#asf-overlay').evaluate((overlay) => overlay.remove())
    await page.mouse.move(990, 790)
  }
  await card(page, 'plain000001').locator('#thumbnail').hover()
  await button.click()
  await page.getByRole('menuitem', { name: 'Hide this video' }).click()
  await expect(card(page, 'plain000001')).toBeHidden()
  await expect(card(page, 'plain000002')).toBeVisible()
})

// Chrome cuts open tabs off from an updated extension, so a rule chosen there would be lost silently.
test('after an update an open tab says that a rule was not saved, and works once reloaded', async () => {
  const { page, update } = await start({ '*': row('plain000001') + row('plain000002') })
  await page.goto(search)
  const hide = async () => {
    await card(page, 'plain000001').locator('#thumbnail').hover()
    await page.getByRole('button', { name: 'Filter options for this video' }).click()
    await page.getByRole('menuitem', { name: 'Hide this video' }).click()
  }
  await expect(card(page, 'plain000001')).toBeVisible()
  await update()
  await hide()
  await expect(page.getByText('That could not be saved. Reload the page')).toBeVisible()
  await expect(card(page, 'plain000001')).toBeVisible()
  await page.reload()
  await hide()
  await expect(card(page, 'plain000001')).toBeHidden()
  await expect(card(page, 'plain000002')).toBeVisible()
})

// The list beside a video names no channel, so a rule there depends on the saved answer.
test('a channel blocked on one page is also hidden beside a video', async () => {
  const { page, store, setSettings } = await start({
    '/results': row('plain000001'),
    '/watch': lockup('plain000001') + lockup('dubbd000001'),
  })
  await setSettings({ filterAi: true })
  await page.goto('https://www.youtube.com/watch?v=a')
  await page.waitForTimeout(600)
  await expect(card(page, 'plain000001')).toBeVisible()
  await setSettings({ filterAi: false })
  await page.goto(search)
  await card(page, 'plain000001').locator('#thumbnail').hover()
  await page.getByRole('button', { name: 'Filter options for this video' }).click()
  await page.getByRole('menuitem', { name: 'Block channel' }).click()
  await expect(card(page, 'plain000001')).toBeHidden()
  await page.goto('https://www.youtube.com/watch?v=a')
  await expect(card(page, 'dubbd000001')).toBeVisible()
  await expect(card(page, 'plain000001')).toBeHidden()
  await store({ rules: { blocked: [], allowed: [], videos: [] } })
  await expect(card(page, 'plain000001')).toBeVisible()
})
