import type { Content } from './content.ts'
import type { Command } from './commands.ts'
import type { MarketMemory, MatchConfig, MatchScoring, MatchState } from './state.ts'
import type { FinalRankedResult, MarketNews } from './report.ts'
import type { TechContent, TechEffect } from './tech.ts'

// Test-only economics; the content owner supplies the full, balanced two-region M1 scenario.
export const fixtureContentMini: Content = {
  contentVersion: 'contracts-0.1-mini',
  map: { id: 'an_phu', name: 'An Phú', version: 1, width: 1000, height: 800 },
  regions: [{
    id: 'industrial', name: 'Khu Công Nghiệp', open: true, households: 40, outletCount: 3, weeklyRentVnd: 1_000_000,
    publicProfile: {
      purchasingPower: 'MID', warehouseName: 'Kho công nghiệp', deliveryNote: 'Giao theo ca',
      customerGroups: [{ name: 'Công nhân', shareBps: 7000 }, { name: 'Hộ gia đình', shareBps: 3000 }],
      traits: { shiftBuying: 80, priceSensitivity: 60, outletDensity: 50, localSupply: 40 },
    },
  }],
  clusters: [{ id: 'factory_gate', regionId: 'industrial', name: 'Cổng nhà máy' }],
  outlets: [
    { id: 'gt_factory_01', clusterId: 'factory_gate', position: { x: 100, y: 200 }, shelfCapacityPacks: 1000, storage: 'ambient', creditLimitVnd: 10_000_000, receivableDays: 14 },
    { id: 'gt_factory_02', clusterId: 'factory_gate', position: { x: 140, y: 210 }, shelfCapacityPacks: 1000, storage: 'ambient', creditLimitVnd: 10_000_000, receivableDays: 14 },
    { id: 'gt_factory_03', clusterId: 'factory_gate', position: { x: 180, y: 220 }, shelfCapacityPacks: 1000, storage: 'ambient', creditLimitVnd: 10_000_000, receivableDays: 14 },
  ],
  categories: [{ id: 'C07', name: 'Mì ly', standardUnit: 'suất ăn', storage: 'ambient', publicProfile: { buyingPattern: 'Mua theo ca, đều', regionFit: { industrial: 'HIGH' } } }],
  skus: [{ id: 'noodle_cup', categoryId: 'C07', name: 'Mì ly 65g', wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000, pack: { label: 'ly 65g', standardUnits: 1, capacityUnits: 1 }, expiryDays: 180 }],
  suppliers: [{ id: 'noodle_supplier', name: 'Nguồn mì thử nghiệm', offers: [{ skuId: 'noodle_cup', leadTimeDays: 2, unitCostVnd: 7000, moq: 10 }] }],
  cohorts: [{ id: 'factory_households', regionId: 'industrial', clusterId: 'factory_gate', count: 40, weeklyEnvelopeVnd: { C07: 12_000 }, weeklyDemandUnits: { C07: 1 }, priceSensitivityBps: 10_000 }],
  roles: [
    { role: 'sales', baseWeeklyWageVnd: 1_500_000, dailyCapacity: 12 },
    { role: 'warehouse', baseWeeklyWageVnd: 1_200_000, dailyCapacity: 1000 },
    { role: 'admin', baseWeeklyWageVnd: 1_000_000, dailyCapacity: 100 },
  ],
  startingCashVnd: 500_000_000, startingWarehouseCapacityUnits: 12_000, startingOutletCount: 3,
  startingWorkforce: { sales: 2, warehouse: 2, admin: 1 },
  startingInventory: [{ skuId: 'noodle_cup', qty: 100, unitCostVnd: 7000, expiryDay: 180 }],
  scenarioStarts: [], modifierClampBps: { min: 5000, max: 20_000 }, seasons: [], events: [],
}

