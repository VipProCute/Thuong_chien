import type { Content } from '@tc/contracts'

export type PublicContent = Omit<Content, 'cohorts' | 'market' | 'events' | 'eventRules' | 'onlineReach'>

export function publicContent(content: Content): PublicContent {
  const { cohorts: _hiddenDemand, market: _hiddenMarket, events: _hiddenEvents, eventRules: _hiddenEventRules, onlineReach: _hiddenOnlineReach, ...publicData } = content
  return publicData
}
