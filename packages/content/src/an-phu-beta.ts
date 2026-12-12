import { CategorySchema, CohortSchema, ContentSchema, MarketParamsSchema, SeasonSchema, SkuSchema, type Content } from '@tc/contracts'
import { anPhuM1 } from './an-phu-m1.ts'
import { betaIndustries01To10 as ind1 } from './beta-industries-01-10.ts'
import { betaIndustries11To20 as ind2 } from './beta-industries-11-20.ts'
import { betaRegionContent as regionData } from './beta-regions.ts'
import { createBetaChannels } from './beta-channels.ts'
import { betaRisk, riskToMeasure } from './beta-risk.ts'
import { betaTech, techToMeasure } from './beta-tech.ts'
import { createBetaOperations, operationsToMeasure } from './beta-operations.ts'
import { betaRiskSetup, riskSetupToMeasure } from './beta-risk-setup.ts'
import { createBetaSectorSetup, sectorSetupToMeasure } from './beta-sector-setup.ts'
import { betaSeatPar } from './beta-seat-par.ts'

// T253 assembles playable Beta data, not balance approval; see rationale's documented limits.
// Every assumption is explained in docs/seed-rationale.md ("Beta: T253 ...").
const REGIONS = ['industrial', 'residential', 'central_market', 'new_urban', 'suburban']
const CATEGORY_IDS = [...ind1.categories, ...ind2.categories].map(category => category.id)
type Vec = number[]

// Regional multipliers in bps, order = REGIONS (docs/content-beta/values-C01-C10 §5, values-C11-C20 §5).
const V: Record<string, Vec> = {
  all: [10000, 10000, 10000, 10000, 10000],
  F01: [10000, 10000, 12500, 10000, 9000], F02: [10000, 10000, 12500, 11000, 7500], F03: [10000, 10000, 12500, 12500, 7500],
  F04: [7500, 10000, 12500, 11000, 10000], F05: [8000, 10000, 10000, 12000, 9000], F06: [7000, 10000, 10000, 12000, 8000],
  F07: [16000, 10000, 11000, 9000, 10000], F08: [8000, 10000, 10000, 10000, 12000],
  pantry: [12000, 10000, 11000, 9000, 9000], snack: [11000, 10000, 12000, 11000, 8000], gift: [7000, 10000, 12000, 14000, 8000],
  frozen: [9000, 10000, 10000, 11000, 9000], fresh: [8000, 10000, 9000, 12000, 7000], laundry: [7500, 10000, 9000, 11000, 10000],
  personal: [10000, 10000, 11000, 12000, 9000], paper: [7500, 10000, 9000, 11000, 9000],
  freezer: [2500, 5000, 4000, 7500, 3500], babyS: [400, 600, 800, 600, 750], babyL: [600, 900, 1200, 900, 1125], babyAny: [1000, 1500, 2000, 1500, 1875],
}
// T262e: isolate oil from rice/condiments; regional assumptions to measure, not observed consumption.
V.F09 = V.F08!
V.F10 = [8000, 8000, 10000, 7000, 12000]
V.cleaning = V.laundry!
V.baby = V.all!

