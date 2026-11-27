import { describe, expect, it } from 'vitest'
import { ContentSchema, fixtureContentMini } from '../src/index.ts'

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
