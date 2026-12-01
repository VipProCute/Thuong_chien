import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { fixtureContentMini, fixtureContentSeasonsEvents } from '@tc/contracts'
import { createRng, marketModels, type MarketModel, type ReorderInput, type SellOutInput, type ShelfSale, type ShelfStock } from '@tc/sim-core'
import { matchConfig, runMatch } from '../src/match.ts'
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
  ['a406d54e', '21559189', '20463404', '89dda0c5', 'd6bb34ed', 'a580df70', '8bed7ea3', 'e4def9f8', '485cd3e8', '2093ca9e', '7c1c40e3', '65461bff'],
  ['af918c04', '9af9898f', '7905b957', 'ac2a69cb', '202f2b5d', '23c8b5be', '14dd8566', '842f6658', 'f07872d6', '978ef464', 'a34b03d1', '71e0443d'],
  ['eb30d9e2', 'e037d6e8', 'd0edb554', '4c5554a0', '3d5a6d69', 'e21b10b9', '8de67844', '9f70204d', 'da746d38', 'fb2f91ca', '475332b9', '21523428'],
]
const goldenHashes = [
  ['d01c85b2', 'd73a04a3', 'b4948b67', '9d2a9b32', 'eccdda1a', '1a0fa492', '869bde0c', '24395d5f', '6a5b0621', '9e1443bb', 'c226c59f', 'e11cdbbe'],
  ['d1605293', '388c693a', 'e6a9a609', 'a7f17fcf', 'fcecff34', '40ce0734', '12a66be1', '0be96dfe', '15486e4f', 'c5d390f2', 'ff78a116', '96cbef81'],
  ['c0462c02', '566f9d07', '3e473792', 'f1b05b12', '58477cc9', 'f53a0ed6', '6c1e7242', '2b6e70bc', '37113f7a', 'affb0586', 'ab8fa1dd', 'ef191824'],
]

// T114: recomputed integer hashes equal float hashes for every model/seed below; pin both to the same arrays.
const neutralGoldens: Record<string, string[][]> = {
  'logit-v1': [
    ['5e441e78', '26d4c335', 'f3bba869', 'c25e737c', '4dd809f0', 'fe456974', '6855b30e', '5121a875', '5c7cb8f7', '3a573fcd', 'dcacc079', 'ef4e0070'],
    ['6c653d79', 'e5068dec', 'b4b6307b', '60abbf3d', 'a64e5f3a', 'f2300842', '4e74a57f', '5ac035f8', '74d7fef5', 'a7711f60', '23009b84', 'b20ffdcf'],
    ['cf4563aa', 'ced78cad', '3fd6c198', '0228d164', '608f018f', '5e1a4c6c', '265ddeac', '03170ee6', 'c656f924', 'b0de82a4', '4bb0f873', '0f60b876'],
  ],
  'logit-v2': [
    ['4d8c8d04', '99a45a5b', 'e6ea6d7e', '90795c37', 'e2570fe7', '7cf40fba', 'd9591079', '5f9f32d2', '2cef116a', '5913ad90', 'aaa6a4c1', '43b89eb9'],
    ['bd2538e2', '8688e435', 'f7c40605', '61601091', 'bcabb25f', 'd79bfb88', 'e2b9d008', '0325d52a', 'fa4e5984', 'cd8e2f8a', '60031fab', '3e2a28d7'],
    ['bdafb8fa', '49f0f932', 'a9cdc6ee', '68094bca', 'fb28d8bb', 'dc10146b', 'bc8657ce', '2fb945bf', 'e4791ce2', 'd549a684', 'cae43f83', '1029a59a'],
  ],
}

const stateV2Goldens: Record<string, string[][]> = {
  'logit-v1': [
    ['74c86262', '2f8ab07f', 'a45fc53f', '56611807', '31ea320c', '8f006b28', '3e82d5e3', '5df26c1f', '7f30f33d', 'f1a1b773', '700c0c32', '3d2769aa'],
    ['b4bdb929', 'be10314d', 'c011b7d8', 'caf7eeca', '64323650', '11f06d86', 'f24d8888', 'bb357905', '7b3e6f13', 'eaba4706', '35e6ae05', '653fbe26'],
    ['f2f38aee', '6fbd55e9', '717d772f', '56f18d35', 'ddafffa8', 'f73f3f5e', 'c0cc6378', '3a6fbd74', '224a1ab6', '2214c9bf', 'e5254eab', 'cda3e83a'],
  ],
  'logit-v2': [
    ['e7b4edd1', '64fa35fd', '6174f9d5', '2cf109a1', 'f040ca1d', 'e5f7a25d', '3f43600b', '74b8b2e2', '6b83631f', '610d2746', 'ec8bb374', '683410e5'],
    ['3a2ac956', 'e2f2d098', '07e5b504', '9ea78790', '0697e5fd', '5ec5966b', '52e62b9b', '0fbed5d5', '2c128bee', 'ef958275', 'ffa303cc', 'e56841c7'],
    ['723d00a6', '5227a099', 'd2fae458', '07c043d3', '952923eb', '921800b2', 'dbbba2e7', '30a42b3e', '382b5abe', '3cfa94f9', '08bef41e', 'fa89ed7b'],
  ],
}

