import type { Content } from '@tc/contracts'

export type PublicContent = Omit<Content, 'cohorts' | 'market'>

export function publicContent(content: Content): PublicContent {
  const { cohorts: _hiddenDemand, market: _hiddenMarket, ...publicData } = content
  return publicData
}
