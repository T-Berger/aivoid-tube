import { decide, needsAnswer, type Decision, type Rules, type Settings } from '@/lib/decide'
import { askYouTube, Lookups } from '@/lib/lookups'
import type { Summary } from '@/lib/summary'
import { normalPlayer, videoIn, type Answer, type Channel } from '@/lib/youtube'
import * as store from '@/platform/storage'

import {
  allCards,
  cardAround,
  countShorts,
  onCurrentPage,
  readCard,
  titleOf,
  videoLink,
  type Card,
} from './cards'
import { element } from './element'
import { Overlay, type Choice } from './overlay'
import { ShortsPlayer } from './player'

const reasons = { ai: 'YouTube says: made with AI', channel: 'Blocked channel', video: 'Hidden' }
const shortsSwitch = 'data-asf-shorts'

/** YouTube's own client version, so lookups look like the page's own requests. */
function clientVersion() {
  for (const script of document.scripts) {
    const found = /"INNERTUBE_CLIENT_VERSION":"([\d.]+)"/.exec(script.textContent ?? '')?.[1]
    if (found) return found
  }
  return '2.20261222.00.00'
}

export class Filter {
  private cards = new Map<HTMLElement, Card>()
  private onScreen = new Set<HTMLElement>()
  private answers = new Map<string, Answer>()
  /** Videos whose saved answer has been looked for on this device. */
  private checked = new Set<string>()
  private revealed = new Set<string>()
  private scanTimer: ReturnType<typeof setTimeout> | undefined
  private version = ''
  private leaving = false
  private stop = new AbortController()

  private lookups = new Lookups({
    ask: (id) => askYouTube(id, (this.version ||= clientVersion())),
    onAnswer: (id, answer) => {
      this.answers.set(id, answer)
      store.saveAnswer(id, answer).catch(() => {})
      this.applyAll()
    },
    onPause: (until) => void store.pausedUntil.setValue(until).catch(() => {}),
  })

