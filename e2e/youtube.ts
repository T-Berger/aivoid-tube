import { chromium, expect, type BrowserContext, type CDPSession, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import recipe from '../starter.config.json' with { type: 'json' }

/*
 * Small stand-ins for YouTube pages, using the element names seen on 24 December 2026.
 * The first five letters of a video ID choose what YouTube "answers" about it.
 */
const samples: Record<string, string> = {
  badge: 'badge',
  descr: 'description',
  dubbd: 'dubbed',
  plain: 'ordinary',
  short: 'ordinary',
  aishr: 'badge',
}
const handles: Record<string, string> = { badge: '1', descr: '2', dubbd: '3', plain: '4' }
const kind = (id: string) => id.slice(0, 5)
const path = (id: string) => (/^(short|aishr)/.test(id) ? '/shorts/' : '/watch?v=') + id

export const row = (id: string) => `<ytd-video-renderer data-id="${id}">
  <ytd-thumbnail><a id="thumbnail" href="${path(id)}"><i></i></a></ytd-thumbnail>
  <div><h3><a id="video-title" title="Title ${id}" href="${path(id)}">Title ${id}</a></h3>
  <a href="/@sample${handles[kind(id)] ?? '9'}">Channel</a></div></ytd-video-renderer>`
export const lockup = (id: string) => `<yt-lockup-view-model data-id="${id}">
  <a href="${path(id)}"><i></i></a><h3 title="Title ${id}">Title ${id}</h3></yt-lockup-view-model>`
export const rich = (id: string) =>
  `<ytd-rich-item-renderer data-id="${id}">${lockup(id).replace(/ data-id="[^"]*"/, '')}</ytd-rich-item-renderer>`
const shortCard = (id: string) => `<ytm-shorts-lockup-view-model-v2 data-id="${id}">
  <ytm-shorts-lockup-view-model><a href="${path(id)}"><i></i></a></ytm-shorts-lockup-view-model>
  </ytm-shorts-lockup-view-model-v2>`
export const shelf = (...ids: string[]) =>
  `<grid-shelf-view-model><h2>Shorts</h2>${ids.map(shortCard).join('')}</grid-shelf-view-model>`
export const richShelf = (...ids: string[]) =>
  `<ytd-rich-section-renderer><ytd-rich-shelf-renderer is-shorts><h2>Shorts</h2>
  ${ids.map(shortCard).join('')}</ytd-rich-shelf-renderer></ytd-rich-section-renderer>`

const layout = (body: string) => `<!doctype html><title>YouTube</title>
<style>
  body { margin: 0; font: 14px sans-serif }
  ytd-video-renderer, ytd-rich-item-renderer, yt-lockup-view-model, grid-shelf-view-model,
  ytd-rich-section-renderer, ytd-rich-shelf-renderer, ytm-shorts-lockup-view-model-v2,
  ytd-mini-guide-entry-renderer, ytd-guide-entry-renderer { display: block }
  ytd-video-renderer, ytd-rich-item-renderer, ytd-app > yt-lockup-view-model { height: 180px }
  i { display: block; width: 240px; height: 135px; background: #ccd }
</style>
<script>window.ytcfg = {"INNERTUBE_CLIENT_VERSION":"2.20261224.00.00"}</script>
<ytd-app>
  <ytd-mini-guide-entry-renderer><a href="/">Home</a></ytd-mini-guide-entry-renderer>
  <ytd-mini-guide-entry-renderer><a href="/shorts/">Shorts</a></ytd-mini-guide-entry-renderer>
  <ytd-guide-entry-renderer><a href="/shorts/">Shorts</a></ytd-guide-entry-renderer>
  ${body}</ytd-app>`

/**
 * A Shorts player that moves on like YouTube's: the address changes without a page load, and the
 * Next button does nothing during the first moments.
 */
export const shortsPlayer = (ids: string[]) => `<ytd-shorts>
  <div id="navigation-button-down"><button aria-label="Next video">Next</button></div></ytd-shorts>
  <script>
    const ids = ${JSON.stringify(ids)}
    const opened = Date.now()
    document.querySelector('#navigation-button-down button').onclick = () => {
      if (Date.now() - opened < 1500) return
      const at = ids.indexOf(location.pathname.split('/').pop())
      if (ids[at + 1]) history.replaceState({}, '', '/shorts/' + ids[at + 1])
      document.title = 'at ' + (at + 1)
      document.body.append(document.createElement('hr'))
    }
  </script>`

export type Pages = Record<string, string>
export type Lookup = { id: string; at: number }

export type Installed = Awaited<ReturnType<typeof install>>

/** Load the packaged extension with sample pages in place of YouTube. */
export async function install(pages: Pages, profile = '') {
  const dir = resolve('dist')
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1000, height: 800 },
    args: [
      '--enable-unsafe-extension-debugging',
      '--disable-extensions-except=' + dir,
      '--load-extension=' + dir,
    ],
  })
  const browser = await context.browser()!.newBrowserCDPSession()
  const { extensions } = await browser.send('Extensions.getExtensions')
  const { id } = extensions.find((item) => item.name === recipe.title)!
  const youtube = await serve(context, pages)
  const page = context.pages()[0]!
  const settingsPage = 'chrome-extension://' + id + '/options.html'

  /** Change stored values the way the popup does, without opening it. */
  async function store(values: Record<string, unknown>) {
    const other = await context.newPage()
    await other.goto(settingsPage)
    await other.evaluate((v) => chrome.storage.local.set(v), values)
    await other.close()
    await page.bringToFront()
  }
  const setSettings = (change: Record<string, unknown>) =>
    store({ settings: { hideShorts: true, filterAi: false, mode: 'blur', ...change } })

  /** What Chrome does with open YouTube tabs when the extension is updated. */
  const update = () => browser.send('Extensions.loadUnpacked', { path: dir })

  return { context, browser, id, page, youtube, store, setSettings, settingsPage, update }
}

