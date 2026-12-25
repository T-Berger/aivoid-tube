import { JSDOM } from 'jsdom'
import { expect, it } from 'vitest'

import { allCards, cardAround, onCurrentPage, readCard, titleOf } from '../src/page/cards'

const page = (html: string) => new JSDOM(html, { url: 'https://www.youtube.com/' }).window.document

it('reads a search row, ignoring chapter links', () => {
  const document = page(`<ytd-video-renderer>
    <a id="thumbnail" href="/watch?v=plain000001"></a>
    <h3><a id="video-title" title="A title" href="/watch?v=plain000001">A ti…</a></h3>
    <a href="/@Maker">Maker</a>
    <a href="/watch?v=plain000001&t=60s">Chapter</a></ytd-video-renderer>`)
  const card = allCards(document)[0]!
  expect(readCard(card)).toEqual({ id: 'plain000001', short: false, link: '@maker' })
  expect(titleOf(card)).toBe('A title')
})

it('treats nested elements as one card', () => {
  const document = page(`<ytd-rich-item-renderer><yt-lockup-view-model>
    <a href="/watch?v=plain000001"></a></yt-lockup-view-model></ytd-rich-item-renderer>
    <ytm-shorts-lockup-view-model-v2><ytm-shorts-lockup-view-model>
    <a href="/shorts/short000001"></a></ytm-shorts-lockup-view-model>
    </ytm-shorts-lockup-view-model-v2>`)
  const cards = allCards(document)
  expect(cards.map((card) => card.localName)).toEqual([
    'ytd-rich-item-renderer',
    'ytm-shorts-lockup-view-model-v2',
  ])
  expect(cardAround(document.querySelector('a')!)).toBe(cards[0])
})

it('leaves mixes and playlists alone', () => {
  const document = page(`<yt-lockup-view-model>
    <a href="/watch?v=plain000001&list=RDplain000001&start_radio=1"></a></yt-lockup-view-model>`)
  expect(readCard(allCards(document)[0]!)).toBeNull()
})

it('ignores pages YouTube keeps hidden', () => {
  const document = page(`<ytd-page-manager><ytd-search hidden><i></i></ytd-search>
    <ytd-browse><b></b></ytd-browse></ytd-page-manager>`)
  expect(onCurrentPage(document.querySelector('i')!)).toBe(false)
  expect(onCurrentPage(document.querySelector('b')!)).toBe(true)
})
