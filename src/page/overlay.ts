import { element } from './element'

export type Choice = 'blocked' | 'allowed' | 'videos'
type Action = { label: string; run: () => void }

const css = `
  :host { all: initial; }
  * { box-sizing: border-box; font: 500 13px/1.4 Roboto, system-ui, sans-serif; }
  button { cursor: pointer; border: 0; color: inherit; }
  button:focus-visible { outline: 2px solid #afa7ff; outline-offset: 2px; }
  .open { position: fixed; width: 32px; height: 32px; padding: 6px; border-radius: 8px;
    background: rgb(15 15 15 / .82); color: #fff; }
  .open:hover { background: #5146df; }
  .open svg { display: block; width: 20px; height: 20px; }
  .menu { position: fixed; min-width: 196px; padding: 6px; border-radius: 12px;
    background: #212235; color: #f5f5ff; box-shadow: 0 8px 28px rgb(0 0 0 / .4); }
  .menu button { display: block; width: 100%; padding: 9px 12px; border-radius: 8px;
    background: none; text-align: left; }
  .menu button:hover, .menu button:focus-visible { background: #363950; }
  .notice { position: fixed; left: 24px; bottom: 24px; display: flex; gap: 16px;
    align-items: center; max-width: min(440px, calc(100vw - 48px)); padding: 12px 16px;
    border-radius: 12px; background: #212235; color: #f5f5ff;
    box-shadow: 0 8px 28px rgb(0 0 0 / .4); }
  .notice button { padding: 6px 10px; border-radius: 8px; background: #afa7ff; color: #191539;
    white-space: nowrap; }
  [hidden] { display: none !important; }
`

function icon() {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', 'M4 6h16M7 12h10M10 18h4')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', '2')
  path.setAttribute('stroke-linecap', 'round')
  svg.append(path)
  return svg
}

/**
 * One filter button that follows the pointer from card to card, its menu, and a short notice.
 * It lives outside YouTube's own elements, so cards stay untouched.
 */
export class Overlay {
  private host = element('div', { id: 'asf-overlay' })
  private open = element('button', { className: 'open', hidden: true, title: 'Filter options' })
  private menu = element('div', { className: 'menu', hidden: true })
  private notice = element('div', { className: 'notice', hidden: true })
  private card: HTMLElement | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private stop = new AbortController()

  constructor(
    private find: (target: Element) => HTMLElement | null,
    private anchor: (card: HTMLElement) => Element,
    private choices: (card: HTMLElement) => { label: string; choice: Choice }[],
    private choose: (choice: Choice, card: HTMLElement) => void,
  ) {
    const root = this.host.attachShadow({ mode: 'open' })
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [sheet]
    this.host.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483646'
    this.open.append(icon())
    this.open.setAttribute('aria-label', 'Filter options for this video')
    this.open.setAttribute('aria-haspopup', 'menu')
    this.menu.setAttribute('role', 'menu')
    this.notice.setAttribute('role', 'status')
    root.append(this.open, this.menu, this.notice)

    const { signal } = this.stop
    this.open.addEventListener('click', () => this.toggleMenu(), { signal })
    document.addEventListener('pointerover', (event) => this.follow(event), {
      signal,
      passive: true,
    })
    document.addEventListener('focusin', (event) => this.follow(event), { signal })
    document.addEventListener('scroll', () => this.leave(), {
      signal,
      passive: true,
      capture: true,
    })
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || this.menu.hidden) return
        event.stopPropagation()
        this.menu.hidden = true
        this.open.focus()
      },
      { signal, capture: true },
    )
    document.addEventListener(
      'pointerdown',
      (event) => {
        if (!event.composedPath().includes(this.host)) this.menu.hidden = true
      },
      { signal, capture: true },
    )
  }

  /** YouTube builds its page late, so attach on first use and again if it is removed. */
  private attach() {
    if (!this.host.isConnected) document.documentElement.append(this.host)
  }

  private follow(event: Event) {
    if (event.composedPath().includes(this.host) || !this.menu.hidden) return
    const card = event.target instanceof Element ? this.find(event.target) : null
    if (card) return this.place(card)
    // YouTube's hover preview covers the card without being part of it.
    if (this.card && event instanceof PointerEvent) {
      const box = this.card.getBoundingClientRect()
      const { clientX: x, clientY: y } = event
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return
    }
    this.leave()
  }

  /** The pointer may already rest on a card that has only just been read. */
  findPointer() {
    if (this.card) return
    const target = [...document.querySelectorAll(':hover')].at(-1)
    const card = target && this.find(target)
    if (card) this.place(card)
  }

  private place(card: HTMLElement) {
    this.attach()
    this.card = card
    const box = this.anchor(card).getBoundingClientRect()
    this.open.style.left = box.left + 8 + 'px'
    this.open.style.top = box.top + 8 + 'px'
    this.open.hidden = false
  }

  leave() {
    this.open.hidden = true
    this.menu.hidden = true
    this.card = null
  }

  private toggleMenu() {
    const card = this.card
    if (!card) return
    if (!this.menu.hidden) {
      this.menu.hidden = true
      return
    }
    this.menu.replaceChildren(
      ...this.choices(card).map(({ label, choice }) => {
        const button = element('button', { textContent: label })
        button.setAttribute('role', 'menuitem')
        button.addEventListener('click', () => {
          this.leave()
          this.choose(choice, card)
        })
        return button
      }),
    )
    this.menu.hidden = false
    const box = this.open.getBoundingClientRect()
    const size = this.menu.getBoundingClientRect()
    this.menu.style.left = Math.min(box.left, innerWidth - size.width - 8) + 'px'
    this.menu.style.top =
      (box.bottom + 4 + size.height > innerHeight ? box.top - size.height - 4 : box.bottom + 4) +
      'px'
    this.menu.querySelector('button')?.focus()
  }

  say(message: string, action?: Action, forMs = 7000) {
    this.attach()
    clearTimeout(this.timer)
    this.notice.replaceChildren(element('span', { textContent: message }))
    if (action) {
      const button = element('button', { textContent: action.label })
      button.addEventListener('click', () => {
        this.notice.hidden = true
        action.run()
      })
      this.notice.append(button)
    }
    this.notice.hidden = false
    this.timer = setTimeout(() => (this.notice.hidden = true), forMs)
  }

  close() {
    this.stop.abort()
    clearTimeout(this.timer)
    this.host.remove()
  }
}
