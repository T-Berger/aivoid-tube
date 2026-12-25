import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ShortsPlayer, skipLimit } from '../src/page/player'

/** A feed that moves on when Next is pressed, unless it is still loading. */
function setup(feed: string[]) {
  let at = 0
  let loading = false
  const next = vi.fn(() => {
    if (!loading) at = Math.min(at + 1, feed.length - 1)
  })
  const say = vi.fn<(message: string, action?: { label: string; run: () => void }) => void>()
  const player = new ShortsPlayer({
    decide: (id) => (id.startsWith('ai') ? { act: 'blur', reason: 'ai' } : { act: 'show' }),
    playing: () => feed[at]!,
    next,
    say,
  })
  /** YouTube's page changes many times, so updates repeat until nothing moves. */
  const settle = () => {
    for (let i = 0; i < feed.length * 2; i++) player.update(feed[at]!, true)
    return feed[at]
  }
  return {
    player,
    next,
    say,
    settle,
    goTo: (i: number) => (at = i),
    load: (on: boolean) => (loading = on),
  }
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('skips a filtered Short once and lets the viewer go back to it', () => {
  const { next, settle, goTo } = setup(['ai1', 'plain'])
  expect(settle()).toBe('plain')
  goTo(0)
  expect(settle()).toBe('ai1')
  vi.advanceTimersByTime(20_000)
  expect(next).toHaveBeenCalledTimes(1)
})

it('tries again while the player ignores the button', () => {
  const { next, settle, load } = setup(['ai1', 'plain'])
  load(true)
  expect(settle()).toBe('ai1')
  vi.advanceTimersByTime(2500)
  load(false)
  vi.advanceTimersByTime(1000)
  expect(settle()).toBe('plain')
  expect(next).toHaveBeenCalledTimes(4)
  vi.advanceTimersByTime(20_000)
  expect(settle()).toBe('plain')
  expect(next).toHaveBeenCalledTimes(4)
})

it('gives up on the last Short instead of pressing forever', () => {
  const { next, settle } = setup(['ai1'])
  settle()
  vi.advanceTimersByTime(60_000)
  expect(next.mock.calls.length).toBeLessThanOrEqual(10)
})

it('stops after several in a row and continues when asked', () => {
  const ai = Array.from({ length: 8 }, (_, i) => 'ai' + i)
  const { next, say, settle } = setup([...ai, 'plain'])
  expect(settle()).toBe('ai' + skipLimit)
  expect(next).toHaveBeenCalledTimes(skipLimit)
  expect(say).toHaveBeenCalledTimes(1)
  say.mock.calls[0]![1]!.run()
  expect(settle()).toBe('plain')
})

it('starts counting again after a Short that plays', () => {
  const { say, settle, goTo } = setup(['ai0', 'ai1', 'ai2', 'plain', 'ai4', 'ai5', 'ai6', 'plain2'])
  expect(settle()).toBe('plain')
  goTo(4)
  expect(settle()).toBe('plain2')
  expect(say).not.toHaveBeenCalled()
})
