import { ContentSchema } from '@tc/contracts'
import { anPhuM1 } from '@tc/content'
import { describe, expect, it } from 'vitest'
import { marketModels, outletReorderDay, sellOutDay } from '../../src/market/index.ts'
import { priceWeights, WEIGHT_SCALE } from '../../src/market/allocation.ts'
import { logitV2 } from '../../src/market/models/logit-v2.ts'
import { makeOutletReorderDay } from '../../src/market/reorder.ts'
import { makeSellOutDay } from '../../src/market/sellOut.ts'
import { lcg, order, reorderInput, sale, scenario, shelf } from './fixtures.ts'

const total = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)

function marketScenario(demand = 1000, noBuyWeightBps = 2500, supplierBetaBps = 20_000) {
  const content = scenario(demand)
  content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps, supplierBetaBps }], localSupply: [] }
  return ContentSchema.parse(content)
}

describe('logit-v2', () => {
  it('ERROR registry seed=1 week=1: registers v2 without replacing the baseline', () => {
    expect(marketModels['logit-v2']).toBe(logitV2)
    expect(logitV2.claims.priceMonotone).toBe(true)
    expect(marketModels['logit-v1'].sellOutDay).toBe(sellOutDay)
    expect(marketModels['logit-v1'].outletReorderDay).toBe(outletReorderDay)
  })

  it('ERROR provisional-content seed=1 week=1: every open cluster/category has demand-derived local capacity', () => {
    const content = ContentSchema.parse(anPhuM1)
    const clusters = content.clusters.filter(cluster => content.regions.find(region => region.id === cluster.regionId)!.open)
    expect(content.market!.categories).toHaveLength(content.categories.length)
    expect(content.market!.localSupply).toHaveLength(clusters.length * content.categories.length)
    for (const cluster of clusters) for (const category of content.categories) {
      const params = content.market!.categories.find(row => row.categoryId === category.id)!
      expect(params.noBuyWeightBps).toBe(2500)
      expect(params.supplierBetaBps).toBeGreaterThanOrEqual(20_000)
      expect(params.supplierBetaBps).toBeLessThanOrEqual(30_000)
      const weeklyUnits = content.cohorts.filter(cohort => cohort.clusterId === cluster.id)
        .reduce((sum, cohort) => sum + cohort.count * cohort.weeklyDemandUnits[category.id], 0)
      const skus = content.skus.filter(sku => sku.categoryId === category.id)
      const packsPerDay = weeklyUnits / 7 / skus.length / (1 + params.noBuyWeightBps / 10_000)
        * skus.reduce((sum, sku) => sum + 1 / sku.pack.standardUnits, 0)
      expect(content.market!.localSupply.find(row => row.clusterId === cluster.id && row.categoryId === category.id))
        .toEqual({ clusterId: cluster.id, categoryId: category.id, priceBps: 10_000, dailyPacksPerSku: Math.round(packsPerDay / 3 / skus.length) })
    }
  })

  it('ERROR anchored-weights seed=1 week=1: reference weights are absolute and extreme utilities are bounded', () => {
    expect(priceWeights([100, 200], [100, 200], 3, true)).toEqual([WEIGHT_SCALE, WEIGHT_SCALE])
    expect(priceWeights([110, 220], [100, 200], 3)).toEqual([WEIGHT_SCALE, WEIGHT_SCALE])
    expect(priceWeights([110, 220], [100, 200], 3, true))
      .toEqual([Math.round(WEIGHT_SCALE / 1.1 ** 3), Math.round(WEIGHT_SCALE / 1.1 ** 3)])
    const extremes = priceWeights([0, Number.MAX_SAFE_INTEGER, 100], [Number.MAX_SAFE_INTEGER, 1, 100], 10, true)
    expect(extremes).toEqual([WEIGHT_SCALE * 1000, 1, WEIGHT_SCALE])
    expect(extremes.every(Number.isSafeInteger)).toBe(true)
    expect(priceWeights([0], [100], 1, true)).toEqual(priceWeights([1], [100], 1, true))
    expect(priceWeights([], [], 3, true)).toEqual([])
  })

  it('ERROR price-level seed=1 week=1: raising every offer by 10% lowers buying only with anchored weights and no-buy', () => {
    const content = marketScenario()
    const shelves = [shelf({ qty: 10_000 }), shelf({ supplierCompanyId: 'company_b', qty: 10_000 })]
    const raised = shelves.map(row => ({ ...row, shelfPriceVnd: row.shelfPriceVnd * 11 / 10 }))
    const run = (sell: typeof sellOutDay, stock = shelves) => sell({ day: 1, content, shelves: stock, carry: {}, rng: lcg(1) })
    const low = run(logitV2.sellOutDay), high = run(logitV2.sellOutDay, raised)
    expect(total(high.sales)).toBeLessThan(total(low.sales))
    expect(low.unmet).toEqual([])
    expect(high.unmet).toEqual([])
    for (const sell of [sellOutDay, makeSellOutDay({ anchored: true }), makeSellOutDay({ noBuy: true })]) {
      expect(total(run(sell, raised).sales)).toBe(total(run(sell).sales))
    }
  })

  it.each([0, 2500, 10_000, 1_000_000])('ERROR no-buy-%i seed=1 week=1: reference share excludes no-buy from unmet and carry', noBuyWeightBps => {
    const content = marketScenario(1000, noBuyWeightBps)
    content.skus.push({ ...content.skus[0], id: 'second_sku', shelfPriceVnd: 18_000 })
    const shelves = [shelf({ qty: 10_000 }), shelf({ supplierCompanyId: 'company_b', qty: 10_000 }),
      shelf({ skuId: 'second_sku', qty: 10_000, shelfPriceVnd: 18_000 })]
    const result = logitV2.sellOutDay({ day: 1, content, shelves, carry: {}, rng: lcg(1) })
    expect(Math.abs(total(result.sales) - 1000 / (1 + noBuyWeightBps / 10_000))).toBeLessThanOrEqual(1)
    expect(result.unmet).toEqual([])
    expect(Object.keys(result.carry).some(key => key.startsWith('deferred:'))).toBe(false)
    expect(result.carry['units:factory_households:noodle_cup']).toBe(0)
    expect(result.carry['units:factory_households:second_sku']).toBe(0)
    expect(result.carry['wallet:0:factory_households:C07'])
      .toBe(content.cohorts[0].weeklyEnvelopeVnd.C07 - result.sales.reduce((sum, row) => sum + row.shelfValueVnd, 0))
    content.cohorts[0].weeklyDemandUnits.C07 = 0
    const next = logitV2.sellOutDay({ day: 2, content, shelves, carry: result.carry, rng: lcg(1) })
    expect(next.sales).toEqual([])
    expect(next.unmet).toEqual([])
  })

  it('ERROR no-buy-reach seed=1 week=1: only distinct offers in the cohort cluster scale the outside choice', () => {
    const content = marketScenario()
    content.clusters.push({ id: 'elsewhere', regionId: 'industrial', name: 'Elsewhere' })
    content.outlets[2].clusterId = 'elsewhere'
    const shelves = [shelf({ qty: 5000 }), shelf({ supplierCompanyId: 'company_b', qty: 5000 })]
    const input = { day: 1, content, shelves, carry: {} }
    const result = logitV2.sellOutDay({ ...input, rng: lcg(1) })
    const fragments = [shelf({ qty: 2000 }), shelf({ qty: 3000 }), shelves[1], shelf({ outletId: 'gt_factory_03', qty: 10_000 })]
    expect(logitV2.sellOutDay({ ...input, shelves: fragments, rng: lcg(1) })).toEqual(result)
    expect(total(result.sales)).toBe(800)
  })

  it('ERROR no-buy-stockout seed=1 week=1: only demanded packs become unmet, and deferred packs are retried once', () => {
    const content = marketScenario()
    const first = logitV2.sellOutDay({ day: 1, content, shelves: [shelf({ qty: 0 })], carry: {}, rng: lcg(1) })
    expect(first.sales).toEqual([])
    expect(total(first.unmet)).toBe(800)
    expect(first.carry['deferred:2:factory_households:noodle_cup']).toBe(120)
    content.cohorts[0].weeklyDemandUnits.C07 = 0
    const retry = logitV2.sellOutDay({ day: 2, content, shelves: [shelf()], carry: first.carry, rng: lcg(1) })
    expect(total(retry.sales)).toBe(120)
    expect(retry.unmet).toEqual([])
    expect(Object.keys(retry.carry).some(key => key.startsWith('deferred:'))).toBe(false)
  })

  it('ERROR no-offers seed=1 week=1: preserves the stock-out path when the cluster has no offers', () => {
    const input = { day: 1, content: marketScenario(), shelves: [], carry: {} }
    const result = logitV2.sellOutDay({ ...input, rng: lcg(1) })
    expect(result).toEqual(sellOutDay({ ...input, rng: lcg(1) }))
    expect(total(result.unmet)).toBe(1000)
  })

  it('ERROR single-seller seed=1 week=1: a seller loses units at 110% against a reference-priced local shelf', () => {
    const content = marketScenario()
    const shelves = [shelf({ qty: 10_000 }), shelf({ outletId: 'gt_factory_02', supplierCompanyId: 'local', qty: 10_000 })]
    const input = { day: 1, content, shelves, carry: {} }
    const low = logitV2.sellOutDay({ ...input, rng: lcg(1) })
    const high = logitV2.sellOutDay({ ...input, shelves: [{ ...shelves[0], shelfPriceVnd: 13_200 }, shelves[1]], rng: lcg(1) })
    const sold = (rows: typeof low.sales) => total(rows.filter(row => row.supplierCompanyId === 'company_a'))
    expect(sold(high.sales)).toBeLessThan(sold(low.sales))
    expect(high.unmet).toEqual([])
  })

  it('ERROR supplier-beta seed=1 week=1: beta 3 gives the cheaper of two suppliers 5% apart a larger share than beta 1', () => {
    const input = reorderInput({ content: marketScenario(1000, 2500, 10_000), recentSales: [sale(350)] })
    input.content.outlets[0].creditLimitVnd = 1_000_000_000
    input.offers.push({ ...input.offers[0], companyId: 'company_b', wholesalePriceVnd: 10_500 })
    const low = logitV2.outletReorderDay({ ...input, rng: lcg(1) })
    input.content.market!.categories[0].supplierBetaBps = 30_000
    const high = logitV2.outletReorderDay({ ...input, rng: lcg(1) })
    expect(total(low)).toBe(700)
    expect(total(high)).toBe(700)
    expect(high.find(row => row.companyId === 'company_a')!.qty / total(high))
      .toBeGreaterThan(low.find(row => row.companyId === 'company_a')!.qty / total(low))
  })

  it('ERROR missing-parameters seed=1 week=1: absent category rows mean no no-buy and supplier beta 1', () => {
    const content = scenario(1000)
    const input = { day: 1, content, shelves: [shelf({ qty: 10_000, shelfPriceVnd: 13_200 })], carry: {} }
    const reorder = reorderInput({ content, recentSales: [sale(350)] })
    reorder.offers.push({ ...reorder.offers[0], companyId: 'company_b', wholesalePriceVnd: 10_500 })
    const sell = makeSellOutDay({ anchored: true })
    const expectedSales = sell({ ...input, rng: lcg(1) })
    const expectedOrders = logitV2.outletReorderDay({ ...reorder, content: marketScenario(1000, 0, 10_000), rng: lcg(1) })
    for (const market of [undefined, { categories: [], localSupply: [] }]) {
      content.market = market
      expect(logitV2.sellOutDay({ ...input, rng: lcg(1) })).toEqual(expectedSales)
      expect(logitV2.outletReorderDay({ ...reorder, rng: lcg(1) })).toEqual(expectedOrders)
    }
  })

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('ERROR options-off seed=%i week=1: factories deep-equal the legacy hooks on generated inputs', seed => {
    const rng = lcg(seed)
    const content = marketScenario(rng.nextInt(300))
    content.skus.push({ ...content.skus[0], id: 'multi_pack', pack: { ...content.skus[0].pack, standardUnits: 3 } })
    const shelves = content.skus.flatMap(sku => [shelf({ skuId: sku.id, qty: rng.nextInt(100), shelfPriceVnd: rng.nextInt(20_000) }),
      shelf({ skuId: sku.id, outletId: 'gt_factory_02', supplierCompanyId: 'company_b', qty: rng.nextInt(100), shelfPriceVnd: rng.nextInt(20_000) })])
    const input = { day: 2, content, shelves, carry: { 'daily:factory_households:C07': rng.nextInt(7),
      'units:factory_households:multi_pack': rng.nextInt(3), 'deferred:2:factory_households:noodle_cup': rng.nextInt(20) } }
    const expectedSales = sellOutDay({ ...input, rng: lcg(seed) })
    expect(makeSellOutDay({})({ ...input, rng: lcg(seed) })).toEqual(expectedSales)
    expect(makeSellOutDay({ anchored: false, noBuy: false })({ ...input, rng: lcg(seed) })).toEqual(expectedSales)
    const reorder = reorderInput({ day: 2, content, shelves, recentSales: [sale(rng.nextInt(100))],
      openOrders: [order({ remainingQty: rng.nextInt(11) })] })
    reorder.offers.push({ ...reorder.offers[0], companyId: 'company_b', wholesalePriceVnd: rng.nextInt(20_000) })
    const expectedOrders = outletReorderDay({ ...reorder, rng: lcg(seed) })
    expect(makeOutletReorderDay({})({ ...reorder, rng: lcg(seed) })).toEqual(expectedOrders)
    expect(makeOutletReorderDay({ supplierBetaFromContent: false })({ ...reorder, rng: lcg(seed) })).toEqual(expectedOrders)
  })
})
