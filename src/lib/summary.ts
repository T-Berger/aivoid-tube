/** What the popup asks the YouTube tab for. */
export type Summary = { shorts: number; ai: number; rules: number; checking: number }

export const askForSummary = { type: 'page-summary' } as const

export const isSummaryRequest = (message: unknown) =>
  typeof message === 'object' &&
  message !== null &&
  'type' in message &&
  message.type === askForSummary.type
