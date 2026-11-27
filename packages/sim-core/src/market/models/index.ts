import type { MarketModel } from '../types.ts'
import { logitV1 } from './logit-v1.ts'

export const marketModels: Record<string, MarketModel> = { [logitV1.id]: logitV1 }
export { logitV1 }