describe('market model selection and compatibility', () => {
  it('ERROR state-rules-config seed=1 week=1: new matches select v2, null replays an absent field', () => {
    expect(matchConfig(1, content).stateRules).toBe('v2')
    expect(matchConfig(1, content, undefined, undefined, undefined, undefined, undefined, null)).not.toHaveProperty('stateRules')
    expect(() => runMatch({ seed: 1, weeks: 1, content, stateRules: 'v1' as 'v2' })).toThrow()
  })

  it('ERROR cancellation-invariants seed=1 week=2: cancelled POs are not received stock and accounting remains exact', () => {
    const content = structuredClone(fixtureContentMini)
    content.startingWarehouseCapacityUnits = 100
    for (const outlet of content.outlets) outlet.creditLimitVnd = 0
    const model: MarketModel = { ...marketModels['logit-v1'], id: 'no-trade',
      sellOutDay: () => ({ sales: [], unmet: [], carry: {} }), outletReorderDay: () => [] }
    const match = runMatch({ seed: 1, weeks: 2, content, model: model.id, models: { [model.id]: model },
      player: { policy: state => state.round === 1 ? [{ type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }] : [] } })
    expect(match.states[1].purchaseOrders).toHaveLength(1)
    expect(match.states[2].purchaseOrders).toEqual([])
    expect(match.reports[1].alerts.some(alert => alert.kind === 'CAPACITY')).toBe(true)
    expect(checkInvariants(match)).toEqual([])
    const corrupted = { ...match, states: structuredClone(match.states) }
    corrupted.states[2].inventoryLots[0].qty--
    expect(checkInvariants(corrupted).some(error => error.startsWith('ERROR inventory-ledger'))).toBe(true)
  })

  for (const model of [undefined, 'logit-v1', 'logit-v2']) {
    it.each([1, 2, 3])(`ERROR state-v2-golden-${model ?? 'default'} seed=%i week=12: pinned hashes and open invoices`, seed => {
      const match = runMatch({ seed, weeks: 12, content, model })
      expect(match.stateHashes, `ERROR state-v2-golden-${model ?? 'default'} seed=${seed} week=12`).toEqual(stateV2Goldens[model ?? 'logit-v2'][seed - 1])
      expect(checkInvariants(match)).toEqual([])
      for (const state of match.states.slice(1)) {
        expect([...state.receivables, ...state.payables].every(row => row.outstandingVnd > 0)).toBe(true)
      }
    }, 60_000)
  }

  it('ERROR price-math-config seed=1 week=1: defaults to integer and validates explicit legacy mode', () => {
    expect(matchConfig(1, content).priceMath).toBe('integer')
    expect(matchConfig(1, content, undefined, undefined, undefined, undefined, 'float').priceMath).toBe('float')
    expect(() => runMatch({ seed: 1, weeks: 1, content, priceMath: 'unknown' as 'integer' })).toThrow()
  })

  it('ERROR capacity-config seed=1 week=1: new matches select neutral, explicit legacy replays stay legacy', () => {
    expect(matchConfig(1, content).capacityRule).toBe('neutral')
    expect(matchConfig(1, content, undefined, undefined, undefined, 'company-order').capacityRule).toBe('company-order')
    expect(() => runMatch({ seed: 1, weeks: 1, content, capacityRule: 'unknown' as 'neutral' })).toThrow()
  })

  for (const priceMath of ['float', 'integer'] as const) for (const model of [undefined, 'logit-v1', 'logit-v2']) {
    it.each([1, 2, 3])(`ERROR neutral-${priceMath}-golden-${model ?? 'default'} seed=%i week=12: pinned hashes`, seed => {
      const match = runMatch({ seed, weeks: 12, content, model, priceMath, stateRules: null })
      expect(match.stateHashes, `ERROR neutral-${priceMath}-golden-${model ?? 'default'} seed=${seed} week=12`).toEqual(neutralGoldens[model ?? 'logit-v2'][seed - 1])
      expect(match.stateHashes).toHaveLength(12)
      expect(checkInvariants(match)).toEqual([])
    }, 60_000)
  }

  // No model = the default (logit-v2 since the G1 switch); logit-v1 stays pinned for old saves.
  for (const [model, golden] of [[undefined, goldenV2], ['logit-v2', goldenV2], ['logit-v1', goldenHashes]] as const) {
    it.each([1, 2, 3])(`ERROR golden-${model ?? 'default'} seed=%i week=12: pinned hashes`, seed => {
      const match = runMatch({ seed, weeks: 12, content, capacityRule: 'company-order', priceMath: 'float', stateRules: null, ...(model === undefined ? {} : { model }) })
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
    expect(match.reports.every(report => report.clusterSku.every(row => row.shelfSold === 0))).toBe(true)
    const openingQty = match.states[0].gtOrders.filter(order => order.companyId === 'player').reduce((sum, order) => sum + order.qty, 0)
    expect(openingQty).toBeGreaterThan(0)
    expect(match.reports[0].clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBe(openingQty)
    expect(match.reports[1].clusterSku.every(row => row.delivered === 0)).toBe(true)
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
    expect(match.stateHashes).toEqual([stateV2Goldens['logit-v2'][0][0]])
    expect(match.rerun().stateHashes).toEqual(match.stateHashes)
    expect(calls).toBe(14)
  })
})
