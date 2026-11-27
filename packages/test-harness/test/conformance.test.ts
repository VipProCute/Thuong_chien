import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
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
  ['d5148065', 'a6a8f8e7', 'a41caeea', '0fab88fa', 'e3ec5382', '4a44864b', '9ea1172a', '6e22fa28', '7ed93cc1', 'c5da8d3c', '32f97837', '385b1fb6'],
  ['4a278834', '4784f339', '7858e5d4', 'a710d69d', '3fc8f7db', '495819f6', 'd02d78d1', '2fec9a57', '53ea330a', '78a1a1c7', 'aca5e15b', '8d2398f6'],
  ['87bcc184', 'ca608cc6', '4a7bca7d', '14d577ff', '0a209c1f', '89a27e53', 'a51bb71f', 'f85add24', '6a07348a', '87d91887', 'bfb3bad2', '936b9593'],
]
const goldenHashes = [
  ['0874aead', '2a1d0fd8', '211f3b52', 'bdf91766', '41a174bd', '8fff7c70', '51d14fdb', '064acd5d', '63ece308', '38386e6a', '985246f8', '71bfef1c'],
  ['2d70fe03', '490cc6d4', 'd7f77e64', '10d8cd1b', '3e9605df', '3dace162', '7ccc425b', 'f057fdc4', '15aa92f9', '79155f03', '9c30de33', '402714fd'],
  ['3a061192', 'cb91f3a5', 'a00ade71', '21d169df', '48600e6f', '53cf1686', 'e0d40c85', '2390b825', '37c8648a', '128ef7f7', 'd448aed0', '93b9760c'],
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