// [sku, f = packs per eligible household per week, fit vector, eligibility vector].
const demandRows: [string, number, string, string?][] = [
  ['C01-01', 6, 'F01'], ['C01-02', 2, 'F01'], ['C01-03', 2 / 3, 'F01'],
  ['C02-01', 1, 'F02'], ['C02-02', 1, 'F02'], ['C02-03', 1, 'F02'],
  ['C03-01', 7, 'F03'], ['C03-02', 1 / 4, 'F03'], ['C03-03', 1, 'F03'],
  ['C04-01', 1 / 4, 'F04'], ['C04-02', 1 / 4, 'F04'], ['C04-03', 1 / 100, 'F04'],
  ['C05-01', 7, 'F05'], ['C05-02', 1 / 2, 'F05'], ['C05-03', 1 / 3, 'F05'],
  ['C06-01', 2, 'F06'], ['C06-02', 1 / 2, 'F06'], ['C06-03', 1, 'F06'],
  ['C07-01', 5 / 2, 'F07'], ['C07-02', 1, 'F07'], ['C07-03', 1 / 2, 'F07'],
  ['C08-01', 4 / 5, 'F08'], ['C08-02', 1 / 2, 'F08'], ['C08-03', 1 / 10, 'F08'],
  ['C09-01', 1 / 10, 'F09'], ['C09-02', 1 / 10, 'F09'], ['C09-03', 3 / 20, 'F09'],
  ['C10-01', 1 / 4, 'F10'], ['C10-02', 1 / 4, 'F10'], ['C10-03', 1 / 10, 'F10'],
  ['C11-01', 0.39, 'pantry'], ['C11-02', 0.13, 'pantry'], ['C11-03', 0.13, 'pantry'],
  ['C12-01', 7 / 12, 'snack'], ['C12-02', 0.175, 'snack'], ['C12-03', 7 / 600, 'gift'],
  ['C13-01', 0.75, 'snack'], ['C13-02', 0.3, 'snack'], ['C13-03', 0.15, 'snack'],
  ['C14-01', 0.3, 'frozen', 'freezer'], ['C14-02', 0.2, 'frozen', 'freezer'], ['C14-03', 0.2, 'frozen', 'freezer'],
  ['C15-01', 2, 'fresh'], ['C15-02', 1, 'fresh'], ['C15-03', 0.5, 'fresh'],
  ['C16-01', 0.5, 'laundry'], ['C16-02', 0.25, 'laundry'], ['C16-03', 0.4, 'laundry'],
  ['C17-01', 0.1625, 'cleaning'], ['C17-02', 0.13, 'cleaning'], ['C17-03', 0.065, 'cleaning'],
  ['C18-01', 2, 'personal'], ['C18-02', 0.05, 'personal'], ['C18-03', 0.1, 'personal'],
  ['C19-01', 0.25, 'baby', 'babyS'], ['C19-02', 0.175, 'baby', 'babyL'], ['C19-03', 0.25, 'baby', 'babyAny'],
  ['C20-01', 0.275, 'paper'], ['C20-02', 0.22, 'paper'], ['C20-03', 0.11, 'paper'],
]

// Use groups of C11-C20 (values-C11-C20 §2); C01-C10 groups come from the T250 fragment.
const groups2 = [
  'canned_fish', 'canned_meat', 'canned_beans', 'everyday_biscuit', 'candy', 'biscuit_gift', 'potato_snack', 'rice_cracker', 'nuts',
  'dumplings', 'spring_rolls', 'fish_balls', 'leafy_vegetables', 'tomatoes', 'oranges', 'laundry_detergent', 'laundry_detergent', 'fabric_softener',
  'dishwashing', 'floor_cleaning', 'kitchen_cleaning', 'shampoo', 'shampoo', 'body_wash', 'diaper_s', 'diaper_l', 'baby_wipes',
  'toilet_paper', 'facial_tissue', 'kitchen_paper',
]
const skus = SkuSchema.array().parse([
  ...ind1.skus,
  ...ind2.skus.map((sku, i) => ({ ...sku, choice: { comparisonGroupId: groups2[i]!, brandId: `beta_${sku.categoryId}`, mixWeight: 1, qualityBps: 10000 } })),
])
const skuById = new Map(skus.map(sku => [sku.id, sku]))
const groupOf = (id: string) => skuById.get(id)!.choice!.comparisonGroupId
const eps = 1e-9

const rowsOf = (categoryId: string) => demandRows.filter(([id]) => id.startsWith(`${categoryId}-`))
// Legacy category compatibility only; v3 uses cohort-total group expectations before whole-unit rounding.
const demandUnits = (categoryId: string, r: number) => Math.round(rowsOf(categoryId).reduce(
  (sum, [id, f, fit, elig = 'all']) => sum + f * skuById.get(id)!.pack.standardUnits * V[elig]![r]! / 1e4 * V[fit]![r]! / 1e4, 0) + eps)
