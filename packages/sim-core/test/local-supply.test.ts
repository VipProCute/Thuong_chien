import { describe, expect, it, vi } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, mulDivFloor, WeeklyReportSchema, type Content } from '@tc/contracts'
import { makeResolveWeek, marketModels, type MarketModel } from '../src/index.ts'
import { checkInvariants, runMatch } from '../../test-harness/src/index.ts'

const stateWithClosedOrders = () => {
  const state = structuredClone(fixtureInventoryCase.state)
  state.companies[0].partnerOutletIds = []
  return state
}
const localContent = (dailyPacksPerSku = 3): Content => ({
  ...structuredClone(fixtureContentMini),
  market: { categories: [], localSupply: [{ clusterId: 'factory_gate', categoryId: 'C07', priceBps: 9501, dailyPacksPerSku }] },
})
const observe = (content: Content, state = stateWithClosedOrders()) => {
  const baseline = marketModels['logit-v1']
  const sell = vi.fn(baseline.sellOutDay), reorder = vi.fn(baseline.outletReorderDay)
  const resolve = makeResolveWeek({ 'logit-v1': { ...baseline, sellOutDay: sell, outletReorderDay: reorder } })
  return { result: resolve(state, [], fixtureInventoryCase.config, content), sell, reorder }
}

const context = 'seed=1 week=1'

