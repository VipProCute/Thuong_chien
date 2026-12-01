import { ContentSchema, type Content } from '@tc/contracts'
import { anPhuM1 } from './an-phu-m1.ts'
import { anPhuBeta } from './an-phu-beta.ts'

const parsedAnPhuM1: Content = ContentSchema.parse(anPhuM1)

export const contentVersions = [parsedAnPhuM1.contentVersion, anPhuBeta.contentVersion] as const

export function loadContent(version: string): Content {
  if (version === parsedAnPhuM1.contentVersion) {
    return parsedAnPhuM1
  }
  if (version === anPhuBeta.contentVersion) return anPhuBeta
  throw new Error(`Unknown content version: ${version}`)
}

export { anPhuM1, anPhuBeta }
export { betaToMeasure } from './an-phu-beta.ts'
export { publicContent } from './public.ts'
export type { PublicContent } from './public.ts'