function groupDemandMilliUnits(r: number, count: number): Record<string, number> {
  const groups = new Map<string, number>()
  for (const [id, f, fit, elig = 'all'] of demandRows) {
    const group = groupOf(id)
    groups.set(group, (groups.get(group) ?? 0) + f * skuById.get(id)!.pack.standardUnits * V[elig]![r]! / 1e4 * V[fit]![r]! / 1e4)
  }
  return Object.fromEntries([...groups].map(([group, units]) => [group, Math.round(units * count * 1000 + eps)]))
}

// C01-C10 envelopes are given vectors (V01 §5).
const envelopes1: Record<string, Vec> = {
  C01: [50000, 60000, 75000, 60000, 54000], C02: [40000, 40000, 50000, 44000, 30000], C03: [70000, 70000, 88000, 88000, 53000],
  C04: [23000, 30000, 38000, 33000, 30000], C05: [80000, 100000, 100000, 120000, 90000], C06: [35000, 50000, 50000, 60000, 40000],
  C07: [85000, 60000, 66000, 54000, 60000], C08: [104000, 130000, 130000, 130000, 156000], C09: [24000, 30000, 30000, 30000, 36000],
  C10: [40000, 40000, 50000, 35000, 60000],
}
// C11-C20 (V02 §5): per use group ceil(1.2 x sum f x fit x shelf price) to 1000 VND, weighted by eligible share.
function envelope(categoryId: string, r: number): number {
  if (envelopes1[categoryId]) return envelopes1[categoryId]![r]!
  const byGroup = new Map<string, { need: number; elig: number }>()
  for (const [id, f, fit, elig = 'all'] of rowsOf(categoryId)) {
    const group = byGroup.get(groupOf(id)) ?? { need: 0, elig: V[elig]![r]! / 1e4 }
    group.need += f * V[fit]![r]! / 1e4 * skuById.get(id)!.shelfPriceVnd
    byGroup.set(groupOf(id), group)
  }
  return Math.ceil([...byGroup.values()].reduce((sum, g) => sum + g.elig * Math.ceil(1.2 * g.need / 1000 - eps) * 1000, 0) - eps)
}

const sensitivities2: Record<string, number> = {
  C11: 100000, C12: 100000, C13: 100000, C14: 90000, C15: 90000, C16: 100000, C17: 100000, C18: 80000, C19: 80000, C20: 100000,
}
const cohorts = regionData.cohorts.map(cohort => {
  const r = REGIONS.indexOf(cohort.regionId)
  const weeklyEnvelopeVnd = Object.fromEntries(CATEGORY_IDS.map(id => [id, envelope(id, r)]))
  return CohortSchema.parse({
    ...cohort, weeklyEnvelopeVnd,
    weeklyDemandUnits: Object.fromEntries(CATEGORY_IDS.map(id => [id, demandUnits(id, r)])),
    weeklyDemandByGroupMilliUnits: groupDemandMilliUnits(r, cohort.count),
    priceSensitivityBps: 100_000,
    priceSensitivityByCategoryBps: { ...ind1.cohortOverrides.find(row => row.regionId === cohort.regionId)!.priceSensitivityByCategoryBps, ...sensitivities2 },
    // No flexible money above the envelopes until the wallet headroom is measured.
    weeklyWalletVnd: Object.values(weeklyEnvelopeVnd).reduce((a, b) => a + b, 0),
  })
})

