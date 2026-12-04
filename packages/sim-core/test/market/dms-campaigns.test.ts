import { ContentSchema, type Content, type Rng } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { applyCampaignDemand } from '../../src/market/campaigns.ts'
import { marketModels } from '../../src/market/models/index.ts'
import { choiceNeeds, chooseDay } from '../../src/market/models/choice.ts'
import { sellOutDay } from '../../src/market/sellOut.ts'
import type { SellOutInput } from '../../src/market/types.ts'
import { lcg, scenario, shelf } from './fixtures.ts'

const modelIds = ['logit-v1', 'logit-v2', 'logit-v3']
const total = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)
const key = 'factory_households:C07'
const campaign = (overrides: Partial<NonNullable<SellOutInput['campaigns']>[number]> = {}) => ({
  companyId: 'company_a', regionId: 'industrial', skuId: 'noodle_cup', segment: null, dailyProspects: 2, ...overrides,
})
function content(dailyPacks = 10): Content {
  const value = scenario(dailyPacks)
  value.regions[0].households = 10
  value.cohorts[0].count = 10
  value.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 0, supplierBetaBps: 10_000 }], localSupply: [],
    dms: { maxCampaignDemandLiftBps: 5000, outletSegments: [], cohortSegments: [{ cohortId: value.cohorts[0].id, segment: 'BUDGET' }] } }
  return ContentSchema.parse(value)
}
function input(overrides: Partial<SellOutInput> = {}): SellOutInput {
  return { day: 1, content: content(), shelves: [shelf({ qty: 10_000 })], carry: {}, rng: lcg(1),
    priceMath: 'integer', campaigns: [campaign()], ...overrides }
}
function trackedRng() {
  const rng = lcg(1), draws: number[] = []
  const nextU32 = () => { const value = rng.nextU32(); draws.push(value); return value }
  return { draws, rng: { nextU32, nextInt: max => nextU32() % max } satisfies Rng }
}

it('ERROR campaign-stacking seed=1 week=1: all companies and SKUs share one cohort/category cap', () => {
  const value = content()
  value.skus.push({ ...value.skus[0], id: 'other_sku' })
  const result = applyCampaignDemand(input({ content: value,
    shelves: [shelf(), shelf({ supplierCompanyId: 'company_b', skuId: 'other_sku' })],
    campaigns: [campaign(), campaign(), campaign({ companyId: 'company_b', skuId: 'other_sku', dailyProspects: 10 })] }))
  expect(result.modifiers?.get(key)).toEqual({ demandBps: 15_000, budgetBps: 10_000, sensitivityBps: 10_000 })
})

it('ERROR campaign-existing-modifiers seed=1 week=1: multiply the existing demand once and preserve other fields', () => {
  const original = input({ modifiers: new Map([[key, { demandBps: 12_345, budgetBps: 321, sensitivityBps: 23_456 }]]) })
  const result = applyCampaignDemand(original)
  expect(result.modifiers?.get(key)).toEqual({ demandBps: 14_814, budgetBps: 321, sensitivityBps: 23_456 })
  expect(original.modifiers?.get(key)?.demandBps).toBe(12_345)
  const zero = applyCampaignDemand(input({ modifiers: new Map([[key, { demandBps: 0, budgetBps: 123, sensitivityBps: 456 }]]) }))
  expect(zero.modifiers?.get(key)).toEqual({ demandBps: 0, budgetBps: 123, sensitivityBps: 456 })
})

it('ERROR campaign-audience-distribution seed=1 week=1: region prospects are distributed over households, not copied per cohort/outlet', () => {
  const value = content()
  value.clusters.push({ ...value.clusters[0], id: 'second_cluster' })
  value.outlets[1].clusterId = 'second_cluster'
  value.cohorts.push({ ...structuredClone(value.cohorts[0]), id: 'second_cohort', clusterId: 'second_cluster', count: 30 })
  value.regions[0].households = 40
  const original = input({ content: ContentSchema.parse(value), campaigns: [campaign({ dailyProspects: 8 })],
    shelves: [shelf(), shelf({ outletId: value.outlets[1].id })] })
  const result = applyCampaignDemand(original)
  expect([...result.modifiers!.values()].map(row => row.demandBps)).toEqual([12_000, 12_000])
  const duplicated = applyCampaignDemand({ ...original, shelves: [...original.shelves, shelf(), shelf({ outletId: value.outlets[2].id })] })
  expect(duplicated.modifiers).toEqual(result.modifiers)
  for (const modelId of modelIds) expect(total(marketModels[modelId].sellOutDay({ ...original, rng: lcg(1) }).sales)).toBe(480)
})

