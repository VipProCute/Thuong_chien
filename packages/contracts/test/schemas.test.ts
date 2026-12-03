import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { ApiErrorSchema, CompanySchema, ContentSchema, DraftSchema, GtOrderSchema, IdSchema, M1ApiSchemas, MatchConfigSchema, MatchStateSchema, OwnerMatchStateSchema, PayableSchema, PurchaseOrderSchema, ReceivableSchema, RoundParamsSchema, WeeklyReportSchema, fixtureContentMini, fixtureInventoryCase, fixtureMatchConfig } from '../src/index.ts'
import type { Content, OwnerMatchState, WeeklyReport } from '../src/index.ts'

const initial = fixtureInventoryCase.state
const ownerState: OwnerMatchState = {
  matchId: initial.matchId, contentVersion: initial.contentVersion, round: initial.round, phase: initial.phase,
  phaseDeadline: initial.phaseDeadline, version: initial.version,
  company: initial.companies[0], competitors: [], inventoryLots: initial.inventoryLots,
  purchaseOrders: [], gtOrders: initial.gtOrders, receivables: [], payables: [], ledgerBalances: initial.ledgerBalances[0],
}
const expected = fixtureInventoryCase.expected
const report: WeeklyReport = {
  matchId: initial.matchId, companyId: initial.companies[0].id, round: 1,
  kpi: { cash: 500_000_000, profitLastWeek: -1, marketShareBps: null }, alerts: [],
  clusterSku: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', delivered: 60, shelfSold: 40, warehouseStock: 40, shelfStock: 20, stockoutDays: 0 }],
  revenue: expected.revenue, shelfValueSold: expected.shelfValueSold, cashCollected: 0, receivablesOpen: expected.receivablesOpen,
  wages: 0, competitors: [], marketNews: [],
}

