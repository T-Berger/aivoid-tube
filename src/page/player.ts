import type { Decision } from '@/lib/decide'

export const skipLimit = 5
/** YouTube ignores its Next button while the player loads, so a skip is tried again. */
const retryMs = 1000
const mostTries = 10

type Options = {
  decide: (id: string) => Decision
  /** The Short in the address bar right now. */
  playing: () => string | null
  next: () => void
  say: (message: string, action?: { label: string; run: () => void }) => void
}

/** Skips filtered Shorts, but only once each, and never more than a few in a row. */
export class ShortsPlayer {
  private current: string | null = null
  private skipping: string | null = null
  private passed = new Set<string>()
  private streak = 0
  private stopped = false
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(private options: Options) {}

  /** Call whenever the address or a decision may have changed. */
  update(id: string | null, answered: boolean) {
    if (id !== this.current) {
      if (this.skipping) this.finishSkip(this.skipping)
      this.current = id
      if (!id) this.reset()
    }
    // A Short the viewer goes back to has already been passed, so it plays.
    if (!id || this.skipping || this.stopped || this.passed.has(id)) return
    if (this.options.decide(id).act === 'show') {
      if (answered) this.streak = 0
      return
    }
    if (this.streak >= skipLimit) {
      this.stopped = true
      this.options.say(skipLimit + ' filtered Shorts in a row. Skipping has stopped.', {
        label: 'Keep skipping',
        run: () => {
          this.reset()
          this.update(this.current, true)
        },
      })
      return
    }
    this.skipping = id
    this.skip(id, mostTries)
  }

  close() {
    clearTimeout(this.timer)
    this.skipping = null
  }

  private skip(id: string, tries: number) {
    if (this.skipping !== id || this.options.playing() !== id) return
    // The viewer may have allowed the channel or turned the filter off in the meantime.
    if (tries === 0 || this.options.decide(id).act === 'show') return this.finishSkip(id)
    this.options.next()
    this.timer = setTimeout(() => this.skip(id, tries - 1), retryMs)
  }

  private finishSkip(id: string) {
    clearTimeout(this.timer)
    this.skipping = null
    this.passed.add(id)
    this.streak += 1
  }

  private reset() {
    this.streak = 0
    this.stopped = false
  }
}
