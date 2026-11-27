import type { Content } from './content.ts'
import type { Command } from './commands.ts'
import type { MatchConfig, MatchState } from './state.ts'
import type { MarketNews } from './report.ts'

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