export const fixtureContentSeasonsEvents: Content = {
  ...fixtureContentMini,
  scenarioStarts: [1, 20, 50],
  seasons: [{
    id: 'tet', name: 'Cận Tết', fromWeek: 50, toWeek: 3,
    scope: { regionIds: ['industrial'], categoryIds: ['C07'] }, effects: [{ target: 'budget', bps: 12_000 }],
  }],
  events: [{
    id: 'stockpile', name: 'Tích trữ', newsText: 'Người dân tăng mua mì ly trước mưa bão.',
    scope: { regionIds: ['industrial'], categoryIds: ['C07'] }, weight: 2,
    phases: [
      { weeks: 1, effects: [{ target: 'demand', bps: 15_000 }] },
      { weeks: 2, effects: [{ target: 'demand', bps: 8000 }] },
    ],
  }],
  eventRules: { firstWeek: 4, gapWeeks: { min: 3, max: 5 }, warningAccuracyBps: 7000 },
}
export const fixtureMarketNews: MarketNews = {
  kind: 'EVENT', id: 'stockpile', name: 'Tích trữ', text: 'Người dân tăng mua mì ly trước mưa bão.',
  regionIds: ['industrial'], categoryIds: ['C07'], weeksLeft: 3,
}

export const fixtureMatchConfig: MatchConfig = {
  matchId: 'match_inventory', seed: 1, contentVersion: fixtureContentMini.contentVersion,
  weeks: 12, prepareSeconds: 30, mode: 'STANDARD_PVE',
}

const inventoryCaseState: MatchState = {
    matchId: 'match_inventory', contentVersion: fixtureContentMini.contentVersion,
    round: 1, phase: 'PREPARE', phaseDeadline: 1_800_000_030_000, version: 0,
    companies: [{
      id: 'company_player', name: 'Công ty thử nghiệm', profile: 'PLAYER', cash: 500_000_000,
      regionId: 'industrial', categoryId: 'C07', partnerOutletIds: ['gt_factory_01', 'gt_factory_02', 'gt_factory_03'],
      warehouseCapacityUnits: 12_000,
      policies: {
        priceIndexBps: 10000,
        prices: [{ skuId: 'noodle_cup', priceVnd: 10_000 }],
        deliveryLimits: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 60 }],
        replenishment: [],
      },
      workforce: [
        { role: 'sales', headcount: 2, weeklyWageVnd: 1_500_000, effectiveDay: 0 },
        { role: 'warehouse', headcount: 2, weeklyWageVnd: 1_200_000, effectiveDay: 0 },
        { role: 'admin', headcount: 1, weeklyWageVnd: 1_000_000, effectiveDay: 0 },
      ],
    }],
    inventoryLots: [{
      id: 'lot_opening', skuId: 'noodle_cup', owner: { kind: 'COMPANY', companyId: 'company_player' },
      location: { kind: 'WAREHOUSE', companyId: 'company_player', regionId: 'industrial' },
      supplierCompanyId: null, qty: 100, unitCostVnd: 7000, costRemainderVnd: 0, receivedDay: 0, expiryDay: 180,
    }],
    purchaseOrders: [],
    gtOrders: [{
      id: 'gt_order_01', companyId: 'company_player', outletId: 'gt_factory_01', clusterId: 'factory_gate',
      skuId: 'noodle_cup', qty: 60, remainingQty: 60, wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000,
      orderedDay: 0, deliveryDay: 1, receivableDays: 14,
    }],
    receivables: [], payables: [], publicSignals: [], recentSales: [],
    ledgerBalances: [{ companyId: 'company_player', balances: {
      cash: 500_000_000, inventory: 700_000, receivable: 0, payable: 0, equity: -500_700_000,
      revenue: 0, cogs: 0, wages: 0, logistics: 0, rent: 0, spoilage: 0, hiring: 0, severance: 0,
    } }],
}

