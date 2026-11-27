import { ContentSchema } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { marketModels, type MarketCarry, type SellOutInput } from '../../src/market/index.ts'
import { lcg, scenario, shelf } from './fixtures.ts'

const key = 'factory_households:C07'
const identity = { demandBps: 10_000, budgetBps: 10_000, sensitivityBps: 10_000 }
const total = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)
const modifiers = (override: Partial<typeof identity> = {}): NonNullable<SellOutInput['modifiers']> => new Map([[key, { ...identity, ...override }]])

for (const modelId of ['logit-v1', 'logit-v2']) describe(`${modelId} sell-out modifiers`, () => {
  const sellOutDay = marketModels[modelId].sellOutDay

  it('ERROR demand-category seed=1 week=1: 15000 bps raises only the targeted category', () => {
    const content = scenario(100)
    content.categories.push({ ...content.categories[0], id: 'C99' })
    content.skus.push({ ...content.skus[0], id: 'control_sku', categoryId: 'C99' })
    content.cohorts[0].weeklyDemandUnits.C99 = 700
    content.cohorts[0].weeklyEnvelopeVnd.C99 = 1_000_000_000
    content.market = { categories: content.categories.map(category => ({ categoryId: category.id, noBuyWeightBps: 2500, supplierBetaBps: 10_000 })), localSupply: [] }
    const input = { day: 1, content: ContentSchema.parse(content), shelves: content.skus.map(sku => shelf({ skuId: sku.id })), carry: {} }
    const baseline = sellOutDay({ ...input, rng: lcg(1) })
    const changed = sellOutDay({ ...input, modifiers: modifiers({ demandBps: 15_000 }), rng: lcg(1) })
    const sales = (result: typeof baseline, skuId: string) => result.sales.filter(row => row.skuId === skuId)
    expect(total(sales(baseline, 'noodle_cup'))).toBe(modelId === 'logit-v1' ? 100 : 80)
    expect(total(sales(changed, 'noodle_cup'))).toBe(modelId === 'logit-v1' ? 150 : 120)
    expect(sales(changed, 'control_sku')).toEqual(sales(baseline, 'control_sku'))
    expect(changed.carry['wallet:0:factory_households:C99']).toBe(baseline.carry['wallet:0:factory_households:C99'])
    expect(changed.unmet).toEqual([])
  })

  it('ERROR sensitivity-price seed=1 week=1: 20000 bps makes a seller lose more units after a price rise', () => {
    const content = scenario(1000)
    content.cohorts[0].priceSensitivityBps = 10_000
    content.cohorts[0].priceSensitivityByCategoryBps = { C07: 20_001 }
    content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 2500, supplierBetaBps: 10_000 }], localSupply: [] }
    const shelves = [shelf({ qty: 10_000 }), shelf({ supplierCompanyId: 'company_b', qty: 10_000 })]
    const run = (sensitivityBps: number, raised = false) => sellOutDay({
      day: 1, content: ContentSchema.parse(content), carry: {}, rng: lcg(1), modifiers: modifiers({ sensitivityBps }),
      shelves: raised ? [{ ...shelves[0], shelfPriceVnd: 14_400 }, shelves[1]] : shelves,
    })
    const sold = (result: ReturnType<typeof sellOutDay>) => total(result.sales.filter(row => row.supplierCompanyId === 'company_a'))
    expect(run(20_000)).toEqual(run(10_000))
    const ordinaryLoss = sold(run(10_000)) - sold(run(10_000, true))
    const strongerLoss = sold(run(20_000)) - sold(run(20_000, true))
    expect(ordinaryLoss).toBeGreaterThan(0)
    expect(strongerLoss).toBeGreaterThan(ordinaryLoss)
    const scaled = run(15_001, true)
    content.cohorts[0].priceSensitivityByCategoryBps.C07 = 30_003
    expect(run(10_000, true)).toEqual(scaled)
  })

  it('ERROR demand-remainders seed=1 week=1: scales aggregate weekly standard units before division and packing', () => {
    const content = scenario(0)
    content.cohorts[0].count = 3
    content.cohorts[0].weeklyDemandUnits.C07 = 5
    content.skus[0].pack.standardUnits = 3
    let carry: MarketCarry = { [`daily:${key}`]: 2, 'units:factory_households:noodle_cup': 1 }
    let sold = 0
    for (let day = 1; day <= 7; day++) {
      const result = sellOutDay({ day, content, shelves: [shelf()], carry, modifiers: modifiers({ demandBps: 15_000 }), rng: lcg(1) })
      sold += total(result.sales)
      carry = result.carry
    }
    expect(sold).toBe(7)
    expect(carry[`daily:${key}`]).toBe(2)
    expect(carry['units:factory_households:noodle_cup']).toBe(2)
  })

  it('ERROR budget-cap-reset seed=1 week=2: scales the aggregate weekly wallet once, preserves zero and resets next week', () => {
    const content = scenario(10)
    content.cohorts[0].count = 3
    content.cohorts[0].weeklyEnvelopeVnd.C07 = 8001
    let carry: MarketCarry = {}
    let spend = 0
    for (let day = 1; day <= 7; day++) {
      const result = sellOutDay({ day, content, shelves: [shelf()], carry, rng: lcg(1), modifiers: modifiers({ budgetBps: day === 1 ? 15_000 : 20_000 }) })
      spend += result.sales.reduce((sum, row) => sum + row.shelfValueVnd, 0)
      expect(total(result.sales)).toBe(day === 1 ? 3 : 0)
      expect(result.carry[`wallet:0:${key}`]).toBe(4)
      carry = result.carry
    }
    expect(spend).toBe(36_000)
    const nextWeek = sellOutDay({ day: 8, content, shelves: [shelf()], carry, rng: lcg(1), modifiers: modifiers({ budgetBps: 20_000 }) })
    expect(total(nextWeek.sales)).toBe(4)
    expect(nextWeek.carry[`wallet:1:${key}`]).toBe(6)
    expect(nextWeek.carry).not.toHaveProperty(`wallet:0:${key}`)
    const empty = sellOutDay({ day: 2, content, shelves: [shelf()], carry: { [`wallet:0:${key}`]: 0 }, modifiers: modifiers({ budgetBps: 20_000 }), rng: lcg(1) })
    expect(empty.sales).toEqual([])
    expect(empty.carry[`wallet:0:${key}`]).toBe(0)
  })

  it('ERROR modifier-identity seed=1 week=2: undefined, empty, identity and unrelated entries preserve output and RNG', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const rng = lcg(seed)
      const content = scenario(rng.nextInt(101))
      content.cohorts[0].weeklyDemandUnits.C07 += 3
      content.skus[0].pack.standardUnits = 3
      content.skus.push({ ...content.skus[0], id: 'second_sku', pack: { ...content.skus[0].pack, standardUnits: 2 } })
      content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 2500, supplierBetaBps: 10_000 }], localSupply: [] }
      const shelves = content.skus.flatMap(sku => [shelf({ skuId: sku.id, qty: rng.nextInt(51) }),
        shelf({ skuId: sku.id, qty: rng.nextInt(51), supplierCompanyId: 'company_b', shelfPriceVnd: 13_200 })])
      let carry: MarketCarry = { [`daily:${key}`]: 2, 'deferred:1:factory_households:noodle_cup': 3 }
      for (let day = 1; day <= 9; day++) {
        const input = { day, content, shelves, carry }
        const baselineRng = lcg(seed)
        const baseline = sellOutDay({ ...input, rng: baselineRng })
        const nextDraw = baselineRng.nextU32()
        for (const map of [undefined, new Map(), modifiers(), new Map([['unrelated:C99', { ...identity, demandBps: 15_000 }]])]) {
          const candidateRng = lcg(seed)
          const label = `ERROR modifier-identity seed=${seed} week=${Math.ceil(day / 7)}`
          expect(sellOutDay({ ...input, modifiers: map, rng: candidateRng }), label).toEqual(baseline)
          expect(candidateRng.nextU32(), label).toBe(nextDraw)
        }
        carry = baseline.carry
      }
    }
  })

  it('ERROR modifier-purity seed=1 week=1: never mutates content, shelves, carry or modifier entries', () => {
    const input = { day: 2, content: scenario(), shelves: [shelf({ qty: 0 }), shelf({ supplierCompanyId: 'company_b', qty: 10 })],
      carry: { [`daily:${key}`]: 3, 'deferred:2:factory_households:noodle_cup': 5 },
      modifiers: modifiers({ demandBps: 15_000, budgetBps: 5000, sensitivityBps: 20_000 }) }
    const before = structuredClone(input)
    const result = sellOutDay({ ...input, rng: lcg(1) })
    expect(input).toEqual(before)
    expect(sellOutDay({ ...input, rng: lcg(1) })).toEqual(result)
    expect(sellOutDay({ ...input, shelves: [...input.shelves].reverse(), rng: lcg(1) })).toEqual(result)
  })

  it('ERROR bigint-scale seed=1 week=1: retains exact floors with intermediates beyond safe integer range', () => {
    const content = scenario(0)
    content.cohorts[0].weeklyEnvelopeVnd.C07 = Number.MAX_SAFE_INTEGER
    content.cohorts[0].weeklyDemandUnits.C07 = 15
    const result = sellOutDay({ day: 1, content, shelves: [shelf({ shelfPriceVnd: 0 })], carry: {}, modifiers: modifiers({ budgetBps: 5000, demandBps: 15_001 }), rng: lcg(1) })
    expect(result.carry[`wallet:0:${key}`]).toBe(4_503_599_627_370_495)
    expect(total(result.sales)).toBe(3)
    expect(result.carry[`daily:${key}`]).toBe(1)
    content.cohorts[0].weeklyDemandUnits.C07 = Number.MAX_SAFE_INTEGER
    const largeDemand = sellOutDay({ day: 1, content, shelves: [], carry: {}, modifiers: modifiers({ demandBps: 5000, budgetBps: 5000 }), rng: lcg(1) })
    expect(total(largeDemand.unmet)).toBe(643_371_375_338_642)
    expect(largeDemand.carry[`daily:${key}`]).toBe(1)
  })

  it.each(['demandBps', 'budgetBps', 'sensitivityBps'] as const)('ERROR invalid-%s seed=1 week=1: rejects invalid numeric values and scaled overflow', field => {
    const content = scenario(20_000)
    content.cohorts[0].priceSensitivityBps = 20_000
    const run = (value: number) => sellOutDay({ day: 1, content, shelves: [], carry: {}, modifiers: modifiers({ [field]: value }), rng: lcg(1) })
    for (const invalid of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, Number.MAX_SAFE_INTEGER]) expect(() => run(invalid)).toThrow()
    const unused = new Map([['unrelated:C99', { ...identity, [field]: NaN }]])
    expect(() => sellOutDay({ day: 1, content, shelves: [], carry: {}, modifiers: unused, rng: lcg(1) })).toThrow()
  })

  it('ERROR zero-modifiers seed=1 week=1: accepts nonnegative integer multipliers without clamping', () => {
    const input = { day: 1, content: scenario(), shelves: [shelf()], carry: {} }
    expect(sellOutDay({ ...input, modifiers: modifiers({ demandBps: 0 }), rng: lcg(1) }).sales).toEqual([])
    const noBudget = sellOutDay({ ...input, modifiers: modifiers({ budgetBps: 0 }), rng: lcg(1) })
    expect(noBudget.sales).toEqual([])
    expect(noBudget.carry[`wallet:0:${key}`]).toBe(0)
    const shelves = [shelf(), shelf({ supplierCompanyId: 'company_b', shelfPriceVnd: 24_000 })]
    const noSensitivity = sellOutDay({ ...input, shelves, modifiers: modifiers({ sensitivityBps: 0 }), rng: lcg(1) })
    expect(noSensitivity.sales.map(row => row.qty)).toEqual([50, 50])
  })
})