describe('runner local supply', () => {
  it(`ERROR keeps absent and empty local supply identical to the mini economy ${context}`, () => {
    const absent = observe(fixtureContentMini).result
    const empty = observe({ ...fixtureContentMini, market: { categories: [], localSupply: [] } }).result
    expect(empty).toEqual(absent)
    expect(absent.report.clusterSku[0]).toMatchObject({ delivered: 60, shelfSold: 40, warehouseStock: 40, shelfStock: 20, demandServedBps: 10000 })
    expect(absent.report).toMatchObject({ revenue: 600_000, shelfValueSold: 480_000, kpi: { marketShareBps: 10000 } })
    expect(absent.state.inventoryLots.find(lot => lot.location.kind === 'SHELF')?.shelfPriceVnd).toBe(12_000)
    expect(absent.state.marketCarry).toBeDefined()
  })

  it(`ERROR supplies fresh local shelves daily and keeps them out of reorder and sales history ${context}`, () => {
    const content = localContent(), before = structuredClone(content)
    const { result, sell, reorder } = observe(content)
    expect(content).toEqual(before)
    expect(sell).toHaveBeenCalledTimes(7)
    expect(reorder).toHaveBeenCalledTimes(7)
    for (const [call] of sell.mock.calls) {
      expect(call.content).toBe(sell.mock.calls[0][0].content)
      expect(call.content.outlets.filter(outlet => outlet.id === 'local_factory_gate')).toEqual([{
        id: 'local_factory_gate', clusterId: 'factory_gate', position: { x: 0, y: 0 },
        shelfCapacityPacks: Number.MAX_SAFE_INTEGER, creditLimitVnd: 0, storage: 'ambient', receivableDays: 7,
      }])
      expect(call.shelves.filter(shelf => shelf.supplierCompanyId === 'local')).toEqual([{
        outletId: 'local_factory_gate', skuId: 'noodle_cup', supplierCompanyId: 'local', qty: 3,
        shelfPriceVnd: mulDivFloor(12000, 9501, 10000),
        lots: [{ id: `local_local_factory_gate_noodle_cup_${call.day}`, qty: 3, receivedDay: call.day,
          expiryDay: call.day + content.skus[0].expiryDays }],
      }])
    }
    expect(sell.mock.results.flatMap(call => call.value.sales).some(sale => sale.supplierCompanyId === 'local' && sale.qty > 0)).toBe(true)
    for (const [call] of reorder.mock.calls) {
      expect(call.shelves.some(shelf => shelf.supplierCompanyId === 'local')).toBe(false)
      expect(call.recentSales.some(sale => sale.supplierCompanyId === 'local')).toBe(false)
      expect(call.content.outlets.some(outlet => outlet.id === 'local_factory_gate')).toBe(false)
      expect(call.offers.some(offer => offer.companyId === 'local')).toBe(false)
    }
    expect(result.state.recentSales.some(sale => sale.supplierCompanyId === 'local')).toBe(false)
    expect(result.state.inventoryLots.some(lot => lot.supplierCompanyId === 'local')).toBe(false)
  })

  it(`ERROR creates no stock movement, invoices or ledger money for local-only sales ${context}`, () => {
    const input = stateWithClosedOrders()
    input.gtOrders = []
    const baseline = observe(fixtureContentMini, input).result
    const { result, sell } = observe(localContent(), input)
    expect(sell.mock.results.flatMap(call => call.value.sales).some(sale => sale.supplierCompanyId === 'local')).toBe(true)
    expect(result.state.inventoryLots).toEqual(input.inventoryLots)
    for (const key of ['inventoryLots', 'ledgerBalances', 'companies', 'receivables', 'payables', 'purchaseOrders', 'gtOrders', 'recentSales'] as const) {
      expect(result.state[key]).toEqual(baseline.state[key])
    }
    expect(result.ledger).toEqual(baseline.ledger)
    expect(result.report).toMatchObject({ revenue: 0, shelfValueSold: 0, kpi: { marketShareBps: 0 } })
    expect(baseline.report.kpi.marketShareBps).toBeNull()
  })

  it(`ERROR includes local value in share and only LOST demand in the served denominator ${context}`, () => {
    const input = stateWithClosedOrders()
    input.gtOrders[0].qty = input.gtOrders[0].remainingQty = 5
    const { result, sell } = observe(localContent(1), input)
    const sales = sell.mock.results.flatMap(call => call.value.sales)
    const unmet = sell.mock.results.flatMap(call => call.value.unmet)
    const localValue = sales.filter(sale => sale.supplierCompanyId === 'local').reduce((sum, sale) => sum + sale.shelfValueVnd, 0)
    const playerValue = result.report.shelfValueSold
    expect(localValue).toBeGreaterThan(0)
    expect(playerValue).toBeGreaterThan(0)
    expect(result.report.kpi.marketShareBps).toBe(mulDivFloor(playerValue, 10000, playerValue + localValue))
    expect(result.report.kpi.marketShareBps).toBeLessThan(10000)
    expect(result.state.publicSignals[0].marketShareBps).toBe(result.report.kpi.marketShareBps)
    const sold = sales.reduce((sum, sale) => sum + sale.qty, 0)
    const lost = unmet.filter(miss => miss.branch === 'LOST').reduce((sum, miss) => sum + miss.qty, 0)
    expect(lost).toBeGreaterThan(0)
    expect(unmet.some(miss => miss.branch === 'DEFERRED' && miss.qty > 0)).toBe(true)
    expect(result.report.clusterSku[0].demandServedBps).toBe(mulDivFloor(sold, 10000, sold + lost))
    expect(result.report.clusterSku[0].demandServedBps).toBeGreaterThan(0)
    expect(result.report.clusterSku[0].demandServedBps).toBeLessThan(10000)
    expect(WeeklyReportSchema.safeParse(result.report).success).toBe(true)
  })

  it(`ERROR scopes local share to the company's region and category ${context}`, () => {
    const content = localContent()
    content.regions.push({ ...content.regions[0], id: 'other_region', households: 40, outletCount: 0, open: false })
    content.clusters.push({ id: 'other_cluster', regionId: 'other_region', name: 'Other' })
    content.categories.push({ ...content.categories[0], id: 'C01' })
    content.skus.push({ ...content.skus[0], id: 'other_sku', categoryId: 'C01' })
    content.cohorts[0].weeklyEnvelopeVnd.C01 = 12000
    content.cohorts[0].weeklyDemandUnits.C01 = 1
    content.cohorts.push({ ...structuredClone(content.cohorts[0]), id: 'other_cohort', regionId: 'other_region', clusterId: 'other_cluster' })
    content.market!.localSupply = [
      { clusterId: 'other_cluster', categoryId: 'C07', priceBps: 10000, dailyPacksPerSku: 100 },
      { clusterId: 'factory_gate', categoryId: 'C01', priceBps: 10000, dailyPacksPerSku: 100 },
    ]
    const { result, sell } = observe(content)
    expect(sell.mock.results.flatMap(call => call.value.sales).some(sale => sale.supplierCompanyId === 'local')).toBe(true)
    expect(result.report.kpi.marketShareBps).toBe(10000)
  })

  it.each([null, 0])(`ERROR reports served rate %s for no sales without counting deferred demand ${context}`, expected => {
    const model: MarketModel = {
      ...marketModels['logit-v1'],
      sellOutDay: () => ({ sales: [], unmet: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', qty: 2, branch: expected === null ? 'DEFERRED' : 'LOST' }], carry: {} }),
      outletReorderDay: () => [],
    }
    const result = makeResolveWeek({ 'logit-v1': model })(stateWithClosedOrders(), [], fixtureInventoryCase.config, fixtureContentMini)
    expect(result.report.clusterSku[0].demandServedBps).toBe(expected)
    expect(result.report.kpi.marketShareBps).toBeNull()
  })

  it(`ERROR creates shelves for every category SKU but only one pseudo-outlet per cluster ${context}`, () => {
    const content = localContent()
    content.skus.push({ ...content.skus[0], id: 'second_sku' })
    content.categories.push({ id: 'cold_category', name: 'Cold', standardUnit: 'pack', storage: 'chilled' })
    content.skus.push({ ...content.skus[0], id: 'cold_sku', categoryId: 'cold_category' })
    content.market!.localSupply.push({ clusterId: 'factory_gate', categoryId: 'cold_category', dailyPacksPerSku: 2, priceBps: 11000 })
    const sell = vi.fn<MarketModel['sellOutDay']>(() => ({ sales: [], unmet: [], carry: {} }))
    const model = { ...marketModels['logit-v1'], sellOutDay: sell, outletReorderDay: () => [] }
    makeResolveWeek({ 'logit-v1': model })(stateWithClosedOrders(), [], fixtureInventoryCase.config, content)
    for (const [call] of sell.mock.calls) {
      expect(call.content.outlets.filter(outlet => outlet.id === 'local_factory_gate')).toHaveLength(1)
      expect(call.content.outlets.find(outlet => outlet.id === 'local_factory_gate')?.storage).toBe('chilled')
      expect(call.shelves.filter(shelf => shelf.supplierCompanyId === 'local').map(shelf => [shelf.skuId, shelf.qty, shelf.shelfPriceVnd])).toEqual([
        ['noodle_cup', 3, 11401], ['second_sku', 3, 11401], ['cold_sku', 2, 13200],
      ])
    }
  })

  it(`ERROR checks local economy and reprojections with the injected match model seed=1 week=2`, () => {
    const model: MarketModel = { ...marketModels['logit-v1'], id: 'local-test', outletReorderDay: () => [] }
    const result = runMatch({ seed: 1, weeks: 2, content: localContent(), model: model.id, models: { [model.id]: model }, player: { policy: () => [] } })
    expect(result.model).toBe(model.id)
    expect(result.models?.[model.id]).toBe(model)
    expect(result.reports[0].clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBeGreaterThan(0)
    expect(result.reports[0].kpi.marketShareBps).toBeGreaterThan(0)
    expect(result.reports[0].kpi.marketShareBps).toBeLessThan(10000)
    expect(result.states[1].publicSignals.find(signal => signal.companyId === 'player')?.marketShareBps).toBe(result.reports[0].kpi.marketShareBps)
    expect(result.states.slice(1).every(state => state.gtOrders.length === 0)).toBe(true)
    expect(checkInvariants(result)).toEqual([])
  })

  it(`ERROR rejects noninteger market carry and changed persisted shelf prices seed=1 week=2`, () => {
    const model: MarketModel = {
      ...marketModels['logit-v1'], id: 'no-sales', sellOutDay: () => ({ sales: [], unmet: [], carry: {} }),
      outletReorderDay: ({ day, offers }) => day === 1 ? [{ ...offers[0], clusterId: 'factory_gate', qty: 2, shelfPriceVnd: 9000 }] : [],
    }
    const result = runMatch({ seed: 1, weeks: 2, content: localContent(), model: model.id, models: { [model.id]: model } })
    expect(checkInvariants(result)).toEqual([])
    const shelf = result.states[1].inventoryLots.find(lot => lot.location.kind === 'SHELF')!
    expect(shelf?.shelfPriceVnd).toBeDefined()
    const persisted = result.states[2].inventoryLots.find(lot => lot.id === shelf.id)!
    expect(persisted.shelfPriceVnd).toBe(shelf.shelfPriceVnd)
    persisted.shelfPriceVnd! += 1
    result.states[2].marketCarry = { invalid: Number.MAX_SAFE_INTEGER + 1 }
    const errors = checkInvariants(result)
    expect(errors.some(error => error.startsWith('ERROR market-carry seed=1 week=2'))).toBe(true)
    expect(errors.some(error => error.startsWith('ERROR shelf-price seed=1 week=2'))).toBe(true)
  })

  it(`ERROR rejects the reserved local company id ${context}`, () => {
    const input = stateWithClosedOrders()
    input.companies[0].id = 'local'
    expect(() => observe(fixtureContentMini, input)).toThrow('Company id local is reserved')
  })
})