// Beta shape examples only; values do not calibrate pantry rules, scoring targets or final economics.
export const fixtureBetaMarketMemory: MarketMemory = {
  pantry: [{ id: 'pantry_1', cohortId: 'factory_households', skuId: 'noodle_cup', qty: 2, receivedDay: 1, expiryDay: 14 }],
  futureDemandDebits: [{ cohortId: 'factory_households', categoryId: 'C07', day: 8, units: 2 }],
  deferredNeeds: [{ id: 'need_1', cohortId: 'factory_households', categoryId: 'C07', comparisonGroupId: 'meal', units: 1, budgetVnd: 12_000, createdDay: 7, expiryDay: 8 }],
  loyalty: [{ kind: 'OUTLET', cohortId: 'factory_households', outletId: 'gt_factory_01', affinityBps: 1000 },
    { kind: 'BRAND', cohortId: 'factory_households', brandId: 'brand_mini', affinityBps: 2000 }],
}
export const fixtureBetaScoring: MatchScoring = {
  companies: [{ companyId: 'company_player', technologyInvestmentVnd: 0, otherAssetsVnd: 0, otherLiabilitiesVnd: 0, insolvent: false }],
  weeks: [{ round: 1, totalMarketSellOutVnd: 600_000, companies: [{ companyId: 'company_player', shelfValueSold: 480_000,
    netProfitVnd: -10_000, mandatoryOpexVnd: 20_000, operatingCashFlowVnd: -5000, debtServiceDueVnd: 1000 }] }],
}
export const fixtureFinalRankedResult: FinalRankedResult = {
  round: 52, rankings: [{ rank: 1, companyId: 'company_player', insolvent: false,
    equityVnd: 500_000_000, technologyLiquidationVnd: 0, cumulativeProfitVnd: 0, lastFourWeekShareBps: 8000,
    mandatoryOpex4WeeksVnd: 80_000, operatingCashFlow4WeeksVnd: 0, debtServiceDue4WeeksVnd: 4000,
    cashCoverageBps: 20_000, debtServiceBps: 0, componentsBps: { equity: 10_000, profit: 0, marketShare: 10_000, resilience: 10_000 },
    weightedPartsBps: { equity: 4500, profit: 0, marketShare: 1500, resilience: 1000 }, scoreBps: 7000, tieBreakReason: null }],
}

export const fixtureInventoryCase = {
  config: fixtureMatchConfig,
  companyId: 'company_player', clusterId: 'factory_gate', skuId: 'noodle_cup',
  state: inventoryCaseState,
  commands: [{ type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 60 }] satisfies Command[],
  expected: {
    delivered: 60, shelfSold: 40, warehouseStock: 40, shelfStock: 20,
    wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000,
    revenue: 600_000, shelfValueSold: 480_000, cashCollected: 0, receivablesOpen: 600_000,
    cogs: 420_000, warehouseInventoryValueVnd: 280_000,
  },
}

