import type { Answer, Channel } from './youtube'

export type Mode = 'blur' | 'hide'
export type Settings = { hideShorts: boolean; filterAi: boolean; mode: Mode }
export type Rules = {
  blocked: Channel[]
  allowed: Channel[]
  videos: { id: string; title: string }[]
}
export type Reason = 'ai' | 'channel' | 'video'
export type Decision = { act: 'show' } | { act: Mode; reason: Reason }

const show: Decision = { act: 'show' }

/** `link` is the channel ID or handle found on the card, if the card names one. */
export type Seen = { id: string; link: string | null }

function names(list: Channel[], seen: Seen, answer: Answer | undefined) {
  const id = answer?.channel?.id ?? (seen.link?.startsWith('UC') ? seen.link : undefined)
  // Handles can change hands, so they only count until the channel ID is known.
  return list.some((rule) =>
    id ? rule.id === id : rule.handle !== '' && rule.handle === seen.link,
  )
}

export function decide(
  seen: Seen,
  settings: Settings,
  rules: Rules,
  answer: Answer | undefined,
): Decision {
  // The most specific rule wins: this video, then this channel, then YouTube's label.
  if (rules.videos.some((video) => video.id === seen.id)) return { act: 'hide', reason: 'video' }
  if (names(rules.allowed, seen, answer)) return show
  if (names(rules.blocked, seen, answer)) return { act: 'hide', reason: 'channel' }
  if (settings.filterAi && answer && answer.label !== 'none') {
    return { act: settings.mode, reason: 'ai' }
  }
  return show
}

/** Whether asking YouTube could change what happens to this video. */
export function needsAnswer(
  seen: Seen,
  settings: Settings,
  rules: Rules,
  answer: Answer | undefined,
) {
  if (!settings.filterAi || answer) return false
  return !names(rules.allowed, seen, answer) && decide(seen, settings, rules, answer).act === 'show'
}
