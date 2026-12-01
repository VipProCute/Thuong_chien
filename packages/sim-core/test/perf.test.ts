import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { fixtureContentMini, fixtureInventoryCase, type InventoryLot } from '@tc/contracts'
import { runMatch } from '../../test-harness/src/match.ts'
import { createRng, makeResolveWeek, marketModels } from '../src/index.ts'
import { shelvesSnapshot, valueVnd } from '../src/market/allocation.ts'

const content = loadContent('an-phu-m1')
const goldenV2 = ['a406d54e', '21559189', '20463404', '89dda0c5', 'd6bb34ed', 'a580df70', '8bed7ea3', 'e4def9f8', '485cd3e8', '2093ca9e', '7c1c40e3', '65461bff']
const noTrade = { ...marketModels['logit-v1'], sellOutDay: () => ({ sales: [], unmet: [], carry: {} }), outletReorderDay: () => [] }

describe('resolveWeek performance and indexed paths', () => {
  it('ERROR perf-logit-v2 seed=1 week=12: full match stays below 4 s with unchanged hashes', () => {
    // ~1.9 s alone, ~2.7 s inside the serial suite on this laptop; 4 s still catches a 2x regression
    const start = performance.now()
    const match = runMatch({ seed: 1, weeks: 12, content, model: 'logit-v2', capacityRule: 'company-order', priceMath: 'float', stateRules: null })
    const elapsed = performance.now() - start
    expect(elapsed, 'ERROR perf-logit-v2 seed=1 week=12').toBeLessThan(4000)
    goldenV2.forEach((hash, i) => expect(match.stateHashes[i], `ERROR perf-hash seed=1 week=${i + 1}`).toBe(hash))
    expect(match.stateHashes).toHaveLength(12)
  })

  it('ERROR perf-neutral-logit-v2 seed=1 week=12: integer math stays below 4 s with pinned hashes', () => {
    // T115 pins new-match state rules; the legacy performance case above keeps its original hashes.
    const golden = ['e7b4edd1', '64fa35fd', '6174f9d5', '2cf109a1', 'f040ca1d', 'e5f7a25d', '3f43600b', '74b8b2e2', '6b83631f', '610d2746', 'ec8bb374', '683410e5']
    const start = performance.now()
    const match = runMatch({ seed: 1, weeks: 12, content, model: 'logit-v2' })
    expect(performance.now() - start, 'ERROR perf-neutral-logit-v2 seed=1 week=12').toBeLessThan(4000)
    golden.forEach((hash, i) => expect(match.stateHashes[i], `ERROR perf-neutral-hash seed=1 week=${i + 1}`).toBe(hash))
    expect(match.stateHashes).toHaveLength(12)
  })

  it('ERROR multiplication seed=1 week=1: validates operands, exact safe products and overflow', () => {
    for (const [qty, price] of [[Number.MAX_SAFE_INTEGER, 1], [3, 3_002_399_751_580_330], [0, Number.MAX_SAFE_INTEGER], [-0, 1]]) {
      expect(valueVnd(qty, price)).toBe(Number(BigInt(qty) * BigInt(price)))
    }
    expect(() => valueVnd(Number.MAX_SAFE_INTEGER, 2)).toThrow('overflow')
    for (const invalid of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => valueVnd(0, invalid)).toThrow()
      expect(() => valueVnd(invalid, 0)).toThrow()
    }
  })

  it('ERROR shelf-index seed=1 week=1: merges fragments, retains price variants and validates references', () => {
    const shelf = { outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'company_player', qty: 2, shelfPriceVnd: 12000 }
    const cheaper = { ...shelf, shelfPriceVnd: 9000 }
    expect(shelvesSnapshot(fixtureContentMini, [cheaper, shelf, shelf])).toEqual([{ ...shelf, qty: 4 }, cheaper])
    expect(() => shelvesSnapshot(fixtureContentMini, [{ ...shelf, outletId: 'unknown' }])).toThrow('Unknown market shelf')
    expect(() => shelvesSnapshot(fixtureContentMini, [{ ...shelf, skuId: 'unknown' }])).toThrow('Unknown market shelf')
    expect(() => shelvesSnapshot(fixtureContentMini, [{ ...shelf, qty: Number.MAX_SAFE_INTEGER }, shelf])).toThrow()
  })

  it('ERROR batched-sales seed=1 week=1: repeated sales keep FEFO, lot order and next-day shelf price', () => {
    const input = structuredClone(fixtureInventoryCase.state)
    input.gtOrders = []
    const warehouse = input.inventoryLots[0]
    const shelf = (id: string, qty: number, expiryDay: number, shelfPriceVnd: number, outletId = 'gt_factory_01'): InventoryLot => ({
      ...warehouse, id, qty, expiryDay, shelfPriceVnd, owner: { kind: 'OUTLET', outletId }, location: { kind: 'SHELF', outletId }, supplierCompanyId: 'company_player',
    })
    input.inventoryLots = [warehouse, shelf('later', 3, 20, 12000), shelf('other', 2, 20, 11000, 'gt_factory_02'), shelf('first', 4, 10, 9000)]
    const observed: { day: number; qty: number; price: number }[] = []
    const resolve = makeResolveWeek({ 'logit-v1': { ...noTrade, sellOutDay: ({ day, shelves }) => {
      const stock = shelves.find(s => s.outletId === 'gt_factory_01')!
      observed.push({ day, qty: stock.qty, price: stock.shelfPriceVnd })
      return { sales: day === 1 ? [2, 3].map(qty => ({ outletId: stock.outletId, clusterId: 'factory_gate', skuId: stock.skuId, supplierCompanyId: stock.supplierCompanyId, qty, shelfValueVnd: qty * stock.shelfPriceVnd })) : [], unmet: [], carry: {} }
    } } })
    const result = resolve(input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(observed.slice(0, 2)).toEqual([{ day: 1, qty: 7, price: 9000 }, { day: 2, qty: 2, price: 12000 }])
    expect(result.state.inventoryLots.map(lot => [lot.id, lot.qty])).toEqual([[warehouse.id, warehouse.qty], ['later', 2], ['other', 2]])
    expect(input.inventoryLots.map(lot => lot.qty)).toEqual([100, 3, 2, 4])
    expect(resolve(input, [], fixtureInventoryCase.config, fixtureContentMini)).toEqual(result)
  })

  it.each([[700_000, 70], [10_000_000, 90]])('ERROR delivery-index seed=1 week=1: shares shelf room and credit %i across orders', (creditLimitVnd, delivered) => {
    const input = structuredClone(fixtureInventoryCase.state)
    const content = structuredClone(fixtureContentMini)
    content.outlets[0].shelfCapacityPacks = 90
    content.outlets[0].creditLimitVnd = creditLimitVnd
    input.companies[0].policies.deliveryLimits = []
    input.gtOrders[0].deliveryDay = 7
    input.gtOrders.push({ ...input.gtOrders[0], id: 'second_order' })
    const result = makeResolveWeek({ 'logit-v1': noTrade })(input, [], fixtureInventoryCase.config, content)
    expect(result.report.clusterSku[0].delivered).toBe(delivered)
    expect(result.state.receivables.map(ar => ar.amountVnd)).toEqual([600_000, (delivered - 60) * 10000])
  })

  it('ERROR history-index seed=1 week=1: checks aggregation overflow only for offered SKUs', () => {
    const sale = { outletId: 'gt_factory_01', clusterId: 'factory_gate', skuId: 'noodle_cup', supplierCompanyId: 'company_player', qty: Number.MAX_SAFE_INTEGER, shelfValueVnd: 0 }
    const input = { day: 1, content: fixtureContentMini, shelves: [], recentSales: [sale, sale], openOrders: [], offers: [], rng: createRng(1) }
    const reorder = marketModels['logit-v2'].outletReorderDay
    expect(reorder(input)).toEqual([])
    expect(() => reorder({ ...input, offers: [{ companyId: 'company_player', outletId: sale.outletId, skuId: sale.skuId, wholesalePriceVnd: 10000 }] })).toThrow()
  })
})
