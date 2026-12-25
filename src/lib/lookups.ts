import { readAnswer, type Answer } from './youtube'

export const limits = {
  atOnce: 3,
  perMinute: 60,
  pauseMs: 15 * 60_000,
  timeoutMs: 10_000,
  /** This many unreadable replies in a row suggests YouTube changed its format. */
  unreadable: 5,
}

/** YouTube refused, was unreachable, or answered with something unexpected. */
export class LookupError extends Error {}

/** Ask YouTube about one video without cookies, using the request its own watch page makes. */
export async function askYouTube(id: string, clientVersion: string): Promise<Answer | null> {
  let reply: unknown
  try {
    const response = await fetch('/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion, hl: 'en', gl: 'US' } },
        videoId: id,
      }),
      signal: AbortSignal.timeout(limits.timeoutMs),
    })
    if (!response.ok) throw new LookupError('YouTube answered ' + response.status)
    reply = await response.json()
  } catch (error) {
    throw error instanceof LookupError ? error : new LookupError(String(error))
  }
  return readAnswer(reply)
}

type Options = {
  ask: (id: string) => Promise<Answer | null>
  onAnswer: (id: string, answer: Answer) => void
  onPause: (until: number) => void
}

/** A short queue that never asks twice, stays within the limits and stops at the first refusal. */
export class Lookups {
  private waiting = new Set<string>()
  private running = new Set<string>()
  private skipped = new Set<string>()
  private started: number[] = []
  private unreadable = 0
  private pausedUntil = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private closed = false
  /** Leaving a page cancels its requests. That says nothing about YouTube, so it is not a failure. */
  away = false

  constructor(private options: Options) {}

  get pending() {
    return this.waiting.size + this.running.size
  }

  get paused() {
    return Date.now() < this.pausedUntil
  }

  /** `next` puts the video at the front, for the Short that is playing. */
  want(id: string, next = false) {
    if (this.closed || this.away || this.paused) return
    if (this.running.has(id) || this.skipped.has(id)) return
    if (next) this.waiting = new Set([id, ...this.waiting])
    else this.waiting.add(id)
    this.run()
  }

  drop(id: string) {
    this.waiting.delete(id)
  }

  clear() {
    this.waiting.clear()
  }

  pause(until: number) {
    this.pausedUntil = until
    if (this.paused) this.clear()
    else this.unreadable = 0
  }

  close() {
    this.closed = true
    this.clear()
    clearTimeout(this.timer)
  }

  private run() {
    clearTimeout(this.timer)
    const now = Date.now()
    this.started = this.started.filter((time) => now - time < 60_000)
    while (this.running.size < limits.atOnce && this.started.length < limits.perMinute) {
      const id = this.waiting.values().next().value
      if (id === undefined) return
      this.waiting.delete(id)
      this.started.push(now)
      void this.start(id)
    }
    if (this.waiting.size && this.started.length >= limits.perMinute) {
      this.timer = setTimeout(() => this.run(), 60_000 - (now - this.started[0]!))
    }
  }

  private async start(id: string) {
    this.running.add(id)
    try {
      const answer = await this.options.ask(id)
      if (this.closed) return
      if (answer) {
        this.unreadable = 0
        this.options.onAnswer(id, answer)
      } else {
        this.skipped.add(id)
        this.unreadable += 1
        if (this.unreadable >= limits.unreadable) throw new LookupError('Unreadable replies')
      }
    } catch {
      if (this.closed || this.paused || this.away) return
      this.pause(Date.now() + limits.pauseMs)
      this.options.onPause(this.pausedUntil)
    } finally {
      this.running.delete(id)
      if (!this.closed) this.run()
    }
  }
}
