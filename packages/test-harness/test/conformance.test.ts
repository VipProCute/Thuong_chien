import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { fixtureContentSeasonsEvents } from '@tc/contracts'
import { createRng, marketModels, type MarketModel, type ReorderInput, type SellOutInput, type ShelfSale, type ShelfStock } from '@tc/sim-core'
import { runMatch } from '../src/match.ts'
import { checkInvariants } from '../src/invariants.ts'

const content = loadContent('an-phu-m1')
const companyIds = ['player', 'cost_leader', 'coverage_builder', 'digital_optimizer']
const cases = Array.from({ length: 30 }, (_, index) => ({ seed: index + 1, week: Math.ceil((index + 2) / 7) }))
const shelfKey = (row: Pick<ShelfStock, 'outletId' | 'skuId' | 'supplierCompanyId'>) => `${row.outletId}:${row.skuId}:${row.supplierCompanyId}`
const offerKey = (row: ReorderInput['offers'][number]) => `${row.outletId}:${row.skuId}:${row.companyId}`
const totalQty = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)
const sortedSales = (sales: ShelfSale[]) => [...sales].sort((a, b) => {
  const left = shelfKey(a), right = shelfKey(b)
  return left < right ? -1 : left > right ? 1 : a.qty - b.qty || a.shelfValueVnd - b.shelfValueVnd
})

function shuffled<T>(rows: T[], seed: number): T[] {
  const result = [...rows], rng = createRng(seed)
  for (let index = result.length - 1; index > 0; index--) {
    const other = rng.nextInt(index + 1)
    const previous = result[index]
    result[index] = result[other]
    result[other] = previous
  }
  return result
}

function sellOutData(seed: number): Omit<SellOutInput, 'rng'> {
  const rng = createRng(seed)
  const shelves: ShelfStock[] = []
  for (const outlet of content.outlets) {
    if (rng.nextInt(3) === 0) continue
    for (const sku of content.skus) {
      if (rng.nextInt(2) === 0) continue
      for (const supplierCompanyId of companyIds) {
        if (rng.nextInt(2) === 0) continue
        shelves.push({ outletId: outlet.id, skuId: sku.id, supplierCompanyId,
          qty: rng.nextInt(501), shelfPriceVnd: Math.floor(sku.shelfPriceVnd * (9000 + rng.nextInt(3001)) / 10_000) })
      }
    }
  }
  return { day: seed + 1, content: structuredClone(content), shelves, carry: {} }
}

function reorderData(seed: number): Omit<ReorderInput, 'rng'> {
  const rng = createRng(seed + 1000)
  const data = sellOutData(seed)
  const offers = data.shelves.filter(() => rng.nextInt(4) !== 0).map(shelf => ({
    companyId: shelf.supplierCompanyId, outletId: shelf.outletId, skuId: shelf.skuId,
    wholesalePriceVnd: Math.floor(content.skus.find(sku => sku.id === shelf.skuId)!.wholesalePriceVnd * (9000 + rng.nextInt(3001)) / 10_000),
  }))
  const shelves = data.shelves.map(shelf => ({ ...shelf, qty: rng.nextInt(26) }))
  const recentSales = shelves.filter(() => rng.nextInt(3) !== 0).map(shelf => ({
    outletId: shelf.outletId, clusterId: content.outlets.find(outlet => outlet.id === shelf.outletId)!.clusterId,
    skuId: shelf.skuId, supplierCompanyId: shelf.supplierCompanyId,
    qty: 1 + rng.nextInt(100), shelfValueVnd: 0,
  }))
  const openOrders = offers.filter(() => rng.nextInt(5) === 0).map((offer, index) => {
    const qty = 1 + rng.nextInt(50)
    return { ...offer, id: `pending_${index}`, clusterId: content.outlets.find(outlet => outlet.id === offer.outletId)!.clusterId,
      qty, remainingQty: rng.nextInt(qty + 1), shelfPriceVnd: content.skus.find(sku => sku.id === offer.skuId)!.shelfPriceVnd,
      orderedDay: data.day - 1, deliveryDay: data.day + 1,
      receivableDays: content.outlets.find(outlet => outlet.id === offer.outletId)!.receivableDays }
  })
  return { day: data.day, content: data.content,
    shelves: seed % 10 === 1 ? [] : shelves,
    recentSales: seed % 10 === 1 ? [] : recentSales,
    openOrders: seed % 10 === 1 ? [] : openOrders,
    offers: seed % 10 === 0 ? [] : offers }
}