// Public qualitative fit = demand relative to residential (same rule for all 20 industries).
const buying: Record<string, string> = {
  C01: 'Mua hằng ngày; tăng nhu cầu khi trời nóng', C02: 'Mua lẻ theo nhu cầu giải khát; tăng khi trời nóng',
  C03: 'Mua đều đặn cho thói quen pha cà phê tại nhà', C04: 'Mua định kỳ; quà biếu tăng quanh dịp Tết',
  C05: 'Mua thường xuyên cho bữa phụ của gia đình', C06: 'Mua thường xuyên; ưu tiên bảo quản lạnh',
  C07: 'Mua thường xuyên; tiện lợi cho bữa nhanh', C08: 'Mua theo túi lớn cho bữa cơm gia đình',
  C09: 'Mua thưa; dùng lâu cho nấu ăn tại nhà', C10: 'Mua thưa; dự trữ cho nấu ăn nhiều tuần',
  C11: 'Mua dự trữ thỉnh thoảng cho bữa nhanh', C12: 'Mua lẻ ăn nhẹ; quà biếu tăng quanh dịp Tết',
  C13: 'Mua lẻ nhanh, hay mua theo ý thích', C14: 'Mua cho hộ có tủ đông; cần bảo quản đông lạnh',
  C15: 'Mua thường xuyên; hạn dùng rất ngắn', C16: 'Mua định kỳ theo tuần hoặc khi gần hết',
  C17: 'Mua thưa theo công việc dọn dẹp', C18: 'Mua nhỏ lẻ thường xuyên cho cá nhân',
  C19: 'Chỉ hộ có trẻ nhỏ; cần đúng cỡ', C20: 'Mua theo lốc hoặc hộp để dự trữ',
}
const level = (categoryId: string, r: number) => {
  const ratio = demandUnits(categoryId, r) / Math.max(1, demandUnits(categoryId, 1))
  return ratio >= 1.1 ? 'HIGH' as const : ratio <= 0.85 ? 'LOW' as const : 'MID' as const
}
const categories = CategorySchema.array().parse([...ind1.categories, ...ind2.categories].map(category => ({
  ...category,
  publicProfile: { buyingPattern: buying[category.id]!, regionFit: Object.fromEntries(REGIONS.map((id, r) => [id, level(category.id, r)])) },
})))