it('ERROR campaign-scope seed=1 week=1: only the signed segment, region and campaign SKU category receive awareness', () => {
  const value = content()
  value.cohorts.push({ ...structuredClone(value.cohorts[0]), id: 'premium', count: 30 },
    { ...structuredClone(value.cohorts[0]), id: 'unmapped', count: 20 })
  value.regions[0].households = 60
  value.regions.push({ ...value.regions[0], id: 'remote', households: 40, outletCount: 1 })
  value.startingOutletCount = 1
  value.clusters.push({ ...value.clusters[0], id: 'remote_cluster', regionId: 'remote' })
  value.outlets.push({ ...value.outlets[0], id: 'remote_outlet', clusterId: 'remote_cluster' })
  value.cohorts.push({ ...structuredClone(value.cohorts[0]), id: 'remote_cohort', count: 40, regionId: 'remote', clusterId: 'remote_cluster' })
  value.market!.dms!.cohortSegments.push({ cohortId: 'premium', segment: 'PREMIUM' }, { cohortId: 'remote_cohort', segment: 'BUDGET' })
  const original = input({ content: ContentSchema.parse(value), campaigns: [campaign({ segment: 'BUDGET' })],
    shelves: [shelf(), shelf({ outletId: 'remote_outlet' })] })
  expect([...applyCampaignDemand(original).modifiers!.keys()]).toEqual([key])
  expect(applyCampaignDemand(original).modifiers!.get(key)!.demandBps).toBe(12_000)
  const all = applyCampaignDemand({ ...original, campaigns: [campaign({ dailyProspects: 12 })] })
  expect([...all.modifiers!.keys()]).toEqual([key, 'premium:C07', 'unmapped:C07'])
  expect([...all.modifiers!.values()].every(row => row.demandBps === 12_000)).toBe(true)
  const empty = { ...original, campaigns: [campaign({ segment: 'BALANCED' })] }
  expect(applyCampaignDemand(empty)).toBe(empty)
})

it('ERROR campaign-real-stock seed=1 week=1: eligibility requires positive owner/SKU stock in the cohort cluster', () => {
  const value = content()
  value.skus.push({ ...value.skus[0], id: 'other_sku' })
  value.clusters.push({ ...value.clusters[0], id: 'unreachable' })
  value.outlets[1].clusterId = 'unreachable'
  for (const shelves of [[], [shelf({ qty: 0 })], [shelf({ supplierCompanyId: 'company_b' })],
    [shelf({ skuId: 'other_sku' })], [shelf({ outletId: value.outlets[1].id })]]) {
    const original = input({ content: value, shelves })
    expect(applyCampaignDemand(original)).toBe(original)
  }
  const original = input({ content: value, shelves: [], online: {
    offers: [{ companyId: 'company_a', kind: 'D2C', skuId: 'noodle_cup', qty: 1000, priceVnd: 12_000 }], admit: () => true,
  } })
  expect(applyCampaignDemand(original)).toBe(original)
})

it('ERROR campaign-eligible-denominator seed=1 week=1: inaccessible households do not dilute the regional audience', () => {
  const value = content()
  value.clusters.push({ ...value.clusters[0], id: 'unreachable' })
  value.cohorts.push({ ...structuredClone(value.cohorts[0]), id: 'inaccessible', count: 90, clusterId: 'unreachable' })
  value.regions[0].households = 100
  const result = applyCampaignDemand(input({ content: ContentSchema.parse(value) }))
  expect([...result.modifiers!.keys()]).toEqual([key])
  expect(result.modifiers!.get(key)!.demandBps).toBe(12_000)
})