it('ERROR registry seed=1 week=1: baseline and generated trading opportunities exist', () => {
  expect(marketModels['logit-v1']).toBeDefined()
  for (const { seed, week } of cases) {
    const label = `ERROR generated-input seed=${seed} week=${week}`
    const data = sellOutData(seed)
    expect(data.shelves.length, label).toBeGreaterThan(1)
    expect(new Set(data.shelves.map(shelf => shelf.supplierCompanyId)), label).toEqual(new Set(companyIds))
    expect(data.shelves.some(shelf => shelf.qty > 0), label).toBe(true)
    if (seed % 10 !== 0) expect(reorderData(seed).offers.length, label).toBeGreaterThan(0)
  }
})

for (const [id, model] of Object.entries(marketModels)) {
  describe(`MarketModel ${id}`, () => {
    it.each(cases)('ERROR sell-out seed=$seed week=$week: purity, stock, value and budget', ({ seed, week }) => {
      const label = `ERROR sell-out seed=${seed} week=${week} model=${id}`
      const data = sellOutData(seed)
      data.carry = model.sellOutDay({ ...structuredClone(data), day: data.day - 1, rng: createRng(seed) }).carry
      // RNG methods are stateful functions, not part of the immutable data snapshot.
      const before = structuredClone(data)
      const result = model.sellOutDay({ ...data, rng: createRng(seed) })
      expect(data, label).toEqual(before)
      expect(model.sellOutDay({ ...structuredClone(before), rng: createRng(seed) }), label).toEqual(result)
      const permuted = model.sellOutDay({ ...structuredClone(before), shelves: shuffled(structuredClone(before.shelves), seed + 2000), rng: createRng(seed) })
      expect(sortedSales(permuted.sales), label).toEqual(sortedSales(result.sales))

      const shelves = new Map(before.shelves.map(shelf => [shelfKey(shelf), shelf]))
      const sold = new Map<string, number>()
      const spend = new Map<string, bigint>()
      for (const sale of result.sales) {
        const key = shelfKey(sale), shelf = shelves.get(key)
        expect(shelf, label).toBeDefined()
        if (!shelf) throw new Error(label)
        expect(Number.isSafeInteger(sale.qty) && sale.qty > 0, label).toBe(true)
        expect(Number.isSafeInteger(sale.shelfValueVnd), label).toBe(true)
        expect(BigInt(sale.shelfValueVnd), label).toBe(BigInt(sale.qty) * BigInt(shelf.shelfPriceVnd))
        const clusterId = before.content.outlets.find(outlet => outlet.id === sale.outletId)!.clusterId
        expect(sale.clusterId, label).toBe(clusterId)
        const categoryId = before.content.skus.find(sku => sku.id === sale.skuId)!.categoryId
        const budgetKey = `${clusterId}:${categoryId}`
        spend.set(budgetKey, (spend.get(budgetKey) ?? 0n) + BigInt(sale.shelfValueVnd))
        sold.set(key, (sold.get(key) ?? 0) + sale.qty)
        expect(sold.get(key), label).toBeLessThanOrEqual(shelf.qty)
      }
      // Weak one-day bound: the seam does not attribute sales to individual cohort wallets.
      for (const cluster of before.content.clusters) {
        for (const category of before.content.categories) {
          const budget = before.content.cohorts.filter(cohort => cohort.clusterId === cluster.id)
            .reduce((sum, cohort) => sum + BigInt(cohort.count) * BigInt(cohort.weeklyEnvelopeVnd[category.id]), 0n)
          expect(spend.get(`${cluster.id}:${category.id}`) ?? 0n, label).toBeLessThanOrEqual(budget)
        }
      }
      for (const value of Object.values(result.carry)) expect(Number.isSafeInteger(value), label).toBe(true)
    })

    it.each(cases)('ERROR reorder seed=$seed week=$week: purity, positive packs and exact offered price', ({ seed, week }) => {
      const label = `ERROR reorder seed=${seed} week=${week} model=${id}`
      const data = reorderData(seed)
      const before = structuredClone(data)
      const result = model.outletReorderDay({ ...data, rng: createRng(seed) })
      expect(data, label).toEqual(before)
      expect(model.outletReorderDay({ ...structuredClone(before), rng: createRng(seed) }), label).toEqual(result)
      const offers = new Map(before.offers.map(offer => [offerKey(offer), offer]))
      for (const request of result) {
        const offer = offers.get(offerKey(request))
        expect(offer, label).toBeDefined()
        expect(Number.isSafeInteger(request.qty) && request.qty > 0, label).toBe(true)
        expect(request.wholesalePriceVnd, label).toBe(offer?.wholesalePriceVnd)
        expect(request.clusterId, label).toBe(before.content.outlets.find(outlet => outlet.id === request.outletId)?.clusterId)
        expect(Number.isSafeInteger(request.shelfPriceVnd) && request.shelfPriceVnd >= 0, label).toBe(true)
      }
      if (before.offers.length === 0) expect(result, label).toEqual([])
    })

    it.skipIf(!model.claims.priceMonotone).each(cases.slice(0, 20))(
      'ERROR price-monotone seed=$seed week=$week: a 10% seller-wide increase cannot increase units', ({ seed, week }) => {
        const label = `ERROR price-monotone seed=${seed} week=${week} model=${id}`
        const data = sellOutData(seed)
        const seller = data.shelves.find(shelf => shelf.qty > 0)!.supplierCompanyId
        const raised = structuredClone(data)
        for (const shelf of raised.shelves) if (shelf.supplierCompanyId === seller) shelf.shelfPriceVnd = Math.ceil(shelf.shelfPriceVnd * 11 / 10)
        const low = model.sellOutDay({ ...data, rng: createRng(seed) })
        const high = model.sellOutDay({ ...raised, rng: createRng(seed) })
        expect(totalQty(high.sales.filter(sale => sale.supplierCompanyId === seller)), label)
          .toBeLessThanOrEqual(totalQty(low.sales.filter(sale => sale.supplierCompanyId === seller)))
      },
    )

    it.each([1, 2, 3])('ERROR event-conformance seed=%i week=12: seasons and events preserve all invariants', seed => {
      const label = `ERROR event-conformance seed=${seed} week=12 model=${id}`
      const match = runMatch({ seed, weeks: 12, content: fixtureContentSeasonsEvents, model: id, events: 'on', startWeekOfYear: 50 })
      expect(match.reports.some(report => report.marketNews?.some(news => news.kind === 'SEASON')), label).toBe(true)
      expect(match.reports.some(report => report.marketNews?.some(news => news.kind === 'EVENT')), label).toBe(true)
      expect(match.states.at(-1)?.phase, label).toBe('FINISHED')
      expect(checkInvariants(match), label).toEqual([])
    }, 60_000)

    it.each([1, 2, 3])('ERROR full-match seed=%i week=12: all economy and replay invariants', seed => {
      const label = `ERROR full-match seed=${seed} week=12 model=${id}`
      const match = runMatch({ seed, weeks: 12, content, model: id })
      expect(match.reports, label).toHaveLength(12)
      expect(match.stateHashes, label).toHaveLength(12)
      expect(match.states, label).toHaveLength(13)
      expect(match.states.at(-1)?.phase, label).toBe('FINISHED')
      // shortcut: NPC report projections use the global baseline resolver; upgrade checkInvariants for nonbaseline models.
      expect(checkInvariants(match), label).toEqual([])
    }, 60_000)
  })
}