// Market parameters. Four GDD stock-out rows; every other category borrows the row of its closest seeded analogue.
const stockout: Record<string, [number, number, number, number]> = {
  C01: [5500, 3000, 500, 1000], C07: [4500, 3100, 1500, 900], C06: [4000, 3000, 1000, 2000], C16: [4000, 3500, 2000, 500],
}
const analogue: Record<string, string> = {
  C02: 'C01', C03: 'C07', C04: 'C07', C05: 'C07', C08: 'C07', C09: 'C07', C10: 'C07', C11: 'C07', C12: 'C07', C13: 'C07',
  C14: 'C06', C15: 'C06', C17: 'C16', C18: 'C16', C19: 'C16', C20: 'C16',
}
const noBuy: Record<string, number> = { C01: 12_000, C06: 10_000 }
// T262g: common switching assumption, to measure; two-seller contribution guard, not consumer demand beta.
const supplierBeta = 60_000
const markups2: Record<string, number> = { C11: 2000, C12: 2000, C13: 2000, C14: 2000, C15: 2500, C16: 1800, C17: 1800, C18: 2500, C19: 2000, C20: 1800 }
const pantryWeeks: Record<string, number> = { C01: 1, C07: 2, C16: 3 } // GDD labels medium / high / very high; C06 is off
const market = MarketParamsSchema.parse({
  categories: CATEGORY_IDS.map(categoryId => {
    const [sameOutletBps, otherOutletBps, deferBps, abandonBps] = stockout[categoryId] ?? stockout[analogue[categoryId]!]!
    const maxWeeks = pantryWeeks[categoryId]
    return {
      categoryId,
      outletMarkupBps: ind1.marketCategoryOverrides.find(row => row.categoryId === categoryId)?.outletMarkupBps ?? markups2[categoryId],
      noBuyWeightBps: noBuy[categoryId] ?? 2500, supplierBetaBps: supplierBeta,
      substitution: { sameOutletBps, otherOutletBps, deferBps, abandonBps, maxDeferralDays: 7 },
      ...(maxWeeks ? { pantry: { maxWeeks, capacityUnitsPerHousehold: maxWeeks * demandUnits(categoryId, 1), weeklyDecayBps: 0 } } : {}),
    }
  }),
  // GDD: lambda 0.6 residential, 0.8 industrial; the three new regions use their mean.
  regions: REGIONS.map((regionId, r) => ({ regionId, storeChoiceLambdaBps: [8000, 6000][r] ?? 7000, distancePenaltyBps: 0 })),
  // Local supply: M1 T56 heuristic x M1 T57 calibration (0.7), scaled by each region's public localSupply rank (35 = M1 industrial).
  localSupply: regionData.clusters.flatMap(cluster => {
    const r = REGIONS.indexOf(cluster.regionId)
    const share = regionData.regions[r]!.publicProfile!.traits.localSupply / 150
    const held = cohorts.filter(cohort => cohort.clusterId === cluster.id)
    return CATEGORY_IDS.flatMap(categoryId => {
      const rows = skus.filter(sku => sku.categoryId === categoryId)
      const weekly = held.reduce((sum, cohort) => sum + cohort.count * cohort.weeklyDemandUnits[categoryId]!, 0)
      const potential = 0.8 * weekly / (7 * rows.length) * rows.reduce((sum, sku) => sum + 1 / sku.pack.standardUnits, 0)
      const dailyPacksPerSku = Math.round(share * potential / rows.length)
      const priceBps = cluster.regionId === 'residential' && categoryId === 'C01' ? 8500 : cluster.regionId === 'residential' && categoryId === 'C06' ? 8700 : 8000
      return dailyPacksPerSku ? [{ clusterId: cluster.id, categoryId, priceBps, dailyPacksPerSku }] : []
    })
  }),
})

// Seasons: Beta C01-C10 fragment, the same shapes for C11-C20 (values-C11-C20 §7), and M1's industrial pay cycle.
const pantryLike = ['C11', 'C12', 'C14', 'C16', 'C20'] // C12's gift SKU would need SKU scope: shortcut, see rationale
const seasons = SeasonSchema.array().parse([
  ...ind1.seasons,
  { id: 'beta_c11_c20_year_end_budget', name: 'Giả định: ngân sách sắm Tết', fromWeek: 47, toWeek: 3,
    scope: { categoryIds: CATEGORY_IDS.slice(10) }, effects: [{ target: 'budget', bps: 11000 }] },
  { id: 'beta_c11_c20_tet_run_up', name: 'Giả định: tích trữ dịp Tết', fromWeek: 47, toWeek: 3,
    scope: { categoryIds: pantryLike }, effects: [{ target: 'demand', bps: 11500 }] },
  { id: 'beta_c11_c20_post_tet', name: 'Giả định: chững mua sau Tết', fromWeek: 4, toWeek: 6,
    scope: { categoryIds: pantryLike }, effects: [{ target: 'demand', bps: 8500 }] },
  { id: 'beta_c17_tet_run_up', name: 'Giả định: dọn nhà dịp Tết', fromWeek: 47, toWeek: 3,
    scope: { categoryIds: ['C17'] }, effects: [{ target: 'demand', bps: 11000 }] },
  { id: 'beta_c17_post_tet', name: 'Giả định: giảm dọn dẹp sau Tết', fromWeek: 4, toWeek: 6,
    scope: { categoryIds: ['C17'] }, effects: [{ target: 'demand', bps: 9000 }] },
  ...anPhuM1.seasons!.filter(season => season.id.startsWith('industrial_p')),
])

// Events: M1's event types over all five regions (factory events stay industrial).
const events = anPhuM1.events!.map(event => event.scope.regionIds?.includes('residential')
  ? { ...event, scope: { ...event.scope, regionIds: REGIONS } } : event)

