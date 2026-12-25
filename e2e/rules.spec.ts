import { expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { card, install, lockup, openPopup, row, shelf } from './youtube'

const search = 'https://www.youtube.com/results?search_query=x'
const pages = {
  '/results':
    ['plain000001', 'badge000001', 'plain000002', 'dubbd000001'].map(row).join('') +
    shelf('short000001', 'short000002'),
  '/watch': lockup('plain000003') + lockup('dubbd000002'),
}

test('channel and video rules apply at once, can be undone and survive a restart', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'asf-'))
  let run = await install(pages, profile)
  try {
    const { page, youtube } = run
    await page.goto(search)
    const choose = async (video: string, name: string) => {
      await card(page, video).locator('#thumbnail').hover()
      await page.getByRole('button', { name: 'Filter options for this video' }).click()
      await page.getByRole('menuitem', { name }).click()
    }

    await choose('plain000001', 'Block channel')
    await expect(page.getByText('Blocked Sample Channel 4')).toBeVisible()
    await expect(card(page, 'plain000001')).toBeHidden()
    await expect(card(page, 'plain000002')).toBeHidden()
    await expect(card(page, 'dubbd000001')).toBeVisible()
    // One lookup, for the channel the viewer picked.
    expect(youtube.lookups).toHaveLength(1)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(card(page, 'plain000001')).toBeVisible()

    await choose('plain000001', 'Block channel')
    await expect(card(page, 'plain000002')).toBeHidden()
    await choose('dubbd000001', 'Hide this video')
    await expect(card(page, 'dubbd000001')).toBeHidden()
    await run.context.close()

    run = await install(pages, profile)
    await run.page.goto(search)
    await expect(card(run.page, 'badge000001')).toBeVisible()
    await expect(card(run.page, 'plain000001')).toBeHidden()
    await expect(card(run.page, 'dubbd000001')).toBeHidden()

    // The list beside a video names no channel, so the lookup has to.
    await run.setSettings({ filterAi: true })
    await run.page.goto('https://www.youtube.com/watch?v=a')
    await expect(card(run.page, 'plain000003')).toBeHidden()
    await expect(card(run.page, 'dubbd000002')).toBeVisible()

    await run.page.goto(run.settingsPage)
    const blocked = run.page.getByRole('list', { name: 'Blocked channels' })
    await expect(blocked).toContainText('Sample Channel 4 @sample4')
    await expect(run.page.getByRole('list', { name: 'Hidden videos' })).toContainText(
      'Title dubbd000001',
    )
    await run.page.getByRole('button', { name: 'Undo: Sample Channel 4' }).click()
    await expect(blocked).toHaveCount(0)
    await run.page.getByRole('button', { name: 'Clear remembered videos' }).click()
    await expect(run.page.getByText('0 remembered')).toBeVisible()
    await run.page.goto(search)
    await expect(card(run.page, 'plain000001')).toBeVisible()
  } finally {
    await run.context.close()
    rmSync(profile, { recursive: true, force: true })
  }
})

test('the filter button appears for a card that loads under a resting pointer', async () => {
  const { context, page } = await install({ '*': '<main></main>' })
  try {
    await page.goto(search)
    await page.mouse.move(80, 90)
    const button = page.getByRole('button', { name: 'Filter options for this video' })
    await expect(button).toBeHidden()
    await page.locator('main').evaluate((main, html) => (main.innerHTML = html), row('plain000001'))
    await expect(button).toBeVisible()
  } finally {
    await context.close()
  }
})

test('always allow wins over the AI label', async () => {
  const { context, page, setSettings, store } = await install(pages)
  try {
    await setSettings({ filterAi: true })
    await page.goto(search)
    const labelled = card(page, 'badge000001')
    await expect(labelled.locator('.asf-cover')).toBeVisible()
    await labelled.getByRole('button', { name: 'Show' }).click()
    await labelled.locator('#thumbnail').hover()
    await page.getByRole('button', { name: 'Filter options for this video' }).click()
    await page.getByRole('menuitem', { name: 'Always allow channel' }).click()
    await expect(page.getByText('Always allowing Sample Channel 1')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Title plain000001')).toBeVisible()
    await page.waitForTimeout(800)
    await expect(labelled).not.toHaveAttribute('data-asf')
    await store({ rules: { blocked: [], allowed: [], videos: [] } })
    await expect(labelled.locator('.asf-cover')).toBeVisible()
  } finally {
    await context.close()
  }
})

test('the popup explains lookups before the first one and counts what is hidden', async () => {
  const { context, browser, id, page, youtube, store } = await install(pages)
  try {
    const channel = { id: 'UCsample0000000000000003', handle: '@sample3', name: 'Three' }
    await store({ rules: { blocked: [channel], allowed: [], videos: [] } })
    await page.goto(search)
    const popup = await openPopup(browser, id)
    await expect.poll(popup.text).toMatch(/Shorts\s*2/)

    await popup.click('Filter videos labelled AI')
    await expect.poll(popup.text).toContain('Before you turn this on')
    await popup.click('Not now')
    await page.waitForTimeout(500)
    expect(youtube.lookups).toEqual([])

    await popup.click('Filter videos labelled AI')
    await popup.click('Turn on')
    await expect(card(page, 'badge000001').locator('.asf-cover')).toBeVisible()
    await expect.poll(popup.text).toMatch(/Shorts\s*2\s*Labelled AI\s*1\s*Your rules\s*1/)

    await popup.click('Hide')
    await expect(card(page, 'badge000001')).toBeHidden()
    await popup.click('Hide Shorts')
    await expect(card(page, 'short000001')).toBeVisible()
    await popup.close()
  } finally {
    await context.close()
  }
})
