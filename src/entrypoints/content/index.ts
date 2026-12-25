import { defineContentScript } from 'wxt/utils/define-content-script'

import { isSummaryRequest } from '@/lib/summary'
import { Filter } from '@/page/filter'
import * as store from '@/platform/storage'

import product from '../../../starter.config.json'
import './style.css'

export default defineContentScript({
  matches: [product.site + '/*'],
  runAt: 'document_start',
  async main(ctx) {
    const [settings, rules, pausedUntil] = await Promise.all([
      store.settings.getValue(),
      store.rules.getValue(),
      store.pausedUntil.getValue(),
    ])
    if (ctx.isInvalid) return
    const filter = new Filter(settings, rules, pausedUntil)

    const answer = (message: unknown, _: unknown, reply: (value: unknown) => void) => {
      if (isSummaryRequest(message)) reply(filter.summary())
    }
    chrome.runtime.onMessage.addListener(answer)
    const watches = [
      store.settings.watch((value) => filter.use({ settings: value })),
      store.rules.watch((value) => filter.use({ rules: value })),
      store.pausedUntil.watch((value) => filter.use({ pausedUntil: value })),
    ]
    ctx.onInvalidated(() => {
      filter.close()
      watches.forEach((stop) => stop())
    })
    store.tidyAnswers().catch(() => {})
  },
})