async function serve(context: BrowserContext, pages: Pages) {
  const state = {
    lookups: [] as Lookup[],
    status: 200,
    atOnce: 0,
    most: 0,
    /** How long YouTube takes to answer a lookup. */
    delay: 120,
  }
  await context.route('https://www.youtube.com/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/youtubei/v1/next') {
      const id: string = route.request().postDataJSON().videoId
      state.lookups.push({ id, at: Date.now() })
      state.most = Math.max(state.most, ++state.atOnce)
      await new Promise((done) => setTimeout(done, state.delay))
      state.atOnce -= 1
      if (state.status !== 200) return route.fulfill({ status: state.status, body: '' })
      const sample = samples[kind(id)]
      return route.fulfill({
        contentType: 'application/json',
        body: sample ? readFileSync(`tests/samples/${sample}.json`, 'utf8') : '{}',
      })
    }
    const body = pages[url.pathname] ?? pages['*'] ?? ''
    return route.fulfill({ contentType: 'text/html', body: layout(body) })
  })
  return state
}

export const card = (page: Page, id: string) => page.locator(`[data-id="${id}"]`)

/** Chrome opens the toolbar popup outside Playwright's tabs, so it is driven through CDP. */
export async function openPopup(browser: CDPSession, id: string) {
  const tabs = await browser.send('Target.getTargets', { filter: [{ type: 'tab' }] })
  expect(tabs.targetInfos).toHaveLength(1)
  await browser.send('Extensions.triggerAction', { id, targetId: tabs.targetInfos[0]!.targetId })
  const find = async () =>
    (await browser.send('Target.getTargets')).targetInfos.find(
      (target) => target.url === 'chrome-extension://' + id + '/popup.html',
    )?.targetId
  await expect.poll(find).toBeTruthy()
  const targetId = (await find())!
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId })
  let last = 0
  function send(method: string, params: object) {
    const id = ++last
    return new Promise<{ data?: string; result?: { value: unknown } }>((resolve, reject) => {
      function receive(event: { sessionId: string; message: string }) {
        if (event.sessionId !== sessionId) return
        const message = JSON.parse(event.message)
        if (message.id !== id) return
        browser.off('Target.receivedMessageFromTarget', receive)
        if (message.error || message.result.exceptionDetails) {
          reject(new Error(JSON.stringify(message)))
        } else resolve(message.result)
      }
      browser.on('Target.receivedMessageFromTarget', receive)
      browser
        .send('Target.sendMessageToTarget', {
          sessionId,
          message: JSON.stringify({ id, method, params }),
        })
        .catch(reject)
    })
  }
  const evaluate = async (expression: string) =>
    (
      await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
      })
    ).result!.value
  const text = async () => String(await evaluate("document.body?.innerText ?? ''"))
  /** Click the control with this name, or else the first whose text starts with it. */
  const click = (words: string) =>
    evaluate(`(() => {
      const words = ${JSON.stringify(words)}
      const named = [...document.querySelectorAll('button, label')]
      const text = (item) => item.textContent.trim()
      const found =
        named.find((item) => text(item) === words) ??
        named.find((item) => text(item).startsWith(words))
      if (!found) throw new Error('No control named ' + words)
      found.click()
    })()`)
  const picture = async () =>
    Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data!, 'base64')
  async function close() {
    await browser.send('Target.closeTarget', { targetId })
    await expect.poll(find).toBeUndefined()
  }
  await expect.poll(text).toContain(recipe.name)
  return { evaluate, text, click, picture, close }
}
