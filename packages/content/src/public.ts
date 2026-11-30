import type { Content } from '@tc/contracts'

export type PublicContent = Omit<Content, 'cohorts' | 'market' | 'events' | 'eventRules'>

export function publicContent(content: Content): PublicContent {
  const { cohorts: _hiddenDemand, market: _hiddenMarket, events: _hiddenEvents, eventRules: _hiddenEventRules, ...publicData } = content
  return publicData
}