const suppliers = [...ind1.suppliers, ...ind2.suppliers]
const cheapest = (skuId: string) => Math.min(...suppliers.flatMap(s => s.offers.filter(o => o.skuId === skuId).map(o => o.unitCostVnd)))
// 1200 includes T262d's 0.1625 cleaning frequency; the shared eligibility bps denominator cancels.
const openingBaskets = CATEGORY_IDS.map(categoryId => rowsOf(categoryId).map(([id, f, , elig = 'all']) => ({
  id, capacity: BigInt(skuById.get(id)!.pack.capacityUnits), cost: BigInt(cheapest(id)),
  weight: BigInt(Math.round(f * 1200)) * REGIONS.reduce((sum, _, r) => sum + BigInt(regionData.regions[r]!.households) * BigInt(V[elig]![r]!), 0n),
})))
// GDD §4.6: one asset-value target, derived from the least costly weighted half-warehouse basket.
const openingInventoryTargetVnd = openingBaskets.reduce((target, rows) => {
  const value = 6000n * rows.reduce((sum, row) => sum + row.weight * row.cost, 0n)
    / rows.reduce((sum, row) => sum + row.weight * row.capacity, 0n)
  return target === 0n || value < target ? value : target
}, 0n)
const startingInventory = openingBaskets.flatMap(rows => {
  const weightedCost = rows.reduce((sum, row) => sum + row.weight * row.cost, 0n)
  return rows.map(row => ({
    skuId: row.id, qty: Number(openingInventoryTargetVnd * row.weight / weightedCost),
    unitCostVnd: Number(row.cost), expiryDay: skuById.get(row.id)!.expiryDays,
  }))
})

const sectorProfiles: [string, string, string][] = [
  ['ambient', 'everyday_gt', 'C01'], ['ambient', 'everyday_gt', 'C02'], ['ambient', 'coffee_tea', 'C03'], ['ambient', 'coffee_tea', 'C04'],
  ['ambient', 'family_grocery', 'C05'], ['chilled', 'family_grocery', 'C06'], ['ambient', 'everyday_gt', 'C07'], ['ambient', 'family_grocery', 'C08'],
  ['ambient', 'family_grocery', 'C09'], ['ambient', 'family_grocery', 'C10'], ['ambient', 'everyday_gt', 'C11'], ['ambient', 'snack_gift', 'C12'],
  ['ambient', 'snack_gift', 'C13'], ['frozen', 'family_grocery', 'C14'], ['fresh', 'family_grocery', 'C15'], ['ambient', 'household', 'C16'],
  ['ambient', 'household', 'C17'], ['ambient', 'personal_care', 'C18'], ['ambient', 'baby_care', 'C19'], ['ambient', 'household', 'C20'],
]

