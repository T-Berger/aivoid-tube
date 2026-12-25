import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { askYouTube, limits, LookupError, Lookups } from '../src/lib/lookups'
import type { Answer } from '../src/lib/youtube'

const answer: Answer = { label: 'none', channel: null }

function setup(ask: (id: string) => Promise<Answer | null>) {
  const asked = vi.fn(ask)
  const onAnswer = vi.fn()
  const onPause = vi.fn()
  return { asked, onAnswer, onPause, lookups: new Lookups({ ask: asked, onAnswer, onPause }) }
}
const slow = () => new Promise<Answer>((done) => setTimeout(() => done(answer), 500))
const want = (lookups: Lookups, count: number, from = 0) => {
  for (let i = from; i < from + count; i++) lookups.want('video' + i)
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the lookup queue', () => {
  it('runs a few at a time and answers each video once', async () => {
    const { asked, onAnswer, lookups } = setup(slow)
    want(lookups, 10)
    want(lookups, 10)
    expect(asked).toHaveBeenCalledTimes(limits.atOnce)
    await vi.advanceTimersByTimeAsync(5000)
    expect(asked).toHaveBeenCalledTimes(10)
    expect(onAnswer).toHaveBeenCalledTimes(10)
    expect(lookups.pending).toBe(0)
  })

  it('stays within the limit for a minute, then goes on', async () => {
    const { asked, lookups } = setup(async () => answer)
    want(lookups, limits.perMinute + 20)
    await vi.advanceTimersByTimeAsync(59_000)
    expect(asked).toHaveBeenCalledTimes(limits.perMinute)
    await vi.advanceTimersByTimeAsync(2000)
    expect(asked).toHaveBeenCalledTimes(limits.perMinute + 20)
  })

  it('forgets videos that leave the screen and puts the playing Short first', async () => {
    const { asked, lookups } = setup(slow)
    want(lookups, 6)
    lookups.drop('video4')
    lookups.want('playing', true)
    await vi.advanceTimersByTimeAsync(3000)
    expect(asked.mock.calls.map(([id]) => id)).toEqual([
      'video0',
      'video1',
      'video2',
      'playing',
      'video3',
      'video5',
    ])
  })

  it('pauses at the first refusal and resumes afterwards', async () => {
    let refuse = true
    const { asked, onPause, lookups } = setup(async () => {
      if (refuse) throw new LookupError('YouTube answered 429')
      return answer
    })
    want(lookups, 10)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked.mock.calls.length).toBeLessThanOrEqual(limits.atOnce)
    expect(onPause).toHaveBeenCalledTimes(1)
    expect(lookups.paused).toBe(true)
    refuse = false
    await vi.advanceTimersByTimeAsync(limits.pauseMs)
    const before = asked.mock.calls.length
    want(lookups, 2, 50)
    await vi.advanceTimersByTimeAsync(10)
    expect(asked).toHaveBeenCalledTimes(before + 2)
  })

  it('skips one unreadable video, but pauses after several in a row', async () => {
    const { asked, onPause, lookups } = setup(async () => null)
    want(lookups, 1)
    await vi.advanceTimersByTimeAsync(10)
    want(lookups, 1)
    await vi.advanceTimersByTimeAsync(10)
    expect(asked).toHaveBeenCalledTimes(1)
    expect(onPause).not.toHaveBeenCalled()
    want(lookups, 10, 1)
    await vi.advanceTimersByTimeAsync(10)
    expect(onPause).toHaveBeenCalledTimes(1)
  })

  it('does not blame YouTube when the viewer leaves the page', async () => {
    const { onPause, lookups } = setup(async () => {
      await new Promise((done) => setTimeout(done, 100))
      throw new LookupError('aborted')
    })
    want(lookups, 2)
    lookups.away = true
    await vi.advanceTimersByTimeAsync(1000)
    expect(onPause).not.toHaveBeenCalled()
  })
})

describe('asking YouTube', () => {
  it('sends no cookies and always asks in English', async () => {
    const fetched = vi.fn(async () => Response.json({}))
    vi.stubGlobal('fetch', fetched)
    expect(await askYouTube('jNQXAC9IVRw', '2.1')).toBeNull()
    const [address, request] = fetched.mock.calls[0] as unknown as [string, RequestInit]
    expect(address).toBe('/youtubei/v1/next?prettyPrint=false')
    expect(request.credentials).toBe('omit')
    expect(JSON.parse(String(request.body))).toEqual({
      context: { client: { clientName: 'WEB', clientVersion: '2.1', hl: 'en', gl: 'US' } },
      videoId: 'jNQXAC9IVRw',
    })
  })

  it.each([
    ['a refusal', async () => new Response('', { status: 429 })],
    ['a web page instead of data', async () => new Response('<html>')],
    ['no connection', async () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('reports %s', async (_, reply) => {
    vi.stubGlobal('fetch', vi.fn(reply))
    await expect(askYouTube('jNQXAC9IVRw', '2.1')).rejects.toBeInstanceOf(LookupError)
  })
})
