import { ContentSchema, type Content } from '@tc/contracts'
import { anPhuM1 } from './an-phu-m1.js'

const parsedAnPhuM1: Content = ContentSchema.parse(anPhuM1)

export const contentVersions = [parsedAnPhuM1.contentVersion] as const

export function loadContent(version: string): Content {
  if (version === parsedAnPhuM1.contentVersion) {
    return parsedAnPhuM1
  }
  throw new Error(`Unknown content version: ${version}`)
}

export { anPhuM1 }
export { publicContent } from './public.js'
export type { PublicContent } from './public.js'