const goldenV2 = [
  ['3cdb3cd5', '6cbd5a37', '2aaec407', 'b3432c3e', '535be158', 'd1e565e7', 'f849a265', '5bdaddef', 'e29ba258', '6fdd2fd0', '7b188fbd', '5e51a28a'],
  ['5801788e', '8c08e568', '8f36f522', '48ea5ae5', '6deef9bd', '1792036e', 'fe0c074c', '6d17a208', '00ba5493', 'dd203fdf', '716b2e80', '25f7c26c'],
  ['4d3db7d8', '81b20585', '60dba864', '3f6c1cd1', 'ca426b5d', '89e5c8eb', '52f4e11c', 'bc89fa5a', 'b2963aa5', '58b979b1', '235ffeeb', 'dd57c857'],
]
const goldenHashes = [
  ['1f0527f5', 'ba5c1d06', '7b9d3b11', 'c0b20074', '38ff9ba5', '8db53cd9', '8a4c0419', 'c9c72237', 'c25fd01c', '7a6ba4e8', 'e98cca2f', '37267719'],
  ['05b5caa2', 'a60f59a3', 'e5a4571f', '1fb0fec9', '920001da', 'ff1437a5', '69bd181e', 'a2224541', '3545c6ba', 'a5381d00', '58957ac9', '99e83bbd'],
  ['2bf952da', 'c73b51ac', '0634d73c', '504f16d3', '6d051bd7', 'fce35c87', '0953efcd', '7a83f477', '7b5154e3', '3809e55a', 'd7272beb', 'f99acf51'],
]

