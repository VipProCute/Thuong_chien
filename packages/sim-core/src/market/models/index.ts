import type { MarketModel } from '../types.ts'
import { logitV1 } from './logit-v1.ts'
import { logitV2 } from './logit-v2.ts'
import { logitV3, logitV3r, logitV3h } from './logit-v3.ts'

export const marketModels: Record<string, MarketModel> = { [logitV1.id]: logitV1, [logitV2.id]: logitV2, [logitV3.id]: logitV3, [logitV3r.id]: logitV3r, [logitV3h.id]: logitV3h }
export { logitV1, logitV2, logitV3, logitV3r, logitV3h }