it('ERROR campaign-safe-arithmetic seed=1 week=1: exact prospects saturate before overflow; unsafe inputs and results reject', () => {
  const huge = applyCampaignDemand(input({ campaigns: [campaign({ dailyProspects: Number.MAX_SAFE_INTEGER })] }))
  expect(huge.modifiers!.get(key)!.demandBps).toBe(15_000)
  expect(() => applyCampaignDemand(input({ modifiers: new Map([[key, {
    demandBps: Number.MAX_SAFE_INTEGER, budgetBps: 10_000, sensitivityBps: 10_000,
  }]]) }))).toThrow()
  const value = content()
  value.cohorts[0].count = Number.MAX_SAFE_INTEGER
  value.cohorts.push({ ...value.cohorts[0], id: 'overflow' })
  expect(() => applyCampaignDemand(input({ content: value }))).toThrow()
  for (const cap of [0, -1, 0.5, 10_001, Number.MAX_SAFE_INTEGER + 1]) {
    const value = content()
    value.market!.dms!.maxCampaignDemandLiftBps = cap
    expect(() => applyCampaignDemand(input({ content: value }))).toThrow()
  }
})

it('ERROR campaign-floor seed=1 week=1: fractional basis points floor, and sub-basis-point prospects are a no-op', () => {
  const value = content()
  value.cohorts[0].count = 3
  value.regions[0].households = 3
  expect(applyCampaignDemand(input({ content: value, campaigns: [campaign({ dailyProspects: 1 })] })).modifiers!.get(key)!.demandBps).toBe(13_333)
  value.cohorts[0].count = 20_000
  value.regions[0].households = 20_000
  const original = input({ content: value, campaigns: [campaign({ dailyProspects: 1 })] })
  expect(applyCampaignDemand(original)).toBe(original)
  const zero = input({ campaigns: [campaign({ dailyProspects: 0 })] })
  expect(applyCampaignDemand(zero)).toBe(zero)
})

const malformed: unknown[] = [null, {}, [null], [campaign({ dailyProspects: -1 })], [campaign({ dailyProspects: 0.5 })],
  [campaign({ dailyProspects: NaN })], [campaign({ dailyProspects: Infinity })], [campaign({ dailyProspects: Number.MAX_SAFE_INTEGER + 1 })],
  [campaign({ companyId: '' })], [campaign({ companyId: 'invalid:id' })], [campaign({ regionId: 'missing' })],
  [campaign({ skuId: 'missing' })], [{ ...campaign(), segment: 'OTHER' }], [{ ...campaign(), segment: undefined }],
  [{ ...campaign(), dailyProspects: '2' }], [{ ...campaign(), extra: true }]]
it.each(malformed.map((rows, index) => ({ rows, index })))('ERROR campaign-malformed-$index seed=1 week=1: seam rows reject at every built-in entry', ({ rows }) => {
  for (const modelId of modelIds) {
    expect(() => marketModels[modelId].sellOutDay(input({ campaigns: rows as SellOutInput['campaigns'] }))).toThrow()
  }
})

