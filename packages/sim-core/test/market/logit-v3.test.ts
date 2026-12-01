import { ContentSchema, MarketMemorySchema, fixtureContentMini, fixtureInventoryCase, type MarketMemory } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { marketModels } from '../../src/market/models/index.ts'
import { resolveWeek } from '../../src/round.ts'
import { chooseDay, choiceNeeds, type ChoiceInput } from '../../src/market/models/choice.ts'
import { logitV3 } from '../../src/market/models/logit-v3.ts'
import { logitV2 } from '../../src/market/models/logit-v2.ts'
import { integerUtilityWeight, WEIGHT_SCALE } from '../../src/market/allocation.ts'
import type { MarketCarry } from '../../src/market/types.ts'
import { lcg, scenario, shelf, reorderInput } from './fixtures.ts'

const total = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)
const spend = (rows: { shelfValueVnd: number }[]) => rows.reduce((sum, row) => sum + row.shelfValueVnd, 0)
const blank = (): MarketMemory => ({ pantry: [], futureDemandDebits: [], deferredNeeds: [], loyalty: [] })
function setup(demand = 1000, noBuyWeightBps = 0) {
  const content = scenario(demand)
  content.skus[0].choice = { comparisonGroupId: 'meal', brandId: 'brand_a', mixWeight: 1, qualityBps: 0 }
  content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps, supplierBetaBps: 10_000,
    substitution: { sameOutletBps: 0, otherOutletBps: 0, deferBps: 0, abandonBps: 10_000, maxDeferralDays: 2 } }], localSupply: [] }
  return ContentSchema.parse(content)
}
const run = (content = setup(), shelves = [shelf({ qty: 10_000 })], overrides: Partial<ChoiceInput> = {}) =>
  chooseDay({ day: 1, content, shelves, carry: {}, rng: lcg(1), priceMath: 'integer', ...overrides })
function secondCategory(content: ReturnType<typeof setup>) {
  content.categories.push({ ...content.categories[0], id: 'C01' })
  content.skus.push({ ...content.skus[0], id: 'water', categoryId: 'C01', choice: { comparisonGroupId: 'drink', brandId: 'brand_b', mixWeight: 1, qualityBps: 0 } })
  content.cohorts[0].weeklyDemandUnits.C01 = 700
  content.cohorts[0].weeklyEnvelopeVnd.C01 = 12_000_000
  content.market!.categories.push({ ...content.market!.categories[0], categoryId: 'C01' })
  return content
}

