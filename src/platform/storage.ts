import { storage } from '@wxt-dev/storage'

import type { Rules, Settings } from '@/lib/decide'
import type { Answer, Channel, Label } from '@/lib/youtube'

const day = 24 * 60 * 60_000

export const settings = storage.defineItem<Settings>('local:settings', {
  fallback: { hideShorts: true, filterAi: false, mode: 'blur' },
  version: 1,
})
/** Set once the viewer has read what the AI filter sends to YouTube. */
export const explained = storage.defineItem<boolean>('local:explained', {
  fallback: false,
  version: 1,
})
export const rules = storage.defineItem<Rules>('local:rules', {
  fallback: { blocked: [], allowed: [], videos: [] },
  version: 1,
})
/** Lookups wait until this time after YouTube refuses one. Shared by all tabs. */
export const pausedUntil = storage.defineItem<number>('local:pausedUntil', {
  fallback: 0,
  version: 1,
})
const tidied = storage.defineItem<number>('local:tidied', { fallback: 0, version: 1 })

let queue: Promise<unknown> = Promise.resolve()
/** Apply changes one after another so quick clicks cannot overwrite each other. */
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work)
  queue = result.catch(() => {})
  return result
}

export const changeSettings = (change: Partial<Settings>) =>
  inOrder(async () => settings.setValue({ ...(await settings.getValue()), ...change }))

const without = (list: Channel[], id: string) => list.filter((channel) => channel.id !== id)

export type Rule =
  | { kind: 'blocked' | 'allowed'; channel: Channel }
  | { kind: 'videos'; video: { id: string; title: string } }

/** A channel has one rule at a time, so blocking replaces allowing and the other way round. */
export const addRule = (rule: Rule) =>
  inOrder(async () => {
    const now = await rules.getValue()
    if (rule.kind === 'videos') {
      const others = now.videos.filter((video) => video.id !== rule.video.id)
      return rules.setValue({ ...now, videos: [rule.video, ...others] })
    }
    const blocked = without(now.blocked, rule.channel.id)
    const allowed = without(now.allowed, rule.channel.id)
    return rules.setValue({
      ...now,
      blocked: rule.kind === 'blocked' ? [rule.channel, ...blocked] : blocked,
      allowed: rule.kind === 'allowed' ? [rule.channel, ...allowed] : allowed,
    })
  })

export const removeRule = (kind: keyof Rules, id: string) =>
  inOrder(async () => {
    const now = await rules.getValue()
    return rules.setValue({ ...now, [kind]: now[kind].filter((item) => item.id !== id) })
  })

/* Saved answers. Each video has its own key, so two tabs never overwrite each other. */

type Saved = { label: Label; channel: Channel | null; time: number }
const prefix = 'answer:'
const keep = { none: 7 * day, badge: 30 * day, description: 30 * day }
const mostAnswers = 5000

const fresh = (saved: Saved | undefined, now: number) =>
  saved !== undefined && now - saved.time < (keep[saved.label] ?? 0)

export async function savedAnswers(ids: string[]): Promise<Map<string, Answer>> {
  const found = await chrome.storage.local.get<Record<string, Saved>>(ids.map((id) => prefix + id))
  const now = Date.now()
  return new Map(
    ids.flatMap((id) => {
      const saved = found[prefix + id]
      if (!saved || !fresh(saved, now)) return []
      return [[id, { label: saved.label, channel: saved.channel }] as const]
    }),
  )
}

export const saveAnswer = (id: string, answer: Answer) =>
  chrome.storage.local.set({ [prefix + id]: { ...answer, time: Date.now() } satisfies Saved })

async function allAnswers() {
  const everything = await chrome.storage.local.get<Record<string, Saved>>(null)
  return Object.entries(everything).filter(([key]) => key.startsWith(prefix))
}

export const countAnswers = async () => (await allAnswers()).length

export const clearAnswers = async () =>
  chrome.storage.local.remove((await allAnswers()).map(([key]) => key))

/** Once a day, drop answers that are out of date or beyond the limit. */
export async function tidyAnswers() {
  const now = Date.now()
  if (now - (await tidied.getValue()) < day) return
  await tidied.setValue(now)
  const byAge = (await allAnswers()).toSorted(([, a], [, b]) => b.time - a.time)
  const old = byAge.filter(([, saved], index) => index >= mostAnswers || !fresh(saved, now))
  if (old.length) await chrome.storage.local.remove(old.map(([key]) => key))
}
