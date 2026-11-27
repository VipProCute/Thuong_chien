import { loadContent } from '@tc/content'
import { ContentSchema } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { runMatch } from '../../../test-harness/src/match.ts'
import { marketModels } from '../../src/market/index.ts'
import { lcg, reorderInput, scenario, shelf } from './fixtures.ts'

const legacyMarkups: Record<string, number> = { C01: 1500, C07: 900, C06: 1500, C16: 1800 }

for (const modelId of ['logit-v1', 'logit-v2']) describe(`${modelId} content market parameters`, () => {
  const model = marketModels[modelId]

  it('ERROR content-default-hashes seed=1 week=12: explicit legacy markups and equal betas preserve every stateHash', () => {
    const content = loadContent('an-phu-m1')
    const baseline = runMatch({ seed: 1, weeks: 12, content, model: modelId })
    const markupContent = structuredClone(content)
    for (const row of markupContent.market!.categories) row.outletMarkupBps = legacyMarkups[row.categoryId]
    const betaContent = structuredClone(content)
    for (const cohort of betaContent.cohorts) {
      cohort.priceSensitivityByCategoryBps = Object.fromEntries(content.categories.map(category =>
        [category.id, cohort.priceSensitivityByCategoryBps?.[category.id] ?? cohort.priceSensitivityBps]))
    }
    for (const candidate of [markupContent, betaContent]) {
      const result = runMatch({ seed: 1, weeks: 12, content: candidate, model: modelId })
      expect(result.stateHashes).toEqual(baseline.stateHashes)
      expect(result.states).toEqual(baseline.states)
    }
  })

  it.each(['C01', 'C07', 'C06', 'C16', 'C99'])('ERROR markup-fallback-%s seed=1 week=1: a missing row or field retains the legacy price', categoryId => {
    const content = scenario(100, categoryId)
    const run = () => model.outletReorderDay(reorderInput({ content }))
    const baseline = run()
    content.market = { categories: [{ categoryId, noBuyWeightBps: 0, supplierBetaBps: 10_000 }], localSupply: [] }
    expect(run()).toEqual(baseline)
    content.market.categories[0].outletMarkupBps = legacyMarkups[categoryId] ?? 1500
    expect(run()).toEqual(baseline)
  })

  it('ERROR yogurt-markup seed=1 week=1: a higher markup raises the rounded shelf price', () => {
    const content = scenario(100, 'C06')
    content.skus[0].id = 'yogurt'
    const input = reorderInput({ content, recentSales: [], offers: [{ companyId: 'company_a', outletId: 'gt_factory_01', skuId: 'yogurt', wholesalePriceVnd: 10_037 }] })
    expect(model.outletReorderDay(input)[0].shelfPriceVnd).toBe(11_500)
    content.market = { categories: [{ categoryId: 'C06', noBuyWeightBps: 0, supplierBetaBps: 10_000, outletMarkupBps: 2500 }], localSupply: [] }
    expect(model.outletReorderDay({ ...input, rng: lcg(1) })[0].shelfPriceVnd).toBe(12_500)
  })

  it.each([[0, 10_037, 10_000], [2500, 1000, 1300], [10_000, 10_037, 20_100]])(
    'ERROR markup-rounding-%i seed=1 week=1: wholesale %i rounds to %i', (outletMarkupBps, wholesalePriceVnd, expected) => {
      const input = reorderInput()
      input.content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 0, supplierBetaBps: 10_000, outletMarkupBps }], localSupply: [] }
      input.offers[0].wholesalePriceVnd = wholesalePriceVnd
      expect(model.outletReorderDay(input)[0].shelfPriceVnd).toBe(expected)
    },
  )

  it('ERROR markup-overflow seed=1 week=1: rejects unsafe shelf prices with a content markup', () => {
    const input = reorderInput({ recentSales: [] })
    input.content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 0, supplierBetaBps: 10_000, outletMarkupBps: 10_000 }], localSupply: [] }
    input.content.outlets[0].creditLimitVnd = Number.MAX_SAFE_INTEGER
    input.offers[0].wholesalePriceVnd = Number.MAX_SAFE_INTEGER
    expect(() => model.outletReorderDay(input)).toThrow()
  })

  it('ERROR category-beta-split seed=1 week=1: a lower override changes only that category sales split', () => {
    const content = scenario(1000, 'C06')
    content.categories.push({ ...content.categories[0], id: 'C07' })
    content.skus.push({ ...content.skus[0], id: 'control_sku', categoryId: 'C07' })
    content.cohorts[0].priceSensitivityBps = 100_000
    content.cohorts[0].weeklyDemandUnits.C07 = 7000
    content.cohorts[0].weeklyEnvelopeVnd.C07 = 1_000_000_000
    content.market = { categories: content.categories.map(category => ({ categoryId: category.id, noBuyWeightBps: 2500, supplierBetaBps: 10_000 })), localSupply: [] }
    const shelves = content.skus.flatMap(sku => [
      shelf({ skuId: sku.id, qty: 10_000, shelfPriceVnd: 12_000 }),
      shelf({ skuId: sku.id, supplierCompanyId: 'company_b', qty: 10_000, shelfPriceVnd: 14_400 }),
    ])
    const run = () => model.sellOutDay({ day: 1, content: ContentSchema.parse(content), shelves, carry: {}, rng: lcg(1) })
    const baseline = run()
    content.cohorts[0].priceSensitivityByCategoryBps = { C06: 20_000 }
    const changed = run()
    const sales = (result: typeof baseline, skuId: string) => result.sales.filter(row => row.skuId === skuId)
    expect(sales(changed, 'control_sku')).toEqual(sales(baseline, 'control_sku'))
    expect(sales(changed, 'control_sku')).toHaveLength(2)
    expect(sales(changed, 'noodle_cup')).not.toEqual(sales(baseline, 'noodle_cup'))
    expect(sales(changed, 'noodle_cup').find(row => row.supplierCompanyId === 'company_b')!.qty)
      .toBeGreaterThan(sales(baseline, 'noodle_cup').find(row => row.supplierCompanyId === 'company_b')!.qty)
    expect(changed.unmet).toEqual([])
    expect(baseline.unmet).toEqual([])
  })
})
