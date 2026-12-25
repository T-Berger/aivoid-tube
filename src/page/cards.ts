import { channelIn, videoIn } from '@/lib/youtube'
import type { Seen } from '@/lib/decide'

/** Every element YouTube uses for one video in a list. Some nest, so the outermost counts. */
const cardTags = [
  'ytd-rich-item-renderer',
  'ytd-video-renderer',
  'ytd-grid-video-renderer',
  'ytd-compact-video-renderer',
  'yt-lockup-view-model',
  'ytm-shorts-lockup-view-model-v2',
  'ytm-shorts-lockup-view-model',
  'ytd-reel-item-renderer',
].join()

export type Card = Seen & { short: boolean }

export function cardAround(element: Element): HTMLElement | null {
  let card = element.closest<HTMLElement>(cardTags)
  for (let outer = card; outer; outer = outer.parentElement?.closest<HTMLElement>(cardTags) ?? null)
    card = outer
  return card
}

export const allCards = (root: ParentNode = document) =>
  [...root.querySelectorAll<HTMLElement>(cardTags)].filter(
    (card) => !card.parentElement?.closest(cardTags),
  )

/** The first video link is the thumbnail. Chapter links further down open the same video. */
export const videoLink = (card: Element) =>
  card.querySelector<HTMLAnchorElement>('a[href*="/watch?"], a[href*="/shorts/"]')

export function readCard(card: Element): Card | null {
  const video = videoIn(videoLink(card)?.getAttribute('href') ?? '')
  if (!video) return null
  const channel = card.querySelector('a[href^="/@"], a[href^="/channel/"]')
  return { ...video, link: channel && channelIn(channel.getAttribute('href') ?? '') }
}

export function titleOf(card: Element) {
  const title = card.querySelector('#video-title') ?? card.querySelector('h3')
  return (title?.getAttribute('title') || title?.textContent || '').trim() || 'Untitled video'
}

/** YouTube keeps earlier pages in the document and marks them hidden. */
export const onCurrentPage = (element: Element) => !element.closest('ytd-page-manager > [hidden]')

/** Distinct Shorts on this page that the style sheet hides. */
export function countShorts() {
  const ids = [...document.querySelectorAll('a[href*="/shorts/"]')]
    .filter((link) => link.closest(cardTags) && onCurrentPage(link))
    .map((link) => videoIn(link.getAttribute('href') ?? ''))
  return new Set(ids.flatMap((video) => (video?.short ? [video.id] : []))).size
}