describe('market model selection and compatibility', () => {
  // No model = the default (logit-v2 since the G1 switch); logit-v1 stays pinned for old saves.
  for (const [model, golden] of [[undefined, goldenV2], ['logit-v2', goldenV2], ['logit-v1', goldenHashes]] as const) {
    it.each([1, 2, 3])(`ERROR golden-${model ?? 'default'} seed=%i week=12: pinned hashes`, seed => {
      const match = runMatch({ seed, weeks: 12, content, ...(model === undefined ? {} : { model }) })
      expect(match.stateHashes, `ERROR golden-length seed=${seed} week=12`).toHaveLength(12)
      golden[seed - 1].forEach((hash, index) => {
        expect(match.stateHashes[index], `ERROR golden-${model ?? 'missing'} seed=${seed} week=${index + 1}`).toBe(hash)
      })
    }, 60_000)
  }

  it('ERROR unknown-model seed=1 week=1: error names the requested id', () => {
    expect(() => runMatch({ seed: 1, weeks: 1, content, model: 'missing-market-model' }))
      .toThrow('Unknown market model missing-market-model')
  })

  it('ERROR injected-model seed=1 week=2: both hooks and custom options survive rerun without global registration', () => {
    const sellDays: number[] = [], reorderDays: number[] = []
    const model: MarketModel = {
      id: 'conformance-no-trade', claims: { priceMonotone: true },
      sellOutDay: input => { sellDays.push(input.day); return { sales: [], unmet: [], carry: {} } },
      outletReorderDay: input => { reorderDays.push(input.day); return [] },
    }
    const models = { [model.id]: model }
    const baseline = runMatch({ seed: 1, weeks: 2, content, player: { policy: () => [] } })
    const match = runMatch({ seed: 1, weeks: 2, content, model: model.id, models, player: { policy: () => [] } })
    const days = Array.from({ length: 14 }, (_, index) => index + 1)
    expect(sellDays).toEqual(days)
    expect(reorderDays).toEqual(days)
    expect(marketModels[model.id]).toBeUndefined()
    expect(match.stateHashes).not.toEqual(baseline.stateHashes)
    expect(match.reports.every(report => report.clusterSku.every(row => row.shelfSold === 0 && row.delivered === 0))).toBe(true)
    expect(match.commands.every(commands => commands.every(command => command.companyId !== 'player'))).toBe(true)
    sellDays.length = 0
    reorderDays.length = 0
    const replay = match.rerun()
    expect(sellDays).toEqual(days)
    expect(reorderDays).toEqual(days)
    expect(replay.stateHashes).toEqual(match.stateHashes)
    expect(replay.states).toEqual(match.states)
    expect(replay.reports).toEqual(match.reports)
    expect(replay.commands).toEqual(match.commands)
  }, 60_000)

  it('ERROR injected-default seed=1 week=1: supplied registry also resolves an omitted model', () => {
    let calls = 0
    const model: MarketModel = { ...marketModels['logit-v2'], sellOutDay: input => {
      calls++
      return marketModels['logit-v2'].sellOutDay(input)
    } }
    const match = runMatch({ seed: 1, weeks: 1, content, models: { 'logit-v2': model } })
    expect(calls).toBe(7)
    expect(match.stateHashes).toEqual([goldenV2[0][0]])
    expect(match.rerun().stateHashes).toEqual(match.stateHashes)
    expect(calls).toBe(14)
  })
})