describe('logit-v3 choice', () => {
  it('ERROR registry seed=1 week=1: opts in without replacing legacy hooks', () => {
    expect(marketModels['logit-v3']).toBe(logitV3)
    expect(marketModels['logit-v2']).toBe(logitV2)
    expect(logitV3.outletReorderDay).not.toBeUndefined()
    expect(total(run().sales)).toBe(1000)
  })

  it('ERROR runner-dispatch seed=1 week=1: the existing weekly runner can persist v3 choice without a seam change', () => {
    const { state, config } = fixtureInventoryCase
    const before = structuredClone(state)
    const selected = { ...config, marketModel: 'logit-v3', priceMath: 'integer' as const }
    const result = resolveWeek(state, [], selected, fixtureContentMini)
    expect(result.state.phase).toBe('REPORT')
    expect(result.state.marketCarry).toBeDefined()
    expect(resolveWeek(state, [], selected, fixtureContentMini)).toEqual(result)
    expect(state).toEqual(before)
    expect(Object.keys(result.state.marketCarry!).some(key => key.startsWith('v3:'))).toBe(true)
    // T271: typed memory persists as its own state field, never inside the numeric carry.
    expect(MarketMemorySchema.parse(result.state.marketMemory)).toEqual(result.state.marketMemory)
  })

  it.each(['integer', 'float'] as const)('ERROR clones-%s seed=1 week=1: M09 sellers split exactly without gaining category attraction', priceMath => {
    const content = setup(1000, 2500)
    const solo = run(content, [shelf({ qty: 10_000 })], { priceMath })
    const pair = run(content, [shelf({ qty: 10_000 }), shelf({ supplierCompanyId: 'company_b', qty: 10_000 })], { priceMath })
    expect(total(solo.sales)).toBe(800)
    expect(total(pair.sales)).toBe(800)
    expect(pair.sales.map(row => row.qty)).toEqual([400, 400])
    expect(pair.carry).toEqual(solo.carry)
  })

  it('ERROR sku-clone seed=1 week=1: identical catalogue variants and shelf fragments do not add attraction', () => {
    const content = setup(1000, 2500)
    const base = run(content)
    content.skus.push({ ...content.skus[0], id: 'clone' })
    const cloned = run(content, [shelf({ qty: 4000 }), shelf({ qty: 6000 }), shelf({ skuId: 'clone', qty: 10_000 })])
    expect(total(cloned.sales)).toBe(total(base.sales))
    expect(cloned.carry).toEqual(base.carry)
    expect(cloned.unmet).toEqual(base.unmet)
  })

  it('ERROR outlet-clone seed=1 week=1: M09 co-located points share one reach pool', () => {
    const content = setup(1000, 2500)
    const base = run(content)
    content.outlets[1].position = { ...content.outlets[0].position }
    const cloned = run(content, [shelf({ qty: 10_000 }), shelf({ outletId: content.outlets[1].id, supplierCompanyId: 'company_b', qty: 10_000 })])
    expect(total(cloned.sales)).toBe(total(base.sales))
    expect(cloned.sales.map(row => row.qty)).toEqual([400, 400])
    expect(cloned.carry).toEqual(base.carry)
  })

  it('ERROR multi-cohort-clone seed=1 week=1: seller splitting consumes no RNG before later choices', () => {
    const content = setup(999, 2500)
    content.cohorts.push({ ...structuredClone(content.cohorts[0]), id: 'second' })
    const solo = run(content)
    const pair = run(content, [shelf({ qty: 10_000 }), shelf({ supplierCompanyId: 'company_b', qty: 10_000 })])
    expect(total(pair.sales)).toBe(total(solo.sales))
    expect(pair.carry).toEqual(solo.carry)
  })

  it('ERROR brand-normalization seed=1 week=1: adding an equal pack variant does not double its brand', () => {
    const content = setup(1000)
    content.skus.push({ ...content.skus[0], id: 'rival', choice: { ...content.skus[0].choice!, brandId: 'brand_b' } })
    const shelves = [shelf(), shelf({ skuId: 'rival', supplierCompanyId: 'company_b' })]
    const base = run(content, shelves)
    content.skus.push({ ...content.skus[0], id: 'new_pack', shelfPriceVnd: 24_000, pack: { ...content.skus[0].pack, standardUnits: 2 } })
    const expanded = run(content, [...shelves, shelf({ skuId: 'new_pack', shelfPriceVnd: 24_000 })])
    const brandUnits = (rows: typeof base.sales) => rows.filter(row => row.supplierCompanyId === 'company_a').reduce((sum, row) => sum + row.qty * content.skus.find(sku => sku.id === row.skuId)!.pack.standardUnits, 0)
    expect(Math.abs(brandUnits(expanded.sales) - brandUnits(base.sales))).toBeLessThanOrEqual(1)
  })

  it('ERROR absent-variant seed=1 week=1: an unoffered equal-value variant cannot penalize its brand', () => {
    const content = setup(1000, 2500)
    const base = run(content)
    content.skus.push({ ...content.skus[0], id: 'unoffered_pack', shelfPriceVnd: 24_000, pack: { ...content.skus[0].pack, standardUnits: 2 } })
    expect(run(content)).toEqual(base)
  })

  it('ERROR eight-sellers seed=1 week=1: ranked sellers and local supply draw from the same demand pool', () => {
    const content = setup(900)
    const shelves = ['local', ...Array.from({ length: 8 }, (_, i) => `company_${i}`)].map(supplierCompanyId => shelf({ supplierCompanyId }))
    const result = run(content, shelves)
    expect(total(result.sales)).toBe(900)
    expect(result.sales.map(row => row.qty)).toEqual(Array(9).fill(100))
    expect(run(content, shelves.reverse()).sales).toEqual(result.sales)
  })

  it('ERROR modifiers seed=1 week=1: demand, budget and sensitivity inputs are honored once', () => {
    const content = setup(1000, 2500)
    const modifier = (demandBps: number, budgetBps = 10_000, sensitivityBps = 10_000) => new Map([
      [`${content.cohorts[0].id}:C07`, { demandBps, budgetBps, sensitivityBps }],
    ])
    expect(total(run(content, undefined, { modifiers: modifier(20_000) }).sales)).toBe(1600)
    expect(total(run(content, undefined, { modifiers: modifier(10_000, 1) }).sales)).toBe(8)
    const shelves = [shelf({ qty: 10_000, shelfPriceVnd: 24_000 })]
    expect(total(run(content, shelves, { modifiers: modifier(10_000, 10_000, 20_000) }).sales))
      .toBeLessThan(total(run(content, shelves).sales))
  })

  it('ERROR wallet seed=1 week=1: M01 categories and cross-category retries share finite weekly money', () => {
    const content = secondCategory(setup(100))
    content.cohorts[0].weeklyEnvelopeVnd = { C07: 120_000, C01: 120_000 }
    content.cohorts[0].weeklyWalletVnd = 300_000
    const shelves = [shelf(), shelf({ skuId: 'water' })]
    let carry = {}, spent = 0
    for (let day = 1; day <= 7; day++) {
      const result = run(content, shelves, { day, carry })
      carry = result.carry; spent += spend(result.sales)
      expect(spent).toBeLessThanOrEqual(300_000)
    }
    expect(spent).toBe(288_000) // 150k per category, indivisible 12k packs.
    const next = run(content, shelves, { day: 8, carry })
    expect(spend(next.sales)).toBe(288_000)
    expect(Object.keys(next.carry).filter(key => key.includes('wallet'))).toHaveLength(1)
  })

  it('ERROR transaction seed=1 week=1: M01 a cluster wallet cannot make one oversized pack affordable', () => {
    const content = setup(100)
    content.cohorts[0].maxTransactionVnd = 11_999
    expect(run(content).sales).toEqual([])
    content.cohorts[0].maxTransactionVnd = 12_000
    expect(total(run(content).sales)).toBe(100)
  })

  it('ERROR distance seed=1 week=1: normalized distance changes store choice, not demand', () => {
    const content = setup(1000)
    content.clusters[0].position = { ...content.outlets[0].position }
    content.market!.regions = [{ regionId: content.regions[0].id, storeChoiceLambdaBps: 5000, distancePenaltyBps: 100_000 }]
    content.outlets[1].position = { x: content.map.width, y: content.map.height }
    const result = run(content, [shelf(), shelf({ outletId: content.outlets[1].id, supplierCompanyId: 'company_b' })])
    expect(total(result.sales)).toBe(1000)
    expect(result.sales.find(row => row.supplierCompanyId === 'company_a')!.qty).toBeGreaterThan(900)
  })

  it('ERROR brand-service seed=1 week=1: typed affinities apply at their own nest once', () => {
    const content = setup(1000)
    content.market!.categories[0].brandWeightBps = 20_000
    content.market!.categories[0].serviceWeightBps = 10_000
    content.skus.push({ ...content.skus[0], id: 'rival', choice: { ...content.skus[0].choice!, brandId: 'brand_b' } })
    const memory = blank()
    memory.loyalty = [{ kind: 'BRAND', cohortId: content.cohorts[0].id, brandId: 'brand_a', affinityBps: 10_000 },
      { kind: 'OUTLET', cohortId: content.cohorts[0].id, outletId: content.outlets[0].id, affinityBps: 10_000 }]
    const result = run(content, [shelf(), shelf({ skuId: 'rival', supplierCompanyId: 'company_b' })], { memory })
    expect(result.sales.find(row => row.supplierCompanyId === 'company_a')!.qty).toBeGreaterThan(850)
    expect(result.memory.loyalty).toEqual(memory.loyalty)
  })

  it('ERROR price-quality seed=1 week=1: shelf price and quality affect choice, never wholesale price', () => {
    const content = setup(1000, 2500)
    const low = run(content)
    const high = run(content, [shelf({ qty: 10_000, shelfPriceVnd: 24_000 })])
    expect(total(high.sales)).toBeLessThan(total(low.sales))
    content.skus[0].wholesalePriceVnd = 1
    expect(run(content)).toEqual(low)
    content.skus[0].choice!.qualityBps = 10_000
    expect(total(run(content).sales)).toBeGreaterThan(total(low.sales))
  })

  it('ERROR group-guard seed=1 week=1: M03 unlike uses never substitute without a directed edge', () => {
    const content = secondCategory(setup(100))
    content.cohorts[0].weeklyDemandUnits.C01 = 0
    Object.assign(content.market!.categories[0].substitution!, { sameOutletBps: 10_000, abandonBps: 0 })
    const shelves = [shelf({ qty: 0 }), shelf({ skuId: 'water' })]
    expect(run(content, shelves).sales).toEqual([])
    content.market!.substitutions = [{ fromGroupId: 'meal', toGroupId: 'drink', weightBps: 10_000 }]
    const result = run(content, shelves)
    expect(total(result.sales)).toBe(100)
    expect(result.sales[0].skuId).toBe('water')
    expect(result.unmet).toEqual([])
  })

  it('ERROR source-budget seed=1 week=1: M03 substitute uses source money, not a new target envelope', () => {
    const content = secondCategory(setup(100))
    content.cohorts[0].weeklyDemandUnits.C01 = 0
    content.cohorts[0].weeklyEnvelopeVnd.C07 = 24_000
    content.cohorts[0].weeklyEnvelopeVnd.C01 = 0
    Object.assign(content.market!.categories[0].substitution!, { sameOutletBps: 10_000, abandonBps: 0 })
    content.market!.substitutions = [{ fromGroupId: 'meal', toGroupId: 'drink', weightBps: 10_000 }]
    const result = run(content, [shelf({ qty: 0 }), shelf({ skuId: 'water' })])
    expect(total(result.sales)).toBe(2)
    expect(spend(result.sales)).toBe(24_000)
    expect(total(result.unmet)).toBe(98)
  })

  it('ERROR single-reallocation seed=1 week=1: branch failure cannot recurse or sell more standard units', () => {
    const content = setup(100)
    content.skus.push({ ...content.skus[0], id: 'other_pack', pack: { ...content.skus[0].pack, standardUnits: 3 }, shelfPriceVnd: 36_000 })
    Object.assign(content.market!.categories[0].substitution!, { sameOutletBps: 10_000, abandonBps: 0 })
    const result = run(content, [shelf({ qty: 0 }), shelf({ skuId: 'other_pack', qty: 1, shelfPriceVnd: 36_000 })])
    expect(total(result.sales)).toBe(1)
    expect(result.sales[0].qty * 3).toBeLessThanOrEqual(100)
    expect(result.memory.deferredNeeds).toEqual([])
  })

  it('ERROR other-outlet seed=1 week=1: M03 stockout can move once to a different physical point', () => {
    const content = setup(100)
    Object.assign(content.market!.categories[0].substitution!, { otherOutletBps: 10_000, abandonBps: 0 })
    const result = run(content, [shelf({ qty: 0 }), shelf({ outletId: content.outlets[1].id, qty: 100 })])
    expect(total(result.sales)).toBe(100)
    expect(result.unmet).toEqual([])
  })

  it('ERROR deferral seed=1 week=1: M03 carries an identified budget-capped need once, including across a week', () => {
    const content = setup(100)
    Object.assign(content.market!.categories[0].substitution!, { deferBps: 10_000, abandonBps: 0 })
    const first = logitV3.sellOutDay({ day: 7, content, shelves: [shelf({ qty: 0 })], carry: {}, rng: lcg(1) })
    const memory = first.memory!
    expect(memory.deferredNeeds).toHaveLength(1)
    expect(memory.deferredNeeds[0]).toMatchObject({ units: 100, createdDay: 7, expiryDay: 9, budgetVnd: 1_000_000_000 })
    content.cohorts[0].weeklyDemandUnits.C07 = 0
    const fulfilled = logitV3.sellOutDay({ day: 8, content, shelves: [shelf()], carry: first.carry, memory, rng: lcg(1) })
    expect(total(fulfilled.sales)).toBe(100)
    expect(fulfilled.memory!.deferredNeeds).toEqual([])
    const retryFailed = logitV3.sellOutDay({ day: 8, content, shelves: [shelf({ qty: 0 })], carry: first.carry, memory, rng: lcg(1) })
    expect(total(retryFailed.unmet)).toBe(100)
    expect(retryFailed.unmet[0].branch).toBe('LOST')
    expect(retryFailed.memory!.deferredNeeds).toEqual([])
    const expired = logitV3.sellOutDay({ day: 10, content, shelves: [shelf()], carry: first.carry, memory, rng: lcg(1) })
    expect(expired.sales).toEqual([])
  })

  it('ERROR deferral-identities seed=1 week=1: clearing multiple cohorts retries cannot reuse current-day IDs', () => {
    const content = setup(100)
    content.cohorts.push({ ...structuredClone(content.cohorts[0]), id: 'second' })
    Object.assign(content.market!.categories[0].substitution!, { deferBps: 10_000, abandonBps: 0 })
    const first = run(content, [shelf({ qty: 0 })])
    const second = run(content, [shelf({ qty: 0 })], { day: 2, carry: first.carry, memory: first.memory })
    expect(second.memory.deferredNeeds).toHaveLength(2)
    expect(() => MarketMemorySchema.parse(second.memory)).not.toThrow()
    expect(new Set(second.memory.deferredNeeds.map(row => row.id)).size).toBe(2)
  })

  it('ERROR pack-conservation seed=1 week=1: fractional daily needs eventually form whole packs without creating demand', () => {
    const content = setup(1)
    content.skus[0].pack.standardUnits = 3
    let carry = {}, units = 0
    for (let day = 1; day <= 21; day++) {
      const result = run(content, [shelf()], { day, carry })
      carry = result.carry
      units += total(result.sales) * 3
      expect(units).toBeLessThanOrEqual(day)
    }
    expect(units).toBe(21)
  })

  it('ERROR expired-budget seed=1 week=2: a deferred need cannot spend beyond its original budget', () => {
    const content = setup(100)
    const memory = blank()
    memory.deferredNeeds.push({ id: 'pending', cohortId: content.cohorts[0].id, categoryId: 'C07', comparisonGroupId: 'meal',
      units: 100, budgetVnd: 12_000, createdDay: 7, expiryDay: 9 })
    content.cohorts[0].weeklyDemandUnits.C07 = 0
    const result = run(content, [shelf()], { day: 8, memory })
    expect(total(result.sales)).toBe(1)
    expect(result.memory.deferredNeeds).toEqual([])
  })

  it('ERROR daily-needs seed=1 week=1: pantry-adjusted needs retain the original fractional schedule', () => {
    const content = setup(1)
    content.cohorts[0].weeklyDemandUnits.C07 = 3
    const input = { day: 1, content, shelves: [shelf()], carry: {}, rng: lcg(1) }
    const generated = choiceNeeds(input)
    expect(generated.needs[0].units).toBe(0)
    const result = run(content, [shelf()], { needs: generated.needs.map(row => ({ ...row, units: 0 })) })
    expect(result.sales).toEqual([])
    expect(result.carry).toMatchObject(generated.carry)
    expect(() => run(content, [shelf()], { needs: [{ ...generated.needs[0], day: 2 }] })).toThrow('Invalid daily choice need')
    expect(() => run(content, [shelf()], { needs: [generated.needs[0], generated.needs[0]] })).toThrow('Invalid daily choice need')
  })

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('ERROR deterministic seed=%i week=1: pure and permutation-invariant with exact money and stock', seed => {
    const rng = lcg(seed), content = setup(127)
    const shelves = [shelf({ qty: rng.nextInt(80), shelfPriceVnd: rng.nextInt(30_000) }),
      shelf({ outletId: content.outlets[1].id, qty: rng.nextInt(80), shelfPriceVnd: rng.nextInt(30_000), supplierCompanyId: 'company_b' })]
    const before = structuredClone({ content, shelves })
    const result = run(content, shelves, { rng: lcg(seed) })
    expect(run(content, [...shelves].reverse(), { rng: lcg(seed) })).toEqual(result)
    expect({ content, shelves }).toEqual(before)
    for (const sale of result.sales) {
      const source = shelves.find(row => row.outletId === sale.outletId && row.supplierCompanyId === sale.supplierCompanyId)!
      expect(sale.qty).toBeLessThanOrEqual(source.qty)
      expect(sale.shelfValueVnd).toBe(sale.qty * source.shelfPriceVnd)
      expect(Number.isSafeInteger(sale.shelfValueVnd)).toBe(true)
    }
    expect(total(result.sales)).toBeLessThanOrEqual(127)
  })

  it('ERROR bounded-memory seed=1 week=1..52: daily model-only carry does not grow with elapsed weeks', () => {
    const content = setup(2)
    Object.assign(content.market!.categories[0].substitution!, { deferBps: 10_000, abandonBps: 0 })
    let carry = {}, memory: MarketMemory | undefined, largest = 0
    for (let day = 1; day <= 364; day++) {
      const result = logitV3.sellOutDay({ day, content, shelves: [shelf({ qty: 0 })], carry, memory, rng: lcg(day) })
      carry = result.carry; memory = result.memory
      largest = Math.max(largest, Object.keys(carry).length)
      expect(memory!.deferredNeeds).toHaveLength(1)
    }
    expect(largest).toBeLessThanOrEqual(3)
  })

  it('ERROR validation seed=1 week=1: rejects unsafe money, bad numeric carry and unknown memory references', () => {
    expect(() => run(setup(), [shelf({ qty: -1 })])).toThrow()
    expect(() => run(setup(), [shelf()], { carry: { bad: 0.5 } })).toThrow()
    const content = setup()
    content.cohorts[0].weeklyWalletVnd = Number.MAX_SAFE_INTEGER
    content.cohorts[0].count = 2
    expect(() => run(content)).toThrow()
    const memory = blank()
    memory.loyalty.push({ kind: 'OUTLET', cohortId: 'missing', outletId: 'missing', affinityBps: 1 })
    expect(() => run(setup(), [shelf()], { memory })).toThrow('Unknown loyalty reference')
  })

  it('ERROR integer-utility seed=1 week=1: additive utility shares deterministic integer exp quantization', () => {
    expect(integerUtilityWeight(0)).toBe(WEIGHT_SCALE)
    expect(integerUtilityWeight(10_000)).toBe(2_718_282)
    expect(integerUtilityWeight(-10_000)).toBe(367_879)
    expect(integerUtilityWeight(100_000)).toBe(WEIGHT_SCALE * 1000)
    expect(() => integerUtilityWeight(0.5)).toThrow('Unsafe market utility')
  })
})