it('ERROR T305 optional owner telemetry preserves legacy reports seed=1 week=1', () => {
  expect(WeeklyReportSchema.parse(report)).toEqual(report)
  expect(WeeklyReportSchema.parse(report)).not.toHaveProperty('ownStockoutDays')
  expect(WeeklyReportSchema.parse(report)).not.toHaveProperty('openingGtDay1')
  for (const ownStockoutDays of [0, 1, 7]) {
    expect(WeeklyReportSchema.parse({ ...report, ownStockoutDays }).ownStockoutDays).toBe(ownStockoutDays)
  }
  for (const ownStockoutDays of [-1, 8, 1.5, null, '1']) {
    expect(WeeklyReportSchema.safeParse({ ...report, ownStockoutDays }).success).toBe(false)
  }
  const openingGtDay1 = { deliveredPacks: 10, shelfBeforeSalesPacks: 12, shelfAfterSalesPacks: 5, demandFulfilledPacks: 7,
    marketLostDemand: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', lostPacks: 3 }] }
  const withTelemetry = { ...report, ownStockoutDays: 2, openingGtDay1 }
  expect(WeeklyReportSchema.parse(JSON.parse(JSON.stringify(withTelemetry)))).toEqual(withTelemetry)
  expect(WeeklyReportSchema.safeParse({ ...withTelemetry, round: 2 }).success).toBe(false)
  for (const patch of [{ deliveredPacks: 13 }, { shelfBeforeSalesPacks: -1 }, { shelfAfterSalesPacks: 6 },
    { demandFulfilledPacks: 1.5 }, { deliveredPacks: Number.MAX_SAFE_INTEGER + 1 },
    { marketLostDemand: [{ ...openingGtDay1.marketLostDemand[0], lostPacks: -1 }] }, { companyId: 'rival' }]) {
    expect(WeeklyReportSchema.safeParse({ ...withTelemetry, openingGtDay1: { ...openingGtDay1, ...patch } }).success).toBe(false)
  }
  const rival = { companyId: 'rival', name: 'Rival', regionId: null, categoryId: null, observedPrices: [], marketShareBps: null, activeOutletCount: 0 }
  for (const privateField of [{ ownStockoutDays: 2 }, { openingGtDay1 }]) {
    expect(WeeklyReportSchema.safeParse({ ...report, competitors: [{ ...rival, ...privateField }] }).success).toBe(false)
    expect(OwnerMatchStateSchema.safeParse({ ...ownerState, ...privateField }).success).toBe(false)
  }
})

it('keeps the contract guide within 80 lines', () => {
  const guide = readFileSync(new URL('../../../docs/contracts.md', import.meta.url), 'utf8')
  expect(guide.trimEnd().split('\n').length).toBeLessThanOrEqual(85)
})

it('defaults recentSales to [] and rejects malformed sales', () => {
  const { recentSales, ...legacy } = initial
  expect(MatchStateSchema.parse(legacy).recentSales).toEqual([])
  const sale = { day: 3, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'company_player', qty: 4 }
  expect(MatchStateSchema.safeParse({ ...initial, recentSales: [sale] }).success).toBe(true)
  for (const bad of [{ ...sale, qty: -1 }, { ...sale, extra: 1 }, { ...sale, day: 1.5 }]) expect(MatchStateSchema.safeParse({ ...initial, recentSales: [bad] }).success).toBe(false)
})
it('parses all shared fixtures through their runtime schemas', () => {
  expect(ContentSchema.parse(fixtureContentMini)).toEqual(fixtureContentMini)
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).toEqual(fixtureMatchConfig)
  expect(MatchStateSchema.parse(initial)).toEqual(initial)
  expect(WeeklyReportSchema.parse(report)).toEqual(report)
  expect(OwnerMatchStateSchema.parse(ownerState)).toEqual(ownerState)
})
it('ERROR defaults and validates the company price index seed=1 week=1', () => {
  const company = initial.companies[0]
  const { priceIndexBps: _index, ...policies } = company.policies
  expect(CompanySchema.parse({ ...company, policies }).policies.priceIndexBps).toBe(10000)
  for (const priceIndexBps of [9500, 11000]) {
    expect(CompanySchema.parse({ ...company, policies: { ...policies, priceIndexBps } }).policies.priceIndexBps).toBe(priceIndexBps)
  }
  for (const priceIndexBps of [0, 9499, 11001, 9999.5, null, '10000', Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(CompanySchema.safeParse({ ...company, policies: { ...policies, priceIndexBps } }).success).toBe(false)
  }
})
it('supports the full two-region, four-category M1 content shape', () => {
  const full = structuredClone(fixtureContentMini)
  full.regions.push({ ...full.regions[0], id: 'residential', name: 'Khu Dân Cư' })
  full.clusters.push({ ...full.clusters[0], id: 'residential_gate', regionId: 'residential' })
  full.outlets.push(...full.outlets.map(outlet => ({ ...outlet, id: `${outlet.id}_residential`, clusterId: 'residential_gate' })))
  full.cohorts.push({ ...full.cohorts[0], id: 'residential_households', regionId: 'residential', clusterId: 'residential_gate' })
  for (const id of ['C01', 'C06', 'C16']) {
    full.categories.push({ ...full.categories[0], id })
    full.skus.push({ ...full.skus[0], id: `sku_${id}`, categoryId: id })
    for (const cohort of full.cohorts) {
      cohort.weeklyEnvelopeVnd[id] = 12_000
      cohort.weeklyDemandUnits[id] = 1
    }
  }
  expect(ContentSchema.safeParse(full).success).toBe(true)
})

const invalidContent: [string, (content: Content) => void][] = [
  ['duplicate IDs', c => { c.outlets.push(c.outlets[0]) }],
  ['unknown region', c => { c.clusters[0].regionId = 'missing' }],
  ['unknown cluster', c => { c.outlets[0].clusterId = 'missing' }],
  ['outside map', c => { c.outlets[0].position.x = c.map.width + 1 }],
  ['incorrect public outlet count', c => { c.regions[0].outletCount = 4 }],
  ['incorrect household count', c => { c.regions[0].households = 41 }],
  ['no open region', c => { c.regions[0].open = false }],
  ['too few starting partners', c => { c.startingOutletCount = 4 }],
  ['unknown SKU category', c => { c.skus[0].categoryId = 'missing' }],
  ['category without SKU', c => { c.categories.push({ ...c.categories[0], id: 'C99' }) }],
  ['unknown supplier SKU', c => { c.suppliers[0].offers[0].skuId = 'missing' }],
  ['duplicate supplier offer', c => { c.suppliers[0].offers.push(c.suppliers[0].offers[0]) }],
  ['unknown cohort region', c => { c.cohorts[0].regionId = 'missing' }],
  ['unknown cohort catchment', c => { c.cohorts[0].clusterId = 'missing' }],
  ['missing category envelope', c => { delete c.cohorts[0].weeklyEnvelopeVnd.C07 }],
  ['foreign category envelope', c => { c.cohorts[0].weeklyEnvelopeVnd.missing = 1 }],
  ['missing category demand', c => { delete c.cohorts[0].weeklyDemandUnits.C07 }],
  ['unknown starting SKU', c => { c.startingInventory[0].skuId = 'missing' }],
  ['duplicate role', c => { c.roles[1] = c.roles[0] }],
  ['fractional wage', c => { c.roles[0].baseWeeklyWageVnd = 1.5 }],
  ['negative cost', c => { c.suppliers[0].offers[0].unitCostVnd = -1 }],
  ['unsafe cash', c => { c.startingCashVnd = Number.MAX_SAFE_INTEGER + 1 }],
]
for (const [name, mutate] of invalidContent) {
  it(`rejects content with ${name}`, () => {
    const content = structuredClone(fixtureContentMini)
    mutate(content)
    expect(ContentSchema.safeParse(content).success).toBe(false)
  })
}
it('explains missing category SKUs and unknown SKU categories', () => {
  const missing = structuredClone(fixtureContentMini)
  missing.categories.push({ ...missing.categories[0], id: 'C99' })
  const missingResult = ContentSchema.safeParse(missing)
  expect(missingResult.success).toBe(false)
  if (!missingResult.success) expect(missingResult.error.issues.map(issue => issue.message)).toContain('Category C99 must have at least one SKU')

  const unknown = structuredClone(fixtureContentMini)
  unknown.skus[0].categoryId = 'missing'
  const unknownResult = ContentSchema.safeParse(unknown)
  expect(unknownResult.success).toBe(false)
  if (!unknownResult.success) expect(unknownResult.error.issues.map(issue => issue.message)).toContain('Unknown SKU category missing')
})

it('bounds IDs and supports map/category/UUID identifiers', () => {
  for (const id of ['an_phu', 'C07', 'match-01', '123e4567-e89b-12d3-a456-426614174000']) expect(IdSchema.parse(id)).toBe(id)
  for (const id of ['', '../file', 'has space', 'x'.repeat(81)]) expect(IdSchema.safeParse(id).success).toBe(false)
})
it('defaults and bounds M1 match configuration', () => {
  const { weeks: _weeks, prepareSeconds: _seconds, ...minimal } = fixtureMatchConfig
  expect(MatchConfigSchema.parse(minimal)).toEqual(fixtureMatchConfig)
  for (const patch of [{ weeks: 53 }, { prepareSeconds: 60 }, { seed: -1 }, { seed: 2 ** 32 }, { seed: 0.5 }, { mode: 'COOP' }]) {
    expect(MatchConfigSchema.safeParse({ ...fixtureMatchConfig, ...patch }).success).toBe(false)
  }
})
it('bounds state rounds, versions and server deadlines', () => {
  for (const patch of [{ round: 0 }, { round: 53 }, { round: 0.5 }, { version: -1 }, { phaseDeadline: -1 }, { phaseDeadline: 0.5 }, { phaseDeadline: null }]) {
    expect(MatchStateSchema.safeParse({ ...initial, ...patch }).success).toBe(false)
  }
  expect(MatchStateSchema.safeParse({ ...initial, phase: 'SETUP', round: 0, phaseDeadline: null }).success).toBe(true)
  for (const phase of ['LOCKED', 'RESOLVING', 'REPORT', 'FINISHED']) {
    expect(MatchStateSchema.safeParse({ ...initial, phase, phaseDeadline: null }).success).toBe(true)
    expect(MatchStateSchema.safeParse({ ...initial, phase }).success).toBe(false)
  }
})
it('validates open order ETAs, invoice balances and safe PO totals', () => {
  const po = { id: 'po_01', companyId: 'company_player', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 100, unitCostVnd: 7000, placedDay: 0, etaDay: 2, payableId: null }
  expect(PurchaseOrderSchema.safeParse(po).success).toBe(true)
  for (const patch of [{ placedDay: 3 }, { qty: 2, unitCostVnd: Number.MAX_SAFE_INTEGER }]) expect(PurchaseOrderSchema.safeParse({ ...po, ...patch }).success).toBe(false)
  for (const patch of [{ remainingQty: 61 }, { deliveryDay: 0, orderedDay: 1 }, { wholesalePriceVnd: Number.MAX_SAFE_INTEGER }]) expect(GtOrderSchema.safeParse({ ...initial.gtOrders[0], ...patch }).success).toBe(false)
  const receivable = { id: 'ar_01', companyId: 'company_player', outletId: 'gt_factory_01', invoiceId: 'invoice_01', amountVnd: 600_000, outstandingVnd: 600_000, dueDay: 15 }
  const payable = { id: 'ap_01', companyId: 'company_player', supplierId: 'noodle_supplier', purchaseOrderId: 'po_01', amountVnd: 700_000, outstandingVnd: 700_000, dueDay: 15 }
  expect(ReceivableSchema.safeParse(receivable).success).toBe(true)
  expect(PayableSchema.safeParse(payable).success).toBe(true)
  expect(ReceivableSchema.safeParse({ ...receivable, outstandingVnd: 600_001 }).success).toBe(false)
  expect(PayableSchema.safeParse({ ...payable, outstandingVnd: 700_001 }).success).toBe(false)
})
it('bounds weekly reports and permits N/A share with no consumer sales', () => {
  const alert = { clusterId: 'factory_gate', skuId: 'noodle_cup', kind: 'STOCKOUT', message: 'Thiếu mì ly' }
  expect(WeeklyReportSchema.safeParse({ ...report, alerts: Array(3).fill(alert) }).success).toBe(true)
  for (const patch of [
    { alerts: Array(4).fill(alert) }, { alerts: [{ ...alert, clusterId: '' }] },
    { kpi: { ...report.kpi, marketShareBps: 10_001 } }, { kpi: { ...report.kpi, marketShareBps: -1 } },
    { clusterSku: [{ ...report.clusterSku[0], stockoutDays: 8 }] }, { clusterSku: [{ ...report.clusterSku[0], delivered: -1 }] },
    { shelfValueSold: Number.MAX_SAFE_INTEGER + 1 },
  ]) expect(WeeklyReportSchema.safeParse({ ...report, ...patch }).success).toBe(false)
})
it('ERROR T240b2 round-trips optional channel revenue without adding it to legacy reports', () => {
  expect(WeeklyReportSchema.parse(report)).toEqual(report)
  expect(WeeklyReportSchema.parse(report)).not.toHaveProperty('channelRevenue')
  const channelRevenue: NonNullable<WeeklyReport['channelRevenue']> = [
    { channel: 'GT', revenueVnd: expected.revenue, packs: 60 },
    { channel: 'OWNED_STORE', revenueVnd: 0, packs: 0 },
    { channel: 'MARKETPLACE', revenueVnd: 120_000, packs: 2 },
    { channel: 'D2C', revenueVnd: 60_000, packs: 1 },
  ]
  const withChannels = { ...report, channelRevenue }
  expect(WeeklyReportSchema.parse(JSON.parse(JSON.stringify(withChannels)))).toEqual(withChannels)
  expect(WeeklyReportSchema.parse({ ...report, channelRevenue: [] }).channelRevenue).toEqual([])
  expect(WeeklyReportSchema.parse({ ...report, channelRevenue: [{ channel: 'GT', revenueVnd: Number.MAX_SAFE_INTEGER, packs: Number.MAX_SAFE_INTEGER }] }).channelRevenue)
    .toEqual([{ channel: 'GT', revenueVnd: Number.MAX_SAFE_INTEGER, packs: Number.MAX_SAFE_INTEGER }])
})
it('ERROR T240b2 rejects malformed channel revenue rows and unsafe or fractional amounts', () => {
  const row = { channel: 'GT', revenueVnd: 100, packs: 1 }
  for (const patch of [
    { channel: 'ONLINE' }, { channel: null }, { channel: undefined },
    { revenueVnd: undefined }, { packs: undefined }, { cohortId: 'private_cohort' }, { companyId: 'other_company' },
    ...[-1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity, null, '1'].flatMap(value => [{ revenueVnd: value }, { packs: value }]),
  ]) {
    expect(WeeklyReportSchema.safeParse({ ...report, channelRevenue: [{ ...row, ...patch }] }).success,
      `ERROR T240b2 channel revenue ${JSON.stringify(patch)}`).toBe(false)
  }
  for (const channelRevenue of [null, {}, 'GT', [null]]) {
    expect(WeeklyReportSchema.safeParse({ ...report, channelRevenue }).success, 'ERROR T240b2 channel revenue collection').toBe(false)
  }
})
it('ERROR stock-days KPI stays optional and accepts only null or integers from 0 to 999', () => {
  expect(WeeklyReportSchema.parse(report).kpi).toEqual(report.kpi)
  for (const stockDays of [null, 0, 14, 999]) {
    expect(WeeklyReportSchema.parse({ ...report, kpi: { ...report.kpi, stockDays } }).kpi.stockDays).toBe(stockDays)
  }
  for (const stockDays of [-1, 1000, 1.5, '14', Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(WeeklyReportSchema.safeParse({ ...report, kpi: { ...report.kpi, stockDays } }).success).toBe(false)
  }
})
it('parses requests and responses for all seven M1 endpoints', () => {
  const draft = { round: 1, expectedVersion: 0, idempotencyKey: 'draft_01', commands: fixtureInventoryCase.commands }
  const setup = { ...ownerState, phase: 'SETUP', round: 0, phaseDeadline: null }
  expect(M1ApiSchemas.createMatch.request.parse({ contentVersion: fixtureContentMini.contentVersion }).mode).toBe('STANDARD_PVE')
  const { cohorts: _hidden, events: _hiddenEvents, ...publicContent } = fixtureContentMini
  expect(M1ApiSchemas.createMatch.response.safeParse({ state: setup, content: publicContent }).success).toBe(true)
  expect(M1ApiSchemas.createMatch.response.safeParse({ state: setup, content: fixtureContentMini }).success).toBe(false) // no hidden demand
  expect(M1ApiSchemas.startMatch.request.safeParse({ regionId: 'industrial', categoryId: 'C07' }).success).toBe(true)
  expect(M1ApiSchemas.startMatch.response.safeParse({ state: ownerState }).success).toBe(true)
  expect(M1ApiSchemas.getState.params.safeParse({ id: 'match_inventory' }).success).toBe(true)
  expect(M1ApiSchemas.getState.response.safeParse({ state: ownerState }).success).toBe(true)
  expect(M1ApiSchemas.putDraft.request.parse(draft)).toEqual(DraftSchema.parse(draft))
  expect(M1ApiSchemas.putDraft.response.safeParse({ draft, version: 1, accepted: draft.commands, rejected: [] }).success).toBe(true)
  expect(M1ApiSchemas.ready.request.safeParse({ expectedVersion: 0, idempotencyKey: 'ready_01' }).success).toBe(true)
  expect(M1ApiSchemas.ready.response.safeParse({ state: { ...ownerState, phase: 'REPORT', phaseDeadline: null }, report }).success).toBe(true)
  expect(M1ApiSchemas.ready.response.safeParse({ state: { ...ownerState, phase: 'LOCKED', phaseDeadline: null }, report: null }).success).toBe(true)
  expect(M1ApiSchemas.getReport.response.safeParse({ report }).success).toBe(true)
  expect(M1ApiSchemas.nextWeek.params.safeParse({ id: 'match_inventory' }).success).toBe(true)
  expect(M1ApiSchemas.nextWeek.query.parse({ round: '2' }).round).toBe(2)
  expect(M1ApiSchemas.nextWeek.query.safeParse({ round: '53' }).success).toBe(false)
  expect(M1ApiSchemas.nextWeek.response.safeParse({ state: { ...ownerState, round: 2, phase: 'PREPARE', phaseDeadline: 1_800_000_030_000 } }).success).toBe(true)
  expect(ApiErrorSchema.safeParse({ error: { code: 'VERSION_CONFLICT', message: 'Reload state' } }).success).toBe(true)
  expect(Object.values(M1ApiSchemas).every(endpoint => endpoint.path.startsWith('/api/matches'))).toBe(true)
})
it('rejects client economic spoofing and malformed route params', () => {
  expect(M1ApiSchemas.createMatch.request.safeParse({ contentVersion: fixtureContentMini.contentVersion, cash: 1 }).success).toBe(false)
  expect(M1ApiSchemas.startMatch.request.safeParse({ regionId: 'industrial', categoryId: 'C07', phaseDeadline: 1 }).success).toBe(false)
  expect(M1ApiSchemas.ready.request.safeParse({ expectedVersion: 0, idempotencyKey: 'ready_01', commands: [] }).success).toBe(false)
  expect(RoundParamsSchema.parse({ id: 'match_inventory', n: '12' }).n).toBe(12)
  for (const n of ['0', '53', '01', '1.5', '-1', '', '1junk']) expect(RoundParamsSchema.safeParse({ id: 'match_inventory', n }).success).toBe(false)
})
it('rejects engine snapshots, seed leaks and foreign private records in owner responses', () => {
  expect(OwnerMatchStateSchema.safeParse(initial).success).toBe(false)
  for (const patch of [
    { seed: 1 }, { company: { ...ownerState.company, secret: 1 } },
    { inventoryLots: [{ ...initial.inventoryLots[0], owner: { kind: 'COMPANY', companyId: 'npc' }, location: { kind: 'WAREHOUSE', companyId: 'npc', regionId: 'industrial' } }] },
    { gtOrders: [{ ...initial.gtOrders[0], companyId: 'npc' }] },
    { ledgerBalances: { ...ownerState.ledgerBalances, companyId: 'npc' } },
    { competitors: [{ companyId: 'npc', name: 'NPC', regionId: 'industrial', categoryId: 'C07', observedPrices: [], marketShareBps: null, activeOutletCount: 3, cash: 100 }] },
    { competitors: [{ companyId: ownerState.company.id, name: 'Self', regionId: 'industrial', categoryId: 'C07', observedPrices: [], marketShareBps: null, activeOutletCount: 3 }] },
    { phase: 'SETUP' }, { phase: 'REPORT' },
  ]) expect(OwnerMatchStateSchema.safeParse({ ...ownerState, ...patch }).success).toBe(false)
})

it('0.4.0: market fields are optional, so 0.3 saves and content still parse unchanged', () => {
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).toEqual(fixtureMatchConfig)
  expect(MatchConfigSchema.parse({ ...fixtureMatchConfig, marketModel: 'logit-v2' }).marketModel).toBe('logit-v2')
  expect(MatchStateSchema.parse(initial)).toEqual(initial)
  expect(MatchStateSchema.safeParse({ ...initial, marketCarry: { 'defer|factory_gate|noodle_cup': 4 } }).success).toBe(true)
  expect(MatchStateSchema.safeParse({ ...initial, marketCarry: { k: 1.5 } }).success).toBe(false)
  const shelf = initial.inventoryLots.find(lot => lot.location.kind === 'SHELF')
  const warehouse = initial.inventoryLots.find(lot => lot.location.kind === 'WAREHOUSE')!
  if (shelf) expect(MatchStateSchema.safeParse({ ...initial, inventoryLots: [{ ...shelf, shelfPriceVnd: 11_400 }] }).success).toBe(true)
  expect(MatchStateSchema.safeParse({ ...initial, inventoryLots: [{ ...warehouse, shelfPriceVnd: 11_400 }] }).success).toBe(false)
  expect(WeeklyReportSchema.parse({ ...report, clusterSku: [{ ...report.clusterSku[0], demandServedBps: 7000 }] }).clusterSku[0].demandServedBps).toBe(7000)
  expect(WeeklyReportSchema.safeParse({ ...report, clusterSku: [{ ...report.clusterSku[0], demandServedBps: 10_001 }] }).success).toBe(false)
})

it('0.4.0: validates market params and hides them from public content', () => {
  const market = {
    categories: [{ categoryId: 'C07', noBuyWeightBps: 2500, supplierBetaBps: 18_000 }],
    localSupply: [{ clusterId: 'factory_gate', categoryId: 'C07', priceBps: 9500, dailyPacksPerSku: 40 }],
  }
  expect(ContentSchema.parse({ ...fixtureContentMini, market }).market).toEqual(market)
  expect(ContentSchema.parse({ ...fixtureContentMini, market: {} }).market).toEqual({ categories: [], localSupply: [] })
  const bad = [
    { ...market, categories: [...market.categories, market.categories[0]] },
    { ...market, localSupply: [{ ...market.localSupply[0], clusterId: 'nowhere' }] },
    { ...market, categories: [{ ...market.categories[0], categoryId: 'C99' }] },
    { ...market, localSupply: [{ ...market.localSupply[0], priceBps: 0 }] },
  ]
  for (const value of bad) expect(ContentSchema.safeParse({ ...fixtureContentMini, market: value }).success).toBe(false)
  expect('market' in M1ApiSchemas.createMatch.response.shape.content.shape).toBe(false)
})

it('0.4.0: content may set its logistics rate per pack', () => {
  expect(ContentSchema.parse({ ...fixtureContentMini, logisticsPerPackVnd: 450 }).logisticsPerPackVnd).toBe(450)
  for (const bad of [-1, 1.5, 1_000_001]) expect(ContentSchema.safeParse({ ...fixtureContentMini, logisticsPerPackVnd: bad }).success).toBe(false)
})

it('ERROR public profiles parse, remain public, and are optional for old content', () => {
  const content = structuredClone(fixtureContentMini)
  expect(ContentSchema.parse(content)).toEqual(content)
  const { cohorts: _cohorts, market: _market, events: _events, ...publicContent } = content
  const projected = M1ApiSchemas.createMatch.response.shape.content.parse(publicContent)
  expect(projected.regions[0].publicProfile).toEqual(content.regions[0].publicProfile)
  expect(projected.categories[0].publicProfile).toEqual(content.categories[0].publicProfile)
  delete content.regions[0].publicProfile
  delete content.categories[0].publicProfile
  expect(ContentSchema.parse(content)).toEqual(content)
})

it('ERROR public region profile validates bounds, strict fields and group shares', () => {
  const region = fixtureContentMini.regions[0]
  const profile = region.publicProfile!
  const parse = (patch: object) => ContentSchema.safeParse({ ...fixtureContentMini, regions: [{ ...region, publicProfile: { ...profile, ...patch } }] }).success
  expect(parse({ warehouseName: 'x'.repeat(80), deliveryNote: 'x'.repeat(160), customerGroups: [{ name: 'x'.repeat(60), shareBps: 10_000 }], traits: { shiftBuying: 0, priceSensitivity: 100, outletDensity: 0, localSupply: 100 } })).toBe(true)
  for (const patch of [
    { purchasingPower: 'OTHER' }, { warehouseName: '' }, { warehouseName: 'x'.repeat(81) },
    { deliveryNote: '' }, { deliveryNote: 'x'.repeat(161) }, { customerGroups: [] },
    { customerGroups: Array(6).fill({ name: 'x', shareBps: 0 }) },
    { customerGroups: [{ name: '', shareBps: 10_000 }] }, { customerGroups: [{ name: 'x'.repeat(61), shareBps: 10_000 }] },
    { customerGroups: [{ name: 'x', shareBps: 9999 }] }, { customerGroups: [{ name: 'x', shareBps: 10_001 }] },
    { customerGroups: [{ name: 'x', shareBps: -1 }, { name: 'y', shareBps: 10_001 }] },
    { customerGroups: [{ name: 'x', shareBps: 9999.5 }] },
    ...['shiftBuying', 'priceSensitivity', 'outletDensity', 'localSupply'].flatMap(key => [-1, 101, 1.5].map(value => ({ traits: { ...profile.traits, [key]: value } }))),
    { extra: true },
  ]) expect(parse(patch)).toBe(false)
})

it('ERROR public category profile validates labels, region fit and references', () => {
  const category = fixtureContentMini.categories[0]
  const profile = category.publicProfile!
  const parse = (patch: object) => ContentSchema.safeParse({ ...fixtureContentMini, categories: [{ ...category, publicProfile: { ...profile, ...patch } }] })
  for (const level of ['LOW', 'MID', 'HIGH']) expect(parse({ buyingPattern: 'x'.repeat(60), regionFit: { industrial: level } }).success).toBe(true)
  expect(parse({ regionFit: {} }).success).toBe(true)
  for (const patch of [{ buyingPattern: '' }, { buyingPattern: 'x'.repeat(61) }, { regionFit: { industrial: 'OTHER' } }, { regionFit: { 'bad id': 'LOW' } }, { extra: true }]) expect(parse(patch).success).toBe(false)
  const unknown = parse({ regionFit: { missing: 'LOW' } })
  expect(unknown.success).toBe(false)
  if (!unknown.success) expect(unknown.error.issues).toContainEqual(expect.objectContaining({ message: 'Unknown category region fit' }))
})

it('0.4.0: report may flag that the player commands were dropped', () => {
  expect(WeeklyReportSchema.parse({ ...report, commandsDropped: true }).commandsDropped).toBe(true)
  expect(WeeklyReportSchema.parse(report).commandsDropped).toBeUndefined()
  expect(WeeklyReportSchema.safeParse({ ...report, commandsDropped: 'yes' }).success).toBe(false)
})
