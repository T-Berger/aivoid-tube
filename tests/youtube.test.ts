import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { channelIn, normalPlayer, readAnswer, videoIn } from '../src/lib/youtube'

const sample = (name: string) =>
  JSON.parse(readFileSync(new URL(`samples/${name}.json`, import.meta.url), 'utf8'))

describe('reading the AI label', () => {
  it.each([
    ['badge', 'badge'],
    ['badge-german', 'badge'],
    ['description', 'description'],
    ['dubbed', 'none'],
    ['ordinary', 'none'],
  ])('%s is read as %s', (name, label) => {
    expect(readAnswer(sample(name))?.label).toBe(label)
  })

  it('names the channel by ID and handle', () => {
    expect(readAnswer(sample('badge'))?.channel).toEqual({
      id: 'UCsample0000000000000001',
      handle: '@sample1',
      name: 'Sample Channel 1',
    })
  })

  it('goes by the heading, not by other words in the section', () => {
    const reply = sample('description')
    const section =
      reply.engagementPanels[0].engagementPanelSectionListRenderer.content
        .structuredDescriptionContentRenderer.items[0].howThisWasMadeSectionViewModel
    section.bodyHeader.content = 'Captured with a camera'
    expect(readAnswer(reply)?.label).toBe('none')
  })

  it.each([null, {}, { contents: {} }, 'text', { error: { code: 400 } }])(
    'does not guess from an unexpected reply',
    (reply) => expect(readAnswer(reply)).toBeNull(),
  )
})

describe('links', () => {
  it.each([
    ['/watch?v=jNQXAC9IVRw', { id: 'jNQXAC9IVRw', short: false }],
    ['/watch?v=jNQXAC9IVRw&pp=abc', { id: 'jNQXAC9IVRw', short: false }],
    ['/shorts/yxT3QUeCyqU', { id: 'yxT3QUeCyqU', short: true }],
    ['/watch?v=jNQXAC9IVRw&list=RDjNQXAC9IVRw', null],
    ['/@someone/shorts', null],
    ['https://example.com/watch?v=jNQXAC9IVRw', null],
    ['', null],
  ])('%s', (href, video) => expect(videoIn(href)).toEqual(video))

  it('reads channel IDs and handles', () => {
    expect(channelIn('/channel/UCsample0000000000000001/videos')).toBe('UCsample0000000000000001')
    expect(channelIn('/@DIYMontreal')).toBe('@diymontreal')
    expect(channelIn('/@J%C3%BCrgen')).toBe('@jürgen')
    expect(channelIn('/feed/subscriptions')).toBeNull()
  })

  it('opens Shorts in the normal player and leaves channel tabs alone', () => {
    expect(normalPlayer('/shorts/yxT3QUeCyqU')).toBe('/watch?v=yxT3QUeCyqU')
    expect(normalPlayer('/shorts/')).toBe('/')
    expect(normalPlayer('/@someone/shorts')).toBeNull()
    expect(normalPlayer('/watch')).toBeNull()
  })
})
