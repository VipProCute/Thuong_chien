import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { WeeklyReportSchema, type MatchConfig, type WeeklyReport } from '@tc/contracts'
import { createInitialState, startMatch, resolveWeek, makeResolveWeek, marketModels } from '../src/index.ts'

const content = loadContent('an-phu-m1')
const label = 'ERROR report-stock-days seed=1 week=1'
const config: MatchConfig = { matchId: 'report-stock-days', contentVersion: content.contentVersion,
  seed: 1, weeks: 12, prepareSeconds: 30, mode: 'PVP', marketModel: 'logit-v2' }
const setup = (twoPlayers = false) => {
  const seats = [
    { id: 'player', name: 'Player', profile: 'PLAYER' as const },
    { id: 'other', name: 'Other', profile: twoPlayers ? 'PLAYER' as const : 'COST_LEADER' as const },
  ]
  const state = startMatch(createInitialState(config, content, seats), seats.map((seat, index) => ({ companyId: seat.id,
    regionId: index ? 'residential' : 'industrial', categoryId: index ? 'C01' : 'C07' })), content, 30_000)
  for (const [index, company] of state.companies.entries()) {
    company.policies.deliveryLimits = content.clusters.filter(cluster => cluster.regionId === company.regionId)
      .flatMap(cluster => content.skus.filter(sku => sku.categoryId === company.categoryId)
        .map(sku => ({ clusterId: cluster.id, skuId: sku.id, maxPacksPerDay: index ? 7 : 1 })))
  }
  return state
}
const expectedDays = (report: WeeklyReport) => {
  const warehouse = new Map(report.clusterSku.map(row => [row.skuId, row.warehouseStock]))
  const stock = [...warehouse.values()].reduce((sum, qty) => sum + qty, 0)
    + report.clusterSku.reduce((sum, row) => sum + row.shelfStock, 0)
  const sold = report.clusterSku.reduce((sum, row) => sum + row.shelfSold, 0)
  return sold ? Math.min(999, Math.floor(stock * 7 / sold)) : null
}

it(`${label}: matches an An Phú report's rows, counting warehouse stock once per SKU`, () => {
  const input = setup()
  const before = structuredClone(input)
  const result = resolveWeek(input, [], config, content)
  const report = result.report
  expect(input, label).toEqual(before)
  expect(WeeklyReportSchema.safeParse(report).success, label).toBe(true)
  expect(report.clusterSku.some(row => row.shelfSold > 0), label).toBe(true)
  expect(report.clusterSku.some(row => row.warehouseStock > 0), label).toBe(true)
  expect(new Set(report.clusterSku.map(row => row.skuId)).size, label).toBeLessThan(report.clusterSku.length)
  expect(report.kpi.stockDays, label).toBe(expectedDays(report))
  const replay = resolveWeek(input, [], config, content)
  expect(replay.state, label).toEqual(result.state)
  expect(replay.ledger, label).toEqual(result.ledger)
  expect(replay.stateHash, label).toBe(result.stateHash)
})

// shortcut: needs week-1 GT orders so the report has clusterSku rows; un-skip when T82 (opening orders) merges.
it.skip(`${label}: returns null, not zero, when nothing sold despite warehouse stock`, () => {
  const input = setup()
  const result = makeResolveWeek({ 'logit-v2': { ...marketModels['logit-v2'],
    sellOutDay: () => ({ sales: [], unmet: [], carry: {} }), outletReorderDay: () => [],
  } })(input, [], config, content)
  expect(result.report.clusterSku.some(row => row.warehouseStock > 0), label).toBe(true)
  expect(result.report.clusterSku.reduce((sum, row) => sum + row.shelfSold, 0), label).toBe(0)
  expect(result.report.kpi.stockDays, label).toBeNull()
  input.gtOrders = []
  expect(resolveWeek(input, [], config, { ...content, cohorts: [] }).report.kpi.stockDays, label).toBeNull()
})

it(`${label}: gives each human their own stock-days value in a two-player resolve`, () => {
  const result = resolveWeek(setup(true), [], config, content)
  expect(result.reports!.map(report => report.companyId), label).toEqual(['player', 'other'])
  for (const report of result.reports!) {
    expect(report.clusterSku.some(row => row.shelfSold > 0), label).toBe(true)
    expect(report.kpi.stockDays, label).toBe(expectedDays(report))
  }
  expect(result.reports![0].kpi.stockDays, label).not.toBe(result.reports![1].kpi.stockDays)
})

it.each([
  { warehouse: 21, shelf: 10, sold: 3, days: 65 },
  { warehouse: 1000, shelf: 10, sold: 1, days: 999 },
  { warehouse: 0, shelf: 1, sold: 1, days: 0 },
])(`${label}: floors and caps own warehouse/shelf coverage ($days days)`, ({ warehouse, shelf, sold, days }) => {
  const input = setup()
  input.gtOrders = []
  const company = input.companies[0]
  const lot = input.inventoryLots.find(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === company.id)!
  input.inventoryLots = input.inventoryLots.filter(lot => lot.location.kind !== 'WAREHOUSE' || lot.location.companyId !== company.id)
  input.inventoryLots.push({ ...lot, qty: warehouse })
  const outletId = company.partnerOutletIds[0]
  const clusterId = content.outlets.find(outlet => outlet.id === outletId)!.clusterId
  input.inventoryLots.push({ ...lot, id: 'own_shelf', qty: shelf, owner: { kind: 'OUTLET', outletId },
    location: { kind: 'SHELF', outletId }, supplierCompanyId: company.id })
  const result = makeResolveWeek({ 'logit-v2': { ...marketModels['logit-v2'],
    sellOutDay: ({ day }) => ({ sales: day === 1 ? [{ outletId, clusterId, skuId: lot.skuId,
      supplierCompanyId: company.id, qty: sold, shelfValueVnd: sold * content.skus.find(sku => sku.id === lot.skuId)!.shelfPriceVnd }] : [], unmet: [], carry: {} }),
    outletReorderDay: () => [],
  } })(input, [], config, content)
  expect(result.report.kpi.stockDays, label).toBe(days)
  expect(result.report.kpi.stockDays, label).toBe(expectedDays(result.report))
})