const base = {
  contentVersion: 'an-phu-beta',
  map: regionData.map, regions: regionData.regions, clusters: regionData.clusters, outlets: regionData.outlets,
  categories, skus, suppliers, cohorts, roles: anPhuM1.roles.map(role => ({ ...role, baseWeeklyWageVnd: role.baseWeeklyWageVnd * 2 })),
  startingCashVnd: 500_000_000, startingWarehouseCapacityUnits: 24_000, startingOutletCount: regionData.startingOutletCount,
  startingWorkforce: { ...anPhuM1.startingWorkforce }, startingInventory, market,
  // To measure: 52 weeks of industrial rent, prorated from the existing 24,000-unit warehouse.
  erpAssetOffers: [
    { offerId: 'beta_warehouse_6000', costVnd: 27_300_000, warehouseCapacityUnits: 6000, resaleBps: 6000 },
    { offerId: 'beta_warehouse_12000', costVnd: 54_600_000, warehouseCapacityUnits: 12000, resaleBps: 6000 },
  ],
  // GDD §4.10: 14-day outlet cover avoids a one-pack cold start; to measure under real stock/credit caps.
  openingGtCoverDays: 14,
  // Placeholders (GDD 8.3: calibrated at S0): 2x opening cash, 1x opening cash, a fair 1/8 share of eight companies.
  scoringTargets: { equityVnd: 1_000_000_000, cumulativeProfitVnd: 500_000_000, marketShareBps: 1250 },
  // PO ruling 2026-12-04: rank by profit vs the seat's par (scoring v2); cost of capital 10 %/year.
  scoringV2: { costOfCapitalBps: 1000, seatShareWeeks: 13, seatPar: betaSeatPar },
  logisticsPerPackVnd: anPhuM1.logisticsPerPackVnd,
  // T352 game assumptions, to measure: repeat GT orders, receiving damage, warehouse theft and outsourced paperwork.
  techOperatingBases: { repeatOrderRetentionBps: 9000, receivingProcessLossBps: 50, weeklyWarehouseTheftBps: 20,
    adminMinutesPerOrder: 10, variableAdminVndPerMinute: 500 },
  scenarioStarts: anPhuM1.scenarioStarts, modifierClampBps: anPhuM1.modifierClampBps, seasons, events, eventRules: anPhuM1.eventRules,
  tech: betaTech, risk: betaRisk, traceTrustPenaltyBps: 2000,
  // T340 game assumptions, to measure: aggressive 0.5x damage/cost, cautious 8x; seeded ties never prefer a seat.
  npcCardTuning: {
    costThresholdBps: { COST_LEADER: 5000, SERVICE_CHAMPION: 5000, DIGITAL_OPTIMIZER: 15_000,
      COVERAGE_BUILDER: 25_000, BALANCED: 30_000, LEAN_OPERATOR: 80_000, BRAND_BUILDER: 80_000 },
    defenseDamageBps: { thin: 10_000, medium: 5000, thick: 1000 },
    defenseBandThresholds: { mediumMinScore: 2, thickMinScore: 5 },
    cashBufferWeeks: 2, tieBreak: 'seeded',
  },
  sector: {
    // Near switch = same storage and same network; the buyer group is the network (GDD 4.7 example C01 -> C02).
    profiles: sectorProfiles.map(([storageGroupId, outletNetworkId, categoryId]) => ({ categoryId, storageGroupId, outletNetworkId, primaryBuyerGroupId: outletNetworkId })),
    rules: [{ kind: 'NEAR', feeVnd: 12_000_000, preparationDays: 7, recognitionTransferCapBps: 5000 },
      { kind: 'FAR', feeVnd: 24_000_000, preparationDays: 14, recognitionTransferCapBps: 1500 }],
    cooldownDays: 14,
  },
  research: { historyWeeksByStar: [4, 12, 52], forecastMinHistoryWeeks: 4 },
  // Game assumptions, to measure: no sourced lending/credit rates in research-anchors; see T262c rationale.
  finance: {
    loanOffers: [
      { id: 'beta_bridge_28d', lenderId: 'an_tin', rateBpsPerPeriod: 1200, periodDays: 364, termDays: 28, maxPrincipalVnd: 50_000_000 },
      { id: 'beta_working_84d', lenderId: 'an_tin', rateBpsPerPeriod: 1000, periodDays: 364, termDays: 84, maxPrincipalVnd: 100_000_000 },
      { id: 'beta_extended_182d', lenderId: 'binh_minh', rateBpsPerPeriod: 800, periodDays: 364, termDays: 182, maxPrincipalVnd: 200_000_000 },
    ],
    // Nominal cash-price parity, not a discount; credit needs a company limit and is due within 15 days of receipt.
    supplierCreditTerms: suppliers.map(supplier => ({ supplierId: supplier.id, maxPaymentTermDays: 15 })),
  },
} satisfies Record<string, unknown>

