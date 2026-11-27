import { sellOutDay } from '../sellOut.ts'
import { outletReorderDay } from '../reorder.ts'
import type { MarketModel } from '../types.ts'

export const logitV1: MarketModel = {
  id: 'logit-v1',
  sellOutDay,
  outletReorderDay,
  claims: { priceMonotone: false },
}