  private seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const card = target as HTMLElement
      if (isIntersecting) this.onScreen.add(card)
      else {
        this.onScreen.delete(card)
        const id = this.cards.get(card)?.id
        if (id) this.lookups.drop(id)
      }
    }
    this.askAboutVisible()
  })

  private changes = new MutationObserver(() => this.scanSoon())

  private overlay = new Overlay(
    (target) => {
      const card = cardAround(target)
      return card && this.cards.has(card) && !card.dataset.asf ? card : null
    },
    (card) => videoLink(card) ?? card,
    (card) => this.choices(card),
    (choice, card) => void this.choose(choice, card),
  )

  private player = new ShortsPlayer({
    decide: (id) => this.decideFor({ id, link: null, short: true }),
    playing: () => videoIn(location.pathname)?.id ?? null,
    next: () => document.querySelector<HTMLElement>('#navigation-button-down button')?.click(),
    say: (message, action) => this.overlay.say(message, action, 20_000),
  })

  constructor(
    private settings: Settings,
    private rules: Rules,
    pausedUntil: number,
  ) {
    this.lookups.pause(pausedUntil)
    this.showSwitches()
    this.checkAddress()
    const { signal } = this.stop
    this.changes.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'hidden'],
    })
    document.addEventListener('yt-navigate-finish', () => this.scanSoon(), { signal })
    document.addEventListener('visibilitychange', () => this.askAboutVisible(), { signal })
    window.addEventListener(
      'pagehide',
      () => {
        this.lookups.away = true
        this.lookups.clear()
      },
      { signal },
    )
    window.addEventListener(
      'pageshow',
      () => {
        this.lookups.away = false
        this.leaving = false
        this.scanSoon()
      },
      { signal },
    )
    window.addEventListener('click', (event) => this.openShortNormally(event), {
      signal,
      capture: true,
    })
    this.scanSoon()
  }

  use(change: { settings?: Settings; rules?: Rules; pausedUntil?: number }) {
    if (change.settings) this.settings = change.settings
    if (change.rules) this.rules = change.rules
    if (change.pausedUntil !== undefined) this.lookups.pause(change.pausedUntil)
    if (!this.settings.filterAi) this.lookups.clear()
    this.showSwitches()
    this.checkAddress()
    this.applyAll()
    this.askAboutVisible()
  }

  summary(): Summary {
    const found = { ai: new Set<string>(), channel: new Set<string>(), video: new Set<string>() }
    for (const [element, card] of this.cards) {
      if (!element.isConnected || !onCurrentPage(element)) continue
      if (card.short && this.settings.hideShorts) continue
      const decision = this.decideFor(card)
      if (decision.act !== 'show') found[decision.reason].add(card.id)
    }
    return {
      shorts: this.settings.hideShorts ? countShorts() : 0,
      ai: found.ai.size,
      rules: found.channel.size + found.video.size,
      checking: this.lookups.pending,
    }
  }

  /** Put the page back as it was. */
  close() {
    this.stop.abort()
    clearTimeout(this.scanTimer)
    this.changes.disconnect()
    this.seen.disconnect()
    this.lookups.close()
    this.player.close()
    this.overlay.close()
    for (const card of this.cards.keys()) this.uncover(card)
    document.documentElement.removeAttribute(shortsSwitch)
  }

  private showSwitches() {
    document.documentElement.toggleAttribute(shortsSwitch, this.settings.hideShorts)
  }

  /* Addresses */

  private openShortNormally(event: MouseEvent) {
    if (!this.settings.hideShorts || event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = event
      .composedPath()
      .find((target): target is HTMLAnchorElement => target instanceof HTMLAnchorElement)
    const address = link && normalPlayer(link.getAttribute('href') ?? '')
    if (!address) return
    event.preventDefault()
    event.stopImmediatePropagation()
    location.assign(address)
  }

  private checkAddress() {
    const address = this.settings.hideShorts ? normalPlayer(location.pathname) : null
    if (address) {
      // If YouTube ever sends the normal player back here, stop instead of looping.
      if (this.leaving || document.referrer === location.href) return
      this.leaving = true
      location.replace(address)
      return
    }
    const video = videoIn(location.pathname)
    const id = video?.short ? video.id : null
    this.player.update(id, id !== null && this.answers.has(id))
    if (id) void this.askAboutShort(id)
  }

  private async askAboutShort(id: string) {
    await this.loadSaved([id])
    const card = { id, link: null, short: true }
    if (this.answers.has(id)) this.player.update(id, true)
    else if (document.visibilityState === 'visible' && this.needs(card)) this.lookups.want(id, true)
  }

  /* Cards */

  private scanSoon() {
    this.scanTimer ??= setTimeout(() => {
      this.scanTimer = undefined
      this.scan()
    }, 100)
  }

  private scan() {
    this.checkAddress()
    if (this.leaving) return
    for (const card of this.cards.keys()) if (!card.isConnected) this.forget(card)
    const unread: string[] = []
    for (const element of allCards()) {
      const card = readCard(element)
      const before = this.cards.get(element)
      if (before && before.id !== card?.id) this.forget(element)
      if (!card) continue
      this.cards.set(element, card)
      if (before?.id !== card.id) this.seen.observe(element)
      if (!this.checked.has(card.id)) unread.push(card.id)
      this.apply(element, card)
    }
    if (unread.length) void this.loadSaved(unread).then(() => this.applyAll())
    this.askAboutVisible()
    this.overlay.findPointer()
  }

  private forget(element: HTMLElement) {
    this.uncover(element)
    this.seen.unobserve(element)
    this.onScreen.delete(element)
    this.cards.delete(element)
  }

  private async loadSaved(ids: string[]) {
    const unread = ids.filter((id) => !this.checked.has(id))
    if (!unread.length) return
    try {
      for (const [id, answer] of await store.savedAnswers(unread)) this.answers.set(id, answer)
    } catch {
      // Without saved answers, the next step asks YouTube again.
    }
    for (const id of unread) this.checked.add(id)
  }

  private needs(card: Card) {
    return needsAnswer(card, this.settings, this.rules, this.answers.get(card.id))
  }

  private askAboutVisible() {
    if (document.visibilityState !== 'visible' || !this.settings.filterAi) {
      this.lookups.clear()
      return
    }
    for (const element of this.onScreen) {
      const card = this.cards.get(element)
      if (card && this.checked.has(card.id) && this.needs(card)) this.lookups.want(card.id)
    }
  }

  private decideFor(card: Card): Decision {
    if (this.revealed.has(card.id)) return { act: 'show' }
    return decide(card, this.settings, this.rules, this.answers.get(card.id))
  }

  private applyAll() {
    for (const [element, card] of this.cards) this.apply(element, card)
    this.checkAddress()
    this.askAboutVisible()
  }

  private apply(element: HTMLElement, card: Card) {
    const decision = this.decideFor(card)
    if (decision.act === 'show') return this.uncover(element)
    if (element.dataset.asf !== decision.act) this.uncover(element)
    element.dataset.asf = decision.act
    if (decision.act === 'blur' && !element.querySelector(':scope > .asf-cover')) {
      element.append(this.cover(card, reasons[decision.reason]))
    }
  }

  private uncover(element: HTMLElement) {
    if (!element.dataset.asf) return
    delete element.dataset.asf
    element.querySelector(':scope > .asf-cover')?.remove()
  }

  private cover(card: Card, reason: string) {
    const button = element('button', { type: 'button', textContent: 'Show' })
    const cover = element(
      'div',
      { className: 'asf-cover' },
      element('span', { textContent: reason }),
      button,
    )
    cover.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.target !== button) return
      this.revealed.add(card.id)
      this.applyAll()
    })
    return cover
  }

  /* Rules */

  private channelRule(card: Card): 'blocked' | 'allowed' | null {
    const answer = this.answers.get(card.id)
    const only = (kind: 'blocked' | 'allowed') =>
      decide(
        card,
        { hideShorts: false, filterAi: false, mode: 'hide' },
        { blocked: this.rules[kind], allowed: [], videos: [] },
        answer,
      ).act !== 'show'
    return only('allowed') ? 'allowed' : only('blocked') ? 'blocked' : null
  }

  private choices(element: HTMLElement): { label: string; choice: Choice }[] {
    const card = this.cards.get(element)
    const allowed = card && this.channelRule(card) === 'allowed'
    return [
      { label: 'Block channel', choice: 'blocked' },
      { label: 'Hide this video', choice: 'videos' },
      ...(allowed ? [] : [{ label: 'Always allow channel', choice: 'allowed' } as const]),
    ]
  }

  /** The viewer asked about this one video, so a lookup is fine even with the AI filter off. */
  private async channelOf(id: string): Promise<Channel | null> {
    const known = this.answers.get(id)?.channel
    if (known || this.lookups.paused) return known ?? null
    const answer = await askYouTube(id, (this.version ||= clientVersion())).catch(() => null)
    if (!answer) return null
    this.answers.set(id, answer)
    store.saveAnswer(id, answer).catch(() => {})
    return answer.channel
  }

  private async choose(choice: Choice, element: HTMLElement) {
    const card = this.cards.get(element)
    if (!card) return
    try {
      if (choice === 'videos') {
        await store.addRule({ kind: 'videos', video: { id: card.id, title: titleOf(element) } })
        this.overlay.say('Video hidden.', {
          label: 'Undo',
          run: () => void store.removeRule('videos', card.id).catch(() => this.failed()),
        })
        return
      }
      const channel = await this.channelOf(card.id)
      if (!channel) {
        this.overlay.say('YouTube did not name the channel. Try again in a few minutes.')
        return
      }
      const before = this.channelRule(card)
      await store.addRule({ kind: choice, channel })
      this.overlay.say((choice === 'blocked' ? 'Blocked ' : 'Always allowing ') + channel.name, {
        label: 'Undo',
        run: () => {
          const undo =
            before && before !== choice
              ? store.addRule({ kind: before, channel })
              : store.removeRule(choice, channel.id)
          undo.catch(() => this.failed())
        },
      })
    } catch {
      this.failed()
    }
  }

  private failed() {
    this.overlay.say('That could not be saved. Reload the page and try again.')
  }
}
