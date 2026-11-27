import { makeSellOutDay } from '../sellOut.ts'
import { makeOutletReorderDay } from '../reorder.ts'
import type { MarketModel } from '../types.ts'

export const logitV2: MarketModel = {
  id: 'logit-v2',
  sellOutDay: makeSellOutDay({ anchored: true, noBuy: true }),
  outletReorderDay: makeOutletReorderDay({ supplierBetaFromContent: true }),
  claims: { priceMonotone: true },
}
