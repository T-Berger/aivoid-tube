import { describe, expect, it } from 'vitest'

import { decide, needsAnswer, type Rules, type Settings } from '../src/lib/decide'
import type { Answer, Channel } from '../src/lib/youtube'

const channel: Channel = { id: 'UCsample0000000000000001', handle: '@one', name: 'One' }
const other: Channel = { id: 'UCsample0000000000000002', handle: '@one', name: 'Two' }
const on: Settings = { hideShorts: true, filterAi: true, mode: 'blur' }
const none: Rules = { blocked: [], allowed: [], videos: [] }
const ai: Answer = { label: 'badge', channel }
const plain: Answer = { label: 'none', channel }
const card = { id: 'video000001', link: null }

describe('what happens to a video', () => {
  it('follows the AI label only while the filter is on', () => {
    expect(decide(card, on, none, ai)).toEqual({ act: 'blur', reason: 'ai' })
    expect(decide(card, { ...on, mode: 'hide' }, none, ai)).toEqual({ act: 'hide', reason: 'ai' })
    expect(decide(card, { ...on, filterAi: false }, none, ai).act).toBe('show')
  })

  it('shows videos that are unlabelled or not checked', () => {
    expect(decide(card, on, none, plain).act).toBe('show')
    expect(decide(card, on, none, undefined).act).toBe('show')
  })

  it('lets an allowed channel win over the label', () => {
    expect(decide(card, on, { ...none, allowed: [channel] }, ai).act).toBe('show')
  })

  it('hides blocked channels and single videos, even from an allowed channel', () => {
    expect(decide(card, on, { ...none, blocked: [channel] }, plain)).toEqual({
      act: 'hide',
      reason: 'channel',
    })
    const rules = { ...none, allowed: [channel], videos: [{ id: card.id, title: '' }] }
    expect(decide(card, on, rules, plain)).toEqual({ act: 'hide', reason: 'video' })
  })

  it('keeps a rule when the channel changes its handle', () => {
    const renamed = { label: 'none', channel: { ...channel, handle: '@new' } } as const
    const seen = { ...card, link: '@new' }
    expect(decide(seen, on, { ...none, blocked: [channel] }, renamed).act).toBe('hide')
  })

  it('does not punish a different channel that took over a handle', () => {
    const seen = { ...card, link: '@one' }
    const rules = { ...none, blocked: [channel] }
    expect(decide(seen, on, rules, undefined).act).toBe('hide')
    expect(decide(seen, on, rules, { label: 'none', channel: other }).act).toBe('show')
  })

  it('never matches a rule without a handle to a card without a channel', () => {
    const rules = { ...none, blocked: [{ ...channel, handle: '' }] }
    expect(decide(card, on, rules, undefined).act).toBe('show')
  })
})

describe('when to ask YouTube', () => {
  const seen = { ...card, link: '@one' }
  it('asks only if the answer could matter', () => {
    expect(needsAnswer(seen, on, none, undefined)).toBe(true)
    expect(needsAnswer(seen, { ...on, filterAi: false }, none, undefined)).toBe(false)
    expect(needsAnswer(seen, on, none, plain)).toBe(false)
    expect(needsAnswer(seen, on, { ...none, allowed: [channel] }, undefined)).toBe(false)
    expect(needsAnswer(seen, on, { ...none, blocked: [channel] }, undefined)).toBe(false)
  })
})