describe('F11 group demand and SKU economics', () => {
  function grouped() {
    const content = setup(100)
    content.skus.push({ ...structuredClone(content.skus[0]), id: 'paper',
      choice: { comparisonGroupId: 'paper', brandId: 'brand_b', mixWeight: 1, qualityBps: 0 } })
    content.cohorts[0].weeklyDemandByGroupMilliUnits = { meal: 10_500, paper: 252_000 }
    return ContentSchema.parse(content)
  }

  it('ERROR F11 #6 seed=1 week=1: group totals survive daily allocation and whole-pack checkout', () => {
    const content = grouped(), before = structuredClone(content)
    const sold = new Map<string, number>()
    let carry: MarketCarry = {}
    for (let day = 1; day <= 14; day++) {
      const result = run(content, [shelf(), shelf({ skuId: 'paper' })], { day, carry })
      for (const sale of result.sales) sold.set(sale.skuId, (sold.get(sale.skuId) ?? 0) + sale.qty)
      carry = result.carry
    }
    expect(sold.get('noodle_cup')).toBe(21)
    expect(sold.get('paper')).toBe(504)
    expect(content).toEqual(before)
    expect(Object.keys(carry).filter(id => id.includes('daily-milli'))).toHaveLength(0)
  })

  it('ERROR F11 #8 seed=1 week=1: milli-unit and modifier fractions carry before daily rounding', () => {
    const content = setup(1)
    content.cohorts[0].weeklyDemandByGroupMilliUnits = { meal: 7_425_000 }
    const totals = [0, 0]
    let carry: MarketCarry = {}
    const input = { day: 1, content, shelves: [], carry, rng: lcg(1) }
    for (let day = 1; day <= 14; day++) {
      const result = choiceNeeds({ ...input, day, carry })
      totals[Math.floor((day - 1) / 7)] += result.needs[0].units
      carry = result.carry
    }
    expect(totals).toEqual([7425, 7425])
    content.cohorts[0].weeklyDemandByGroupMilliUnits.meal = 1000
    carry = {}
    let total = 0
    const modifiers = new Map([[`${content.cohorts[0].id}:C07`, { demandBps: 5000, budgetBps: 10000, sensitivityBps: 10000 }]])
    for (let day = 1; day <= 14; day++) {
      const result = choiceNeeds({ ...input, day, carry, modifiers })
      total += result.needs[0].units; carry = result.carry
    }
    expect(total).toBe(1)
    expect(carry).toEqual({})
  })

  it('ERROR F11 #10 seed=1 week=1: SKU beta overrides category beta and modifiers apply once', () => {
    const content = setup(1000, 2500)
    content.cohorts[0].priceSensitivityByCategoryBps = { C07: 100_000 }
    const shelves = [shelf({ shelfPriceVnd: 24_000 })]
    const high = run(content, shelves)
    const overridden = structuredClone(content)
    overridden.skus[0].priceSensitivityBps = 80_000
    const category = structuredClone(content)
    category.cohorts[0].priceSensitivityByCategoryBps = { C07: 80_000 }
    const low = run(overridden, shelves)
    expect(low.sales).toEqual(run(category, shelves).sales)
    expect(total(low.sales)).toBeGreaterThan(total(high.sales))
    const modifiers = new Map([[`${content.cohorts[0].id}:C07`, { demandBps: 10000, budgetBps: 10000, sensitivityBps: 5000 }]])
    expect(run(overridden, shelves, { modifiers }).sales).toEqual(run(category, shelves, { modifiers }).sales)
  })

  it('ERROR F11 #10 seed=1 week=1: v3 generated shelf prices honor SKU markup, absent retains the legacy hook', () => {
    const content = setup()
    const input = () => reorderInput({ content, rng: lcg(1) })
    expect(logitV3.outletReorderDay(input())).toEqual(logitV2.outletReorderDay(input()))
    content.skus[0].outletMarkupBps = 2500
    const orders = logitV3.outletReorderDay(input())
    expect(orders.length).toBeGreaterThan(0)
    expect(orders.every(order => order.shelfPriceVnd === 12500)).toBe(true)
  })

  it('ERROR F11 group-pantry seed=1 week=1: stockpiling never borrows or debits an unlike use', () => {
    const content = grouped()
    content.market!.categories[0].pantry = { maxWeeks: 1, capacityUnitsPerHousehold: 10000, weeklyDecayBps: 0 }
    content.cohorts[0].weeklyDemandByGroupMilliUnits = { meal: 70_000, paper: 140_000 }
    const shelves = [shelf({ shelfPriceVnd: 10000 }), shelf({ skuId: 'paper' })]
    const first = logitV3.sellOutDay({ day: 1, content, shelves, carry: {}, rng: lcg(1), priceMath: 'integer' })
    expect(first.sales.find(row => row.skuId === 'noodle_cup')!.qty).toBe(80)
    expect(first.sales.find(row => row.skuId === 'paper')!.qty).toBe(20)
    const second = logitV3.sellOutDay({ day: 2, content, shelves: [shelf(), shelf({ skuId: 'paper' })],
      carry: first.carry, memory: first.memory, rng: lcg(2), priceMath: 'integer' })
    expect(second.sales).toHaveLength(1)
    expect(second.sales[0].skuId).toBe('paper')
    expect(second.sales[0].qty).toBe(20)
    expect(second.memory!.futureDemandDebits.every(row => row.units === 10)).toBe(true)
  })
})

