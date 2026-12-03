import { fixtureBetaContent, fixtureBetaMatchState, GetStateResponseSchema, PublicContentSchema } from '@tc/contracts'

const { cohorts: _cohorts, market: _market, onlineReach: _reach, events: _events, eventRules: _rules, ...publicData } = fixtureBetaContent
export const sectorContent = PublicContentSchema.parse({ ...publicData,
  categories: [...publicData.categories, { id: 'C01', name: 'Nước uống đóng chai', standardUnit: 'gói', storage: 'ambient' }],
  sector: { ...publicData.sector, profiles: [...publicData.sector!.profiles,
    { categoryId: 'C01', storageGroupId: 'ambient', outletNetworkId: 'gt', primaryBuyerGroupId: 'workers' }] },
})

export function sectorOwner() {
  const engine = structuredClone(fixtureBetaMatchState)
  return GetStateResponseSchema.parse({ state: {
    matchId: engine.matchId, contentVersion: engine.contentVersion, round: 1, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 1, weeks: 52,
    company: engine.companies[0], competitors: [], inventoryLots: engine.inventoryLots, purchaseOrders: engine.purchaseOrders,
    gtOrders: engine.gtOrders, receivables: engine.receivables, payables: engine.payables, ledgerBalances: engine.ledgerBalances[0],
    sector: { matchId: engine.matchId, companyId: engine.companies[0]!.id, day: 1, sector: engine.sectorState!.companies[0],
      quotes: [{ fromCategoryId: 'C07', toCategoryId: 'C01', kind: 'NEAR', switchFeeVnd: 12_000_000,
        refitVnd: 0, storageVnd: 0, openingStockVnd: 1_000_000, twoWeekOperatingVnd: 2_000_000,
        twoWeekCashRequiredVnd: 15_000_000, readyDay: 8, blockers: [] }] },
  } }).state
}
