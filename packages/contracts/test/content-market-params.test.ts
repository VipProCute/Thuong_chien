import { describe, expect, it } from 'vitest'
import { ContentSchema, fixtureContentMini } from '../src/index.ts'

describe('F11 optional use-group demand and SKU economics', () => {
  it('ERROR F11 demand: accepts complete cohort-total milli-unit demand without adding legacy defaults', () => {
    const content = structuredClone(fixtureContentMini)
    content.cohorts[0].weeklyDemandByGroupMilliUnits = { C07: 7_425_000 }
    content.skus[0].outletMarkupBps = 2500
    content.skus[0].priceSensitivityBps = 80_000
    expect(ContentSchema.parse(content)).toEqual(content)
    expect(ContentSchema.parse(fixtureContentMini)).toEqual(fixtureContentMini)
  })

  it.each<Record<string, number>>([{}, { unknown: 1000 }, { C07: -1 }, { C07: 0.5 }, { C07: Number.MAX_SAFE_INTEGER + 1 }])(
    'ERROR F11 demand: rejects invalid group totals %j', weeklyDemandByGroupMilliUnits => {
      const content = structuredClone(fixtureContentMini)
      content.cohorts[0].weeklyDemandByGroupMilliUnits = weeklyDemandByGroupMilliUnits
      expect(ContentSchema.safeParse(content).success).toBe(false)
    })

  it('ERROR F11 demand: rejects an ambiguous use group shared across categories', () => {
    const content = structuredClone(fixtureContentMini)
    content.skus[0].choice = { comparisonGroupId: 'C07', brandId: 'brand', mixWeight: 1, qualityBps: 0 }
    content.categories.push({ ...content.categories[0], id: 'C01' })
    content.skus.push({ ...content.skus[0], id: 'other', categoryId: 'C01' })
    for (const cohort of content.cohorts) {
      cohort.weeklyDemandUnits.C01 = 1
      cohort.weeklyEnvelopeVnd.C01 = 1
      cohort.weeklyDemandByGroupMilliUnits = { C07: 1000 }
    }
    expect(ContentSchema.safeParse(content).success).toBe(false)
  })

  it.each([-1, 10001, 0.5, null, '2500', Infinity])('ERROR F11 SKU markup: rejects %s', outletMarkupBps => {
    const skus = fixtureContentMini.skus.map(sku => ({ ...sku, outletMarkupBps }))
    expect(ContentSchema.safeParse({ ...fixtureContentMini, skus }).success).toBe(false)
  })

  it.each([0, -1, 200001, 0.5, null, '80000', Infinity])('ERROR F11 SKU beta: rejects %s', priceSensitivityBps => {
    const skus = fixtureContentMini.skus.map(sku => ({ ...sku, priceSensitivityBps }))
    expect(ContentSchema.safeParse({ ...fixtureContentMini, skus }).success).toBe(false)
  })
})

describe('0.5.0 content market parameters', () => {
  it('ERROR optional-markup-beta: legacy content parses without adding fields', () => {
    expect(ContentSchema.parse(fixtureContentMini)).toEqual(fixtureContentMini)
  })

  it.each([0, 2500, 10_000])('ERROR outlet-markup: accepts %i bps', outletMarkupBps => {
    const content = structuredClone(fixtureContentMini)
    content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 2500, supplierBetaBps: 10_000, outletMarkupBps }], localSupply: [] }
    expect(ContentSchema.parse(content)).toEqual(content)
  })

  it.each([-1, 10_001, 1.5, null, '2500', NaN, Infinity])('ERROR outlet-markup: rejects %s bps', outletMarkupBps => {
    const market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 2500, supplierBetaBps: 10_000, outletMarkupBps }] }
    expect(ContentSchema.safeParse({ ...fixtureContentMini, market }).success).toBe(false)
  })

  it.each<Record<string, number>>([{}, { C07: 1 }, { C07: 80_000 }, { C07: 200_000 }])('ERROR category-beta: accepts %j', priceSensitivityByCategoryBps => {
    const content = structuredClone(fixtureContentMini)
    content.cohorts[0].priceSensitivityByCategoryBps = priceSensitivityByCategoryBps
    expect(ContentSchema.parse(content)).toEqual(content)
  })

  it('ERROR category-beta: rejects unknown category keys in the content refinement', () => {
    const content = structuredClone(fixtureContentMini)
    content.cohorts[0].priceSensitivityByCategoryBps = { C07: 80_000, C99: 80_000 }
    const parsed = ContentSchema.safeParse(content)
    expect(parsed.success).toBe(false)
    if (!parsed.success) expect(parsed.error.issues).toContainEqual(expect.objectContaining({ message: 'Unknown cohort price sensitivity category' }))
  })

  it.each([0, -1, 200_001, 1.5, null, '80000', NaN, Infinity])('ERROR category-beta: rejects %s bps', beta => {
    const cohorts = fixtureContentMini.cohorts.map(cohort => ({ ...cohort, priceSensitivityByCategoryBps: { C07: beta } }))
    expect(ContentSchema.safeParse({ ...fixtureContentMini, cohorts }).success).toBe(false)
  })

  it('ERROR category-beta: leaves the cohort default sensitivity maximum unchanged', () => {
    const content = structuredClone(fixtureContentMini)
    content.cohorts[0].priceSensitivityByCategoryBps = { C07: 200_000 }
    content.cohorts[0].priceSensitivityBps = 100_001
    expect(ContentSchema.safeParse(content).success).toBe(false)
  })
})
