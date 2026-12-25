/** What YouTube says about one video. Everything here reads data; nothing touches the page. */

export type Label = 'badge' | 'description' | 'none'
export type Channel = { id: string; handle: string; name: string }
export type Answer = { label: Label; channel: Channel | null }

const origin = 'https://www.youtube.com'

function parse(href: string) {
  try {
    const url = new URL(href, origin)
    return url.origin === origin ? url : null
  } catch {
    return null
  }
}

/** The single video a link opens. Playlists and mixes are not one video, so they return null. */
export function videoIn(href: string): { id: string; short: boolean } | null {
  const url = parse(href)
  if (!url) return null
  const short = /^\/shorts\/([\w-]{11})(?:\/|$)/.exec(url.pathname)?.[1]
  if (short) return { id: short, short: true }
  const id = url.searchParams.get('v') ?? ''
  if (url.pathname !== '/watch' || url.searchParams.has('list')) return null
  return /^[\w-]{11}$/.test(id) ? { id, short: false } : null
}

/** The channel ID or lowercase handle that a link names. */
export function channelIn(href: string): string | null {
  const path = parse(href)?.pathname ?? ''
  const id = /^\/channel\/(UC[\w-]{22})(?:\/|$)/.exec(path)?.[1]
  if (id) return id
  const handle = /^\/(@[^/]+)/.exec(path)?.[1]
  return handle ? cleanHandle(handle) : null
}

export function cleanHandle(handle: string) {
  try {
    return decodeURIComponent(handle.replace(/^\//, '')).toLowerCase()
  } catch {
    return handle.replace(/^\//, '').toLowerCase()
  }
}

/** Where a Shorts address plays in the normal player. Addresses without a video go Home. */
export function normalPlayer(path: string): string | null {
  if (!/^\/shorts(?:\/|$)/.test(path)) return null
  const video = videoIn(path)
  return video ? '/watch?v=' + video.id : '/'
}

type Data = Record<string, unknown>
const isData = (value: unknown): value is Data => typeof value === 'object' && value !== null

function at(value: unknown, ...path: (string | number)[]): unknown {
  return path.reduce<unknown>((o, key) => (isData(o) ? o[key as string] : undefined), value)
}

function text(value: unknown): string {
  if (typeof value === 'string') return value
  const runs = at(value, 'runs')
  if (Array.isArray(runs)) return runs.map((run) => text(at(run, 'text'))).join('')
  return text(at(value, 'content') ?? at(value, 'simpleText') ?? '')
}

function* find(value: unknown, key: string): Generator<unknown> {
  if (!isData(value)) return
  for (const [name, child] of Object.entries(value)) {
    if (name === key) yield child
    else yield* find(child, key)
  }
}

// Lookups always ask for English. German is a safety net in case YouTube ignores that.
// Dubbing and camera notices use the same section, so the heading decides, not the section.
const madeWithAi =
  /made with AI|altered or (?:fully )?(?:synthetic|generated)|mit KI erstellt|mithilfe von KI/i

/**
 * Read the reply YouTube sends for a watch page.
 * Returns null when the reply does not describe a playable video.
 */
export function readAnswer(reply: unknown): Answer | null {
  const parts = at(reply, 'contents', 'twoColumnWatchNextResults', 'results', 'results', 'contents')
  if (!Array.isArray(parts)) return null
  const primary = parts.map((part) => at(part, 'videoPrimaryInfoRenderer')).find(isData)
  if (!primary) return null

  const owner = parts
    .map((part) => at(part, 'videoSecondaryInfoRenderer', 'owner', 'videoOwnerRenderer'))
    .find(isData)
  const link = at(owner, 'navigationEndpoint', 'browseEndpoint')
  const id = at(link, 'browseId')
  const handle = at(link, 'canonicalBaseUrl')
  const channel =
    typeof id === 'string' && /^UC[\w-]{22}$/.test(id)
      ? {
          id,
          handle: typeof handle === 'string' ? (channelIn(handle) ?? '') : '',
          name: text(at(owner, 'title')) || 'Unnamed channel',
        }
      : null

  const badge = [...find(primary.badges, 'metadataBadgeRenderer')].some((item) =>
    madeWithAi.test(text(at(item, 'accessibilityData', 'label'))),
  )
  const described = [...find(at(reply, 'engagementPanels'), 'howThisWasMadeSectionViewModel')].some(
    (item) => madeWithAi.test(text(at(item, 'bodyHeader')) || text(at(item, 'bodyText'))),
  )
  return { label: badge ? 'badge' : described ? 'description' : 'none', channel }
}