// Beta consumer pack (T206): every optional section/slice filled once. Shapes only; amounts are not calibrated content.
const techRequires = { equippedFamilyIds: [], minHistoryWeeks: 0, minPaidActiveApps: 0 }
const techEffect: TechEffect = { metric: 'process_loss', scope: 'process_loss', operation: 'REDUCE_REMAINDER_BPS', value: 1500, cap: 7500, requires: techRequires, source: 'fixture' }
const fixtureTechContent: TechContent = {
  profile: 'S3',
  rules: {
    starRule: 'REPURCHASE_UPGRADES', purchaseMultipliers: [1, 2, 3], star3MinWeek: { weeks12: 6, weeks26And52: 10 },
    benchSize: 8, sellRefundBps: 4000, oneEquippedPerFamily: true,
    capacitySlots: [4, 6, 8, 10, 12, 15], capacityUpgradeCostsVnd: [50_000_000, 90_000_000, 150_000_000, 230_000_000, 350_000_000],
    capacityUnlockWeeks: [5, 10, 17, 26, 36], sliceMaxSlots: 8, shopSlots: 5, activeSlot: 1, rerollCostVnd: 5_000_000,
    maxRerollsPerWeek: 3, lockDurationWeeks: 1, focusSlot: 5, focusChanceBps: 2500, focusGuaranteeAfterMisses: 3, directFirstActivePriceBps: 12_500,
    tierWeightsByWeek: [
      { fromWeek: 1, weightsBps: [7500, 2500, 0, 0] }, { fromWeek: 5, weightsBps: [5500, 3500, 1000, 0] },
      { fromWeek: 13, weightsBps: [3500, 4000, 2000, 500] }, { fromWeek: 26, weightsBps: [2000, 3500, 3000, 1500] },
    ],
    caps: { costReductionBps: 4500, processLossReductionBps: 7500, theftLossReductionBps: 8500, capacityBonusBps: 6000, retentionBps: 9500, cyberPreventionBps: 9500, cyberImpactReductionBps: 9700, recoveryTimeReductionBps: 8500, outletAcquisitionBps: 8500 },
  },
  families: [
    { id: 'dms', name: 'DMS', kind: 'ACTIVE', tier: 1, enabled: true, basePriceVnd: 15_000_000, applicability: [], requires: techRequires, stars: [
      { weeklyFeeVnd: 400_000, features: ['dms.sku_price', 'dms.region_expand', 'dms.sales_assignment', 'dms.discount'] },
      { weeklyFeeVnd: 800_000, features: ['dms.region_price', 'dms.promotion', 'dms.segment', 'dms.marketing', 'dms.credit_policy'] },
      { weeklyFeeVnd: 1_600_000, features: ['dms.segment_price', 'dms.competitor_rule', 'dms.exclusive', 'dms.auto_price', 'dms.auto_expand'] },
    ] },
    { id: 'wms', name: 'WMS', kind: 'PASSIVE', tier: 2, enabled: true, basePriceVnd: 20_000_000, applicability: [], requires: techRequires, stars: [
      { weeklyFeeVnd: 500_000, effects: [techEffect] }, { weeklyFeeVnd: 1_000_000, effects: [{ ...techEffect, value: 3500 }] },
      { weeklyFeeVnd: 2_000_000, effects: [{ ...techEffect, value: 6500 }] },
    ] },
  ],
  vendors: [{ id: 'viettel', publicName: 'Nhà cung cấp A', enabled: true, thresholds: [{ count: 2, enabled: true, effects: [{ ...techEffect, metric: 'it_fee', scope: 'recurring_it', value: 500, cap: 4500 }] }] }],
  products: [
    { id: 'viettel_dms', familyId: 'dms', vendorId: 'viettel', publicName: 'Phần mềm bán hàng A', enabled: true },
    { id: 'viettel_wms', familyId: 'wms', vendorId: 'viettel', publicName: 'Phần mềm kho A', enabled: true },
  ],
}
const fulfilment = { packingPerOrderVnd: null, sellerShippingPerOrderVnd: null, returnHandlingPerOrderVnd: null, returnRateBps: null, returnDelayDays: null, newCustomerMarketingPerOrderVnd: null, deliveryDays: null }
export const fixtureBetaContent: Content = {
  ...fixtureContentMini,
  contentVersion: 'contracts-0.10-beta-mini',
  tech: fixtureTechContent,
  channels: {
    openingRules: { gt: { startAvailable: true, receivableDays: 14 }, ownedStore: { requiredActiveStars: { DMS: 2, ERP: 2, TMS: 2 }, existingCommitmentsSurviveDowngrade: true } },
    retailSites: [{ id: 'site_factory', name: 'Cửa hàng cổng nhà máy', regionId: 'industrial', clusterId: 'factory_gate', position: { x: 120, y: 205 },
      shelfCapacityPacks: 500, dailyServiceCapacityPacks: 100, permittedHandling: ['ambient'], openingCostVnd: 60_000_000,
      weeklyRentVnd: 1_000_000, weeklyFixedCashCostVnd: 6_000_000, buildDays: 7 }],
    onlineChannels: [
      { kind: 'MARKETPLACE', requiredActiveStars: { ERP: 0 }, setupVnd: 0, buildDays: 0, weeklyFixedVnd: null, platformFeeBps: 1800, settlementDays: 7, createsWebExposure: false, fulfilment },
      { kind: 'D2C', requiredActiveStars: { DMS: 1, CRM: 1 }, setupVnd: 20_000_000, buildDays: 7, weeklyFixedVnd: 2_000_000, paymentFeeBps: 200, prepaidSettlementDays: 2,
        cod: { refusalBps: null, settlementDaysAfterDelivery: null }, createsWebExposure: true, fulfilment },
    ],
    onlineSkuEligibility: [{ skuId: 'noodle_cup', categoryId: 'C07', handling: 'ambient', packClass: 'LARGE', onlineAllowed: true }],
  },
  onlineReach: [{ cohortId: 'factory_households', categoryId: 'C07', occasion: 'PLANNED', reachBps: 600 }],
  risk: {
    cards: [
      { id: 'channel_jam', name: 'Gây nghẽn kênh số', needs: 'digital_order_channel', costVnd: 6_000_000, recoveryFeeVnd: 4_000_000, days: 2, throughputCutBps: 6000, counters: [{ family: 'Anti-DDoS', stage: 'impact' }] },
      { id: 'web_break', name: 'Phá cổng web', needs: 'd2c_web', costVnd: 6_000_000, recoveryFeeVnd: 4_000_000, days: 2, stopsNewOrders: true, counters: [{ family: 'WAF', stage: 'prevention' }] },
      { id: 'malware', name: 'Sự cố máy trạm', needs: 'any', costVnd: 8_000_000, recoveryFeeVnd: 6_000_000, days: 3, capacityCutBps: 5000, counters: [{ family: 'EDR', stage: 'prevention' }] },
      { id: 'data_lock', name: 'Khóa dữ liệu', needs: 'vendor_app', costVnd: 12_000_000, recoveryFeeVnd: 10_000_000, days: 3, manualMode: true, disablesAutomation: true, counters: [{ family: 'Backup/DR', stage: 'recovery' }] },
    ],
    disruption: {
      enabledFromRound: 8, baseSuccessBps: 7000, attackerCooldownRounds: 3, attackerSpendCapBpsOfOpeningCash: 1000, targetShieldRounds: 2,
      maxImpactIncidentsPerTargetPerRound: 1, impactCapBpsOfAffectedWeeklyVolume: 2500,
      trace: { baseBps: 1000, socBpsByStar: [3000, 5000, 7000], fineMultiplier: 3, trustPenaltyRounds: 2 },
    },
    cyber: { totalWeeklyBaseHazardBps: 15, exposureMultiplierBps: [5000, 20000], earlyProtectionRounds: 3, majorIncidentCooldownRounds: 4, weeklyCapacityLossCapBps: 3000, directLossCapBpsOfPositiveEquity: 500, directLossCapBpsOfOpeningCash: 3000 },
    hazards: {
      events: [
        { id: 'storm_flood', name: 'Bão ngập', scope: 'REGION', days: [2, 4], routeCapacityCutBps: 5000 },
        { id: 'warehouse_flood', name: 'Ngập kho', scope: 'WAREHOUSE', inventoryLossCapBps: 1500 },
        { id: 'power_outage', name: 'Mất điện', scope: 'REGION', days: [1, 2], affectsStorage: ['chilled', 'frozen'] },
        { id: 'datacenter_outage', name: 'Sự cố hạ tầng dữ liệu', scope: 'COMPANY', days: [1, 3], needs: 'vendor_app', orderCapacityCutBps: 4000, manualMode: true, disablesAutomation: true, stopsNewD2cOrders: true },
      ],
      seasonWindowRounds: 6, seasonEveryRounds: 26, warningLeadRounds: 1, warningHitBps: 7000, earlyProtectionRounds: 3, majorEventCooldownRounds: 4, directLossCapBpsOfPositiveEquity: 1000,
    },
    insurance: { weeklyPremiumBpsOfAverageInventory: 30, payoutBpsOfLostCost: 8000, payoutDelayDays: 14 },
  },
  sector: {
    profiles: [{ categoryId: 'C07', storageGroupId: 'ambient', outletNetworkId: 'gt', primaryBuyerGroupId: 'workers' }],
    rules: [{ kind: 'NEAR', feeVnd: 12_000_000, preparationDays: 7, recognitionTransferCapBps: 5000 }, { kind: 'FAR', feeVnd: 24_000_000, preparationDays: 14, recognitionTransferCapBps: 1500 }],
    cooldownDays: 14,
  },
  research: { historyWeeksByStar: [4, 12, 52], forecastMinHistoryWeeks: 4 },
  finance: {
    loanOffers: [{ id: 'bank_loan', lenderId: 'bank', rateBpsPerPeriod: 100, periodDays: 28, termDays: 84, maxPrincipalVnd: 100_000_000 }],
    supplierCreditTerms: [{ supplierId: 'noodle_supplier', maxPaymentTermDays: 14 }],
  },
}
export const fixtureBetaMatchState: MatchState = {
  ...inventoryCaseState,
  contentVersion: fixtureBetaContent.contentVersion,
  marketMemory: fixtureBetaMarketMemory,
  scoring: { ...fixtureBetaScoring, weeks: [] },
  techState: { profile: 'S3', durationWeeks: 52, companies: [{
    companyId: 'company_player', capacityLevel: 1, capacityUpgradeWeek: 0, everOwnedActiveFamilies: [], products: [],
    shop: { week: 1, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0, offers: [
      { offerId: 'offer_1', slot: 1, generatedWeek: 1, refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_dms', targetStars: 1, priceVnd: 18_750_000 },
      ...([2, 3, 4, 5] as const).map(slot => ({ offerId: `offer_${slot}`, slot, generatedWeek: 1, refreshIndex: 0, status: 'EMPTY' as const, reason: 'NO_ELIGIBLE_PRODUCT' as const })),
    ] },
  }] },
  channelsState: { companies: [{
    companyId: 'company_player', retailSites: [], ownedShelfLots: [], onlineOrders: [],
    onlineChannels: [{ companyId: 'company_player', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }],
    channelMix: [{ skuId: 'noodle_cup', gtBps: 8000, ownedStoreBps: 0, marketplaceBps: 2000, d2cBps: 0 }],
    onlinePrices: [{ skuId: 'noodle_cup', kind: 'MARKETPLACE', priceVnd: 13_000 }],
  }] },
  riskState: {
    settings: { disruptionEnabled: false, cyberEnabled: true, hazardsEnabled: true, peace: false },
    companies: [{ companyId: 'company_player', lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: null,
      counterWindow: { resolveRound: 1, equipmentThroughRound: 0, counters: [] }, incidents: [],
      insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] } }],
    seasonWindows: [{ startRound: 5, endRound: 10 }], hazardSchedule: [], cardResolutions: [],
  },
  sectorState: { matchId: 'match_inventory', day: 0, companies: [{ companyId: 'company_player', currentCategoryId: 'C07', activeProject: null,
    lastCompletedDay: null, recognition: [{ categoryId: 'C07', recognitionBps: 10_000, lastActiveDay: 0, evaluatedDay: 0 }] }] },
  researchState: { matchId: 'match_inventory', throughRound: 0, companies: [{ companyId: 'company_player', throughRound: 0, history: [] }] },
  financeState: { companies: [{ companyId: 'company_player', creditLimits: { receivableLimitVnd: 50_000_000, payableLimitVnd: 50_000_000 },
    loans: [{ id: 'loan_1', companyId: 'company_player', lenderId: 'bank', principalVnd: 100_000_000, outstandingPrincipalVnd: 100_000_000,
      outstandingInterestVnd: 0, rateBpsPerPeriod: 100, periodDays: 28, openedDay: 0, dueDay: 84, lastAccruedDay: 0, interestRemainder: 0 }],
    supplierCredits: [] }] },
}