describe('logit-v3 pantry wiring', () => {
  const pantry = (content = setup(100)) => {
    content.market!.categories[0].pantry = { maxWeeks: 1, capacityUnitsPerHousehold: 10_000, weeklyDecayBps: 0 }
    return ContentSchema.parse(content)
  }
  const day = (content: ReturnType<typeof setup>, n: number, shelves: ReturnType<typeof shelf>[], previous: { carry?: MarketCarry; memory?: MarketMemory } = {}) =>
    logitV3.sellOutDay({ day: n, content, shelves, carry: previous.carry ?? {}, memory: previous.memory, rng: lcg(n), priceMath: 'integer' })
  const cheap = (overrides = {}) => shelf({ qty: 10_000, shelfPriceVnd: 10_000, ...overrides })

  it('ERROR no-pantry seed=1 week=1: without pantry rules or a price cut v3 is choice with its typed memory', () => {
    for (const [content, shelves] of [[setup(100), [cheap()]], [pantry(), [shelf({ qty: 10_000 })]]] as const) {
      const direct = chooseDay({ day: 1, content, shelves: [...shelves], carry: {}, rng: lcg(1), priceMath: 'integer' })
      expect(day(content, 1, [...shelves])).toEqual({ sales: direct.sales, unmet: direct.unmet, carry: direct.carry, memory: direct.memory })
    }
  })

  it('ERROR pantry seed=1 week=1: a price cut pulls future need forward, later days consume it once', () => {
    const content = pantry()
    const first = day(content, 1, [cheap()])
    expect(total(first.sales)).toBe(800) // today 100 + days 2..8 reserved
    expect(first.memory!.futureDemandDebits.map(row => row.day)).toEqual([2, 3, 4, 5, 6, 7, 8])
    const second = day(content, 2, [shelf({ qty: 10_000 })], first)
    expect(second.sales).toEqual([])
    expect(second.memory!.futureDemandDebits).toHaveLength(6)
    let previous = second, units = 800
    for (let n = 3; n <= 14; n++) { previous = day(content, n, [shelf({ qty: 10_000 })], previous); units += total(previous.sales) }
    expect(units).toBe(1400) // exactly 14 days of need over the two weeks
    expect(previous.memory!.pantry).toEqual([])
  })

  it('ERROR pantry-bounds seed=1 week=1: fresh expiry, remaining envelope and transaction cap limit extra buys', () => {
    const fresh = pantry()
    fresh.skus[0].expiryDays = 3
    expect(total(day(fresh, 1, [cheap()]).sales)).toBe(300)
    const tight = pantry()
    tight.cohorts[0].weeklyEnvelopeVnd.C07 = 1_500_000
    const limited = day(tight, 1, [cheap()])
    expect(total(limited.sales)).toBe(150)
    expect(spend(limited.sales)).toBe(1_500_000)
    const capped = pantry()
    capped.cohorts[0].maxTransactionVnd = 9_999
    expect(day(capped, 1, [cheap()]).sales).toEqual([])
  })

  it.each(['company_b', 'local'])('ERROR pantry-stock-%s seed=1 week=1: final attribution and residual stock conserve each supplier', seller => {
    const content = pantry(setup(10))
    const shelves = [cheap({ qty: 10 }), cheap({ qty: 10, supplierCompanyId: seller })]
    const before = structuredClone(shelves)
    const ordinary = run(content, shelves)
    expect(ordinary.sales.map(row => row.qty)).toEqual([5, 5])
    for (const residual of ordinary.stock) {
      const source = shelves.find(row => row.supplierCompanyId === residual.supplierCompanyId)!
      const sold = ordinary.sales.find(row => row.supplierCompanyId === residual.supplierCompanyId)!.qty
      expect(residual.qty).toBe(source.qty - sold)
    }
    const result = day(content, 1, shelves)
    expect(result.sales.map(row => row.qty)).toEqual([10, 10])
    expect(total(result.memory!.pantry)).toBe(10)
    for (const sale of result.sales) {
      expect(sale.qty).toBeLessThanOrEqual(shelves.find(row => row.supplierCompanyId === sale.supplierCompanyId)!.qty)
      expect(sale.shelfValueVnd).toBe(sale.qty * 10_000)
    }
    expect(day(content, 1, [...shelves].reverse())).toEqual(result)
    expect(shelves).toEqual(before)
  })

  it('ERROR F12 match-end seed=364 week=52: the final day cannot borrow post-match consumption', () => {
    const content = pantry(setup(10))
    const result = logitV3.sellOutDay({ day: 364, endDay: 364, content, shelves: [cheap()], carry: {}, rng: lcg(364), priceMath: 'integer' })
    expect(total(result.sales)).toBe(10)
    expect(result.memory!.pantry).toEqual([])
    expect(result.memory!.futureDemandDebits).toEqual([])
    const penultimate = logitV3.sellOutDay({ day: 363, endDay: 364, content, shelves: [cheap()], carry: {}, rng: lcg(363), priceMath: 'integer' })
    expect(total(penultimate.sales)).toBe(20)
    expect(penultimate.memory!.futureDemandDebits.map(row => row.day)).toEqual([364])
  })

  it('ERROR F12 source-expiry seed=1 week=1: consume ordinary and residual goods FEFO without renewing expiry', () => {
    const content = pantry(setup(10))
    const shelves = [cheap({ qty: 80, lots: [
      { id: 'young', qty: 65, receivedDay: 0, expiryDay: 30 },
      { id: 'old', qty: 10, receivedDay: 0, expiryDay: 2 },
      { id: 'middle', qty: 5, receivedDay: 0, expiryDay: 3 },
    ] })]
    const before = structuredClone(shelves)
    const result = day(content, 1, shelves)
    expect(total(result.sales)).toBe(80)
    expect(total(result.memory!.pantry.filter(lot => lot.expiryDay === 3))).toBe(5)
    expect(total(result.memory!.pantry.filter(lot => lot.expiryDay === 30))).toBe(65)
    expect(result.memory!.pantry.every(lot => lot.expiryDay > Number(lot.id.split('_')[1]))).toBe(true)
    expect(day(content, 2, [shelf()], result).sales).toEqual([])
    expect(shelves).toEqual(before)
    const blocked = day(content, 1, [cheap({ qty: 80, lots: [
      { id: 'old', qty: 15, receivedDay: 0, expiryDay: 2 },
      { id: 'young', qty: 65, receivedDay: 0, expiryDay: 30 },
    ] })])
    expect(total(blocked.sales)).toBe(10)
    expect(blocked.memory!.pantry).toEqual([])
  })

  it('ERROR F12 supplier-expiry seed=1 week=1: reservations fit the actual residual source seller', () => {
    const content = pantry(setup(10))
    const shelves = [
      cheap({ qty: 20, lots: [{ id: 'a', qty: 20, receivedDay: 0, expiryDay: 2 }] }),
      cheap({ qty: 20, supplierCompanyId: 'company_b', lots: [{ id: 'b', qty: 20, receivedDay: 0, expiryDay: 30 }] }),
    ]
    const result = day(content, 1, shelves)
    expect(result.sales.map(row => row.qty)).toEqual([5, 20])
    expect(total(result.memory!.pantry)).toBe(15)
    expect(result.memory!.pantry.every(lot => lot.expiryDay === 30)).toBe(true)
    expect(day(content, 1, [...shelves].reverse())).toEqual(result)
    expect(() => day(content, 1, [cheap({ qty: 20, lots: [{ id: 'bad', qty: 21, receivedDay: 0, expiryDay: 30 }] })])).toThrow('Invalid shelf lot provenance')
  })

  it('ERROR pantry-clones seed=1 week=1: M09 identical sellers split stockpile purchases exactly', () => {
    const content = pantry()
    const pair = day(content, 1, [cheap(), cheap({ supplierCompanyId: 'company_b' })])
    expect(pair.sales.map(row => row.qty)).toEqual([400, 400])
    expect(pair.memory).toEqual(day(content, 1, [cheap()]).memory)
  })
})