for (const modelId of modelIds) describe(`${modelId} campaign integration`, () => {
  const model = marketModels[modelId]
  it('ERROR campaign-effect seed=1 week=1: real model demand rises once, with shared rival/local capture', () => {
    const original = input({ shelves: [shelf(), shelf({ supplierCompanyId: 'company_b' }), shelf({ supplierCompanyId: 'local' })] })
    const baseline = model.sellOutDay({ ...original, campaigns: undefined, rng: lcg(1) })
    const result = model.sellOutDay(original)
    expect(total(baseline.sales)).toBe(100)
    expect(total(result.sales)).toBe(120)
    expect(result.sales.map(row => row.qty)).toEqual([40, 40, 40])
  })

  it('ERROR campaign-invariants seed=1 week=1: awareness creates no demand from zero, stock, wallet or category spillover', () => {
    expect(total(model.sellOutDay(input({ content: content(0) })).sales)).toBe(0)
    const value = content()
    value.cohorts[0].weeklyEnvelopeVnd.C07 = 0
    expect(total(model.sellOutDay(input({ content: value })).sales)).toBe(0)
    expect(total(model.sellOutDay(input({ shelves: [shelf({ qty: 0 })] })).sales)).toBe(0)
    expect(total(model.sellOutDay(input({ shelves: [shelf({ qty: 1 })] })).sales)).toBe(1)
    value.cohorts[0].weeklyEnvelopeVnd.C07 = 120_000
    expect(total(model.sellOutDay(input({ content: value })).sales)).toBe(100)
    const scoped = content()
    scoped.categories.push({ ...scoped.categories[0], id: 'C99' })
    scoped.skus.push({ ...scoped.skus[0], id: 'control', categoryId: 'C99' })
    scoped.cohorts[0].weeklyDemandUnits.C99 = 70
    scoped.cohorts[0].weeklyEnvelopeVnd.C99 = 1_000_000_000
    const result = model.sellOutDay(input({ content: ContentSchema.parse(scoped), shelves: [shelf(), shelf({ skuId: 'control' })] }))
    expect(result.sales.find(row => row.skuId === 'noodle_cup')!.qty).toBe(120)
    expect(result.sales.find(row => row.skuId === 'control')!.qty).toBe(100)
  })

  it('ERROR campaign-legacy-parity seed=1 week=1: absent config/campaigns preserve results, carry and exact RNG', () => {
    const original = input({ modifiers: new Map([[key, { demandBps: 12_345, budgetBps: 7890, sensitivityBps: 15_000 }]]) })
    const noConfig = structuredClone(original.content)
    delete noConfig.market!.dms
    const run = (content: Content, campaigns: SellOutInput['campaigns']) => {
      const { rng, draws } = trackedRng()
      return { result: model.sellOutDay({ ...original, content, campaigns, rng }), draws, next: rng.nextU32() }
    }
    const baseline = run(noConfig, undefined)
    expect(run(noConfig, [campaign()])).toEqual(baseline)
    expect(run(original.content, undefined)).toEqual(baseline)
    expect(run(original.content, [])).toEqual(baseline)
    const expected = model.sellOutDay({ ...original, campaigns: undefined,
      modifiers: new Map([[key, { demandBps: 14_814, budgetBps: 7890, sensitivityBps: 15_000 }]]), rng: lcg(1) })
    expect(model.sellOutDay({ ...original, rng: lcg(1) })).toEqual(expected)
  })

  it('ERROR campaign-determinism seed=1 week=1: inputs stay immutable and row/shelf order cannot change results or RNG', () => {
    const original = input({ campaigns: [campaign({ dailyProspects: 1 }), campaign({ dailyProspects: 3 })],
      shelves: [shelf(), shelf({ outletId: 'gt_factory_02' })],
      modifiers: new Map([[key, { demandBps: 11_000, budgetBps: 10_000, sensitivityBps: 10_000 }]]) })
    const { rng: _, ...snapshot } = original
    const before = structuredClone(snapshot)
    const run = (reverse = false) => {
      const { rng, draws } = trackedRng()
      return { result: model.sellOutDay({ ...original, rng, campaigns: reverse ? [...original.campaigns!].reverse() : original.campaigns,
        shelves: reverse ? [...original.shelves].reverse() : original.shelves }), draws }
    }
    const result = run()
    expect(run()).toEqual(result)
    expect(run(true)).toEqual(result)
    expect(snapshot).toEqual(before)
  })
})

it('ERROR campaign-legacy-shared-entry seed=1 week=1: direct legacy sellOutDay consumes the same campaign seam', () => {
  expect(total(sellOutDay(input()).sales)).toBe(120)
})

it('ERROR campaign-v3-single-entry seed=1 week=1: pantry and the milli-unit schedule reuse the once-modified input', () => {
  const value = content()
  value.skus[0].choice = { comparisonGroupId: 'meal', brandId: 'brand_a', qualityBps: 0, mixWeight: 1 }
  value.cohorts[0].weeklyDemandByGroupMilliUnits = { meal: 700_000 }
  value.market!.categories[0].pantry = { maxWeeks: 1, capacityUnitsPerHousehold: 1000, weeklyDecayBps: 0 }
  const original = input({ content: ContentSchema.parse(value), endDay: 2, shelves: [shelf({ shelfPriceVnd: 6000 })] })
  expect(choiceNeeds(original).needs[0].units).toBe(100)
  expect(total(chooseDay(original).sales)).toBe(100)
  const result = marketModels['logit-v3'].sellOutDay(original)
  expect(total(result.sales)).toBe(240)
  expect(result.memory!.futureDemandDebits.reduce((sum, row) => sum + row.units, 0)).toBe(120)
  const expected = marketModels['logit-v3'].sellOutDay({ ...original, campaigns: undefined, rng: lcg(1),
    modifiers: new Map([[key, { demandBps: 12_000, budgetBps: 10_000, sensitivityBps: 10_000 }]]) })
  expect(result).toEqual(expected)
})
