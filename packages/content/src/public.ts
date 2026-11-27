import type { Content } from '@tc/contracts'

export type PublicContent = Omit<Content, 'cohorts' | 'market' | 'events'>

export function publicContent(content: Content): PublicContent {
  const { cohorts: _hiddenDemand, market: _hiddenMarket, events: _hiddenEvents, ...publicData } = content
  return publicData
}
