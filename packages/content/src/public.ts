import type { Content } from '@tc/contracts'

export type PublicContent = Omit<Content, 'cohorts'>

export function publicContent(content: Content): PublicContent {
  const { cohorts: _hiddenDemand, ...publicData } = content
  return publicData
}