// Game-assumption catchment segments, to measure: explicit geography proxy, never inferred from hidden prices.
const clusterSegments: Record<string, 'BUDGET' | 'BALANCED' | 'PREMIUM'> = {
  ind_factory_gate: 'BUDGET', ind_worker_dorm: 'BUDGET', res_market_square: 'BALANCED', res_central_avenue: 'PREMIUM',
  ct_market_gate: 'BALANCED', ct_old_street: 'BUDGET', urban_apartments: 'PREMIUM', urban_services: 'BALANCED',
  sub_junction: 'BUDGET', sub_country_market: 'BUDGET', sub_bus_stop: 'BALANCED', sub_highway: 'BALANCED',
}
const withoutChannels = ContentSchema.parse({ ...base, market: { ...market, dms: {
  maxCampaignDemandLiftBps: 2000,
  outletSegments: regionData.outlets.map(outlet => ({ outletId: outlet.id, segment: clusterSegments[outlet.clusterId]! })),
  cohortSegments: cohorts.map(cohort => ({ cohortId: cohort.id, segment: clusterSegments[cohort.clusterId]! })),
} } })
const operations = createBetaOperations(withoutChannels)
// Positive fixed costs and bounded region-wide attention are to measure, not guaranteed conversions/ROI.
operations.dms!.campaignTerms = REGIONS.flatMap(regionId => skus.flatMap(sku =>
  ([null, 'BUDGET', 'BALANCED', 'PREMIUM'] as const).flatMap(segment =>
    (['PROMOTION', 'MARKETING'] as const).map(kind => {
      const id = `dms_${kind.toLowerCase()}_${regionId}_${sku.id.replace('-', '_')}_${segment ?? 'ALL'}`
      return { id, txId: `${id}_tx`, kind, regionId, skuId: sku.id, segment,
        costVnd: kind === 'PROMOTION' ? 1_000_000 : 3_000_000,
        dailyProspects: kind === 'PROMOTION' ? 250 : 500, durationDays: kind === 'PROMOTION' ? 7 : 14 }
    }))))
export const anPhuBeta: Content = ContentSchema.parse({
  ...withoutChannels, ...createBetaChannels(withoutChannels), operations,
  riskSetup: betaRiskSetup, sectorSetup: createBetaSectorSetup(withoutChannels),
})

/** Every input that is still a documented default (see docs/seed-rationale.md, "Beta: T253"). */
export const betaToMeasure: Record<string, 'to measure'> = {
  ...techToMeasure, ...riskToMeasure, ...operationsToMeasure, ...riskSetupToMeasure, ...sectorSetupToMeasure,
  walletFlexibleHeadroomAndMaxTransaction: 'to measure',
  noBuyWeightC02toC05C07toC20: 'to measure',
  supplierBetaAllCategories: 'to measure',
  stockoutBranchesOutsideFourSeedCategoriesAndDeferralDays: 'to measure',
  pantryNumbersAndUnlabelledCategories: 'to measure',
  storeChoiceLambdaNewRegionsAndDistancePenalty: 'to measure',
  localSupplyShareAndPrice: 'to measure',
  crossUseSubstitutionEdges: 'to measure',
  scoringTargets: 'to measure',
  scoringV2SeatPar: 'to measure',
  loanOffersAndSupplierCreditTerms: 'to measure',
  erpAssetOffers: 'to measure',
  openingInventoryTargetBalance: 'to measure',
  seatProfitSpreadProcurementFrequencyAndRent: 'to measure',
  seatProfitSpreadRegionalDemandEligibilityAndSachetCost: 'to measure',
  openingGtCoverDays: 'to measure',
  dmsCampaignCostsProspectsDurationsAndLiftCap: 'to measure',
  dmsCatchmentSegmentProxy: 'to measure',
  logisticsPerPackAndRoleCapacity: 'to measure',
  useGroupSeasonCalendarIntegration: 'to measure',
  eventsOutsideFourSeedCategories: 'to measure',
}
