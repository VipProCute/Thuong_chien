import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ContentSchema, type Content, type MarketMemory } from '@tc/contracts'
import { runMatch } from '@tc/test-harness'
import { anPhuBeta as beta, betaToMeasure, contentVersions, loadContent, publicContent } from '../src/index.ts'
import { choiceNeeds } from '../../sim-core/src/market/models/choice.ts'
import { logitV3 } from '../../sim-core/src/market/models/logit-v3.ts'
import { createRng } from '../../sim-core/src/rng/index.ts'

const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8').split('## Beta: T253')[1]!
const regionOf = new Map(beta.clusters.map(cluster => [cluster.id, cluster.regionId]))

function weeklyGroupSales(cohort: Content['cohorts'][number], categoryIds: string[], weeks = 1) {
  const before = JSON.stringify(beta)
  const groups = [...new Set(beta.skus.filter(sku => categoryIds.includes(sku.categoryId)).map(sku => sku.choice!.comparisonGroupId))]
  // One-unit/one-VND packs isolate demand conservation from pack rounding, price utility and affordability.
  const content: Content = {
    ...beta,
    cohorts: [{ ...cohort,
      weeklyDemandByGroupMilliUnits: Object.fromEntries(Object.entries(cohort.weeklyDemandByGroupMilliUnits!).map(([group, units]) => [group, groups.includes(group) ? units : 0])),
      weeklyEnvelopeVnd: Object.fromEntries(beta.categories.map(category => [category.id, 1_000_000_000])),
      weeklyWalletVnd: beta.categories.length * 1_000_000_000,
    }],
    skus: beta.skus.map(sku => categoryIds.includes(sku.categoryId) ? { ...sku, shelfPriceVnd: 1, wholesalePriceVnd: 1, pack: { ...sku.pack, standardUnits: 1 } } : sku),
    market: { ...beta.market!, categories: beta.market!.categories.map(row => ({ ...row, noBuyWeightBps: 0 })) },
  }
  const outlet = beta.outlets.find(row => row.clusterId === cohort.clusterId)!
  const shelves = content.skus.filter(sku => categoryIds.includes(sku.categoryId)).map(sku => ({
    outletId: outlet.id, skuId: sku.id, supplierCompanyId: 'company_test', qty: 1_000_000_000, shelfPriceVnd: 1,
  }))
  let carry: Record<string, number> = {}, memory: MarketMemory | undefined
  const scheduled = Object.fromEntries(groups.map(group => [group, 0]))
  const sold = { ...scheduled }
  for (let day = 1; day <= weeks * 7; day++) {
    const input = { day, content, carry, memory, shelves, rng: createRng(1), priceMath: 'integer' as const }
    for (const need of choiceNeeds(input).needs) {
      if (groups.includes(need.comparisonGroupId!)) scheduled[need.comparisonGroupId!]! += need.units
    }
    const result = logitV3.sellOutDay(input)
    for (const sale of result.sales) sold[content.skus.find(sku => sku.id === sale.skuId)!.choice!.comparisonGroupId]! += sale.qty
    carry = result.carry
    memory = result.memory
  }
  expect(sold, `ERROR F11 group sales ${cohort.id} seed=1 week=${weeks}`).toEqual(scheduled)
  expect(JSON.stringify(beta), `ERROR F11 mutated content seed=1 week=${weeks}`).toBe(before)
  return sold
}

describe('an-phu-beta content', () => {
  it('is one valid content with the full Beta shape and is registered next to M1', () => {
    expect(ContentSchema.safeParse(beta).success).toBe(true)
    expect([beta.regions.length, beta.categories.length, beta.skus.length, beta.suppliers.length, beta.cohorts.length]).toEqual([5, 20, 60, 60, 14])
    expect(beta.regions.every(region => region.open)).toBe(true)
    expect(contentVersions).toEqual(['an-phu-m1', 'an-phu-beta'])
    expect(loadContent('an-phu-beta')).toBe(beta)
    for (const section of ['tech', 'channels', 'risk', 'sector', 'research', 'finance', 'onlineReach', 'scoringTargets'] as const) {
      expect(beta[section], `ERROR T253 missing ${section}`).toBeDefined()
    }
    expect(beta.sector!.profiles.map(profile => profile.categoryId)).toEqual(beta.categories.map(category => category.id))
  })

  it('gives every cohort a full 20-industry budget, demand and wallet, and every SKU a use group', () => {
    for (const cohort of beta.cohorts) {
      expect(Object.keys(cohort.weeklyEnvelopeVnd), `ERROR T253 ${cohort.id}`).toHaveLength(20)
      expect(Object.values(cohort.weeklyDemandUnits).every(units => units > 0), `ERROR T253 demand ${cohort.id}`).toBe(true)
      const groups = [...new Set(beta.skus.map(sku => sku.choice!.comparisonGroupId))].sort()
      expect(Object.keys(cohort.weeklyDemandByGroupMilliUnits!).sort(), `ERROR F11 complete groups ${cohort.id}`).toEqual(groups)
      expect(Object.values(cohort.weeklyDemandByGroupMilliUnits!).every(units => Number.isSafeInteger(units) && units >= 0), `ERROR F11 milli-units ${cohort.id}`).toBe(true)
      expect(cohort.weeklyWalletVnd).toBe(Object.values(cohort.weeklyEnvelopeVnd).reduce((a, b) => a + b, 0))
    }
    expect(beta.skus.every(sku => sku.choice), 'ERROR T253 choice').toBe(true)
    // Documented V02 residential examples: C16 67000, C19 weighted by eligible share, C07 shift uplift.
    const res = beta.cohorts.find(cohort => cohort.id === 'cohort_res_market')!
    const gate = beta.cohorts.find(cohort => cohort.id === 'cohort_ind_gate')!
    expect(res.weeklyEnvelopeVnd.C16).toBe(67_000)
    expect(res.weeklyEnvelopeVnd.C19).toBe(24_000)
    expect([gate.weeklyDemandUnits.C07, res.weeklyDemandUnits.C07, gate.weeklyDemandUnits.C01]).toEqual([6, 4, 8])
  })

  it('makes every industry reachable and locks it where outlets lack the storage', () => {
    const reachable = (categoryId: string) => {
      const storage = beta.categories.find(category => category.id === categoryId)!.storage
      return [...new Set(beta.outlets.filter(outlet => (outlet.storageCapabilities ?? { [outlet.storage]: true })[storage])
        .map(outlet => regionOf.get(outlet.clusterId)))].sort()
    }
    for (const category of beta.categories) expect(reachable(category.id).length, `ERROR T253 unreachable ${category.id}`).toBeGreaterThan(0)
    expect(reachable('C07')).toHaveLength(5)
    expect(reachable('C06')).toEqual(['central_market', 'industrial', 'new_urban', 'residential'])
    expect(reachable('C14')).toEqual(['central_market', 'new_urban', 'residential'])
  })

  it('covers the year with the Tet, heat and pay-cycle calendar and keeps events inside known scopes', () => {
    const weeks = (from: number, to: number): number[] => from <= to ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : [...weeks(from, 52), ...weeks(1, to)]
    const covered = new Set(beta.seasons!.flatMap(season => weeks(season.fromWeek, season.toWeek)))
    expect([...covered].sort((a, b) => a - b)).toContain(52)
    for (const week of [1, 3, 4, 6, 14, 30, 47, 52]) expect(covered.has(week), `ERROR T253 week ${week}`).toBe(true)
    expect(beta.seasons!.filter(season => season.scope.categoryIds?.includes('C16')).length).toBeGreaterThanOrEqual(2)
    expect(beta.events!.length).toBe(9)
    expect(beta.market!.categories).toHaveLength(20)
    expect(beta.market!.categories.every(row => row.substitution && row.noBuyWeightBps > 0)).toBe(true)
    expect(new Set(beta.market!.localSupply.map(row => row.clusterId)).size).toBe(beta.clusters.length)
  })

  it('ERROR F11 #7: normalizes all opening assets to one derived target within a bounded whole-pack remainder', () => {
    // C01 is the least costly half-warehouse basket; its exact frequency weights are 9:3:1.
    const target = Number(6000n * (9n * 2688n + 3n * 5376n + 14784n) / (9n + 3n * 2n + 4n))
    expect(target).toBe(17_401_263)
    expect(beta.startingCashVnd).toBe(500_000_000)
    const values: number[] = []
    const bounds: number[] = []
    for (const category of beta.categories) {
      const lots = beta.startingInventory.filter(lot => lot.skuId.startsWith(`${category.id}-`))
      const capacity = lots.reduce((sum, lot) => sum + lot.qty * beta.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits, 0)
      const value = lots.reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd, 0)
      const bound = lots.reduce((sum, lot) => sum + lot.unitCostVnd, 0)
      expect(lots, `ERROR F11 lots ${category.id}`).toHaveLength(3)
      expect(capacity, `ERROR F11 capacity ${category.id}`).toBeLessThanOrEqual(beta.startingWarehouseCapacityUnits / 2)
      expect(value, `ERROR F11 assets ${category.id}`).toBeLessThanOrEqual(target)
      expect(target - value, `ERROR F11 pack remainder ${category.id}`).toBeLessThan(bound)
      for (const lot of lots) {
        expect(Number.isSafeInteger(lot.qty) && lot.qty > 0, `ERROR F11 whole packs ${lot.skuId}`).toBe(true)
        expect(lot.unitCostVnd, `ERROR F11 opening cost ${lot.skuId}`).toBe(Math.min(...beta.suppliers.flatMap(supplier => supplier.offers.filter(offer => offer.skuId === lot.skuId).map(offer => offer.unitCostVnd))))
        expect(lot.expiryDay, `ERROR F11 opening expiry ${lot.skuId}`).toBe(beta.skus.find(sku => sku.id === lot.skuId)!.expiryDays)
      }
      values.push(value)
      bounds.push(bound)
    }
    expect(Math.max(...values) - Math.min(...values), 'ERROR F11 cross-category asset spread').toBeLessThan(Math.max(...bounds))
    expect(beta.startingInventory.filter(lot => lot.skuId.startsWith('C01-')).map(lot => lot.qty)).toEqual([2842, 947, 315])
  })

  it('ERROR T262a: recomputes C10 opening packs at the new economy costs without increasing opening assets', () => {
    const lots = beta.startingInventory.filter(lot => lot.skuId.startsWith('C10-'))
    expect(lots, 'ERROR T262a derived opening lots').toEqual([
      { skuId: 'C10-01', qty: 178, unitCostVnd: 18_048, expiryDay: 365 },
      { skuId: 'C10-02', qty: 178, unitCostVnd: 45_120, expiryDay: 365 },
      { skuId: 'C10-03', qty: 71, unitCostVnd: 85_728, expiryDay: 365 },
    ])
    expect(lots.reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd, 0), 'ERROR T262a opening value').toBe(17_330_592)
    const shown = publicContent(beta)
    for (const profile of ['economy', 'balanced', 'fast']) {
      const id = `sup_C10_${profile}`
      expect(shown.suppliers.find(supplier => supplier.id === id), `ERROR T262a public costs ${profile}`)
        .toEqual(beta.suppliers.find(supplier => supplier.id === id))
    }
  })

  it('ERROR F11 #6 seed=1 week=1: preserves residential C20 demand as 1.5/36/10 in every actual use group', () => {
    for (const cohort of beta.cohorts.filter(row => row.regionId === 'residential')) {
      const expected = { toilet_paper: 1.5, facial_tissue: 36, kitchen_paper: 10 }
      for (const [group, units] of Object.entries(expected)) {
        expect(cohort.weeklyDemandByGroupMilliUnits![group], `ERROR F11 C20 ${cohort.id}/${group} seed=1 week=1`)
          .toBe(units * cohort.count * 1000)
      }
      expect(weeklyGroupSales(cohort, ['C20'])).toEqual(Object.fromEntries(Object.entries(expected).map(([group, units]) => [group, units * cohort.count])))
    }
  })

  it('ERROR F11 #8 seed=1 week=2: aggregates industrial C14 0.7425 and C07 6.4 before rounding and carries fractions', () => {
    const frozen = (0.3 * 5 + 0.2 * 4 + 0.2 * 5) * 0.25 * 0.9
    expect(frozen * 10_000).toBeCloseTo(7425)
    const expected = { dumplings: 0.3375, spring_rolls: 0.18, fish_balls: 0.225, instant_meal: 6.4 }
    for (const cohort of beta.cohorts.filter(row => row.regionId === 'industrial')) {
      for (const [group, units] of Object.entries(expected)) {
        expect(cohort.weeklyDemandByGroupMilliUnits![group], `ERROR F11 industrial ${cohort.id}/${group} seed=1 week=2`)
          .toBe(Math.round(units * cohort.count * 1000))
      }
      const frozenMilli = ['dumplings', 'spring_rolls', 'fish_balls'].reduce((sum, group) => sum + cohort.weeklyDemandByGroupMilliUnits![group]!, 0)
      expect(frozenMilli / cohort.count / 1000).toBeCloseTo(0.7425)
      expect(cohort.weeklyDemandByGroupMilliUnits!.instant_meal! / cohort.count / 1000).toBe(6.4)
      expect(weeklyGroupSales(cohort, ['C14', 'C07'], 2))
        .toEqual(Object.fromEntries(Object.entries(expected).map(([group]) => [group, Math.floor(cohort.weeklyDemandByGroupMilliUnits![group]! * 2 / 1000)])))
    }
  })

  it('ERROR F11 #10 seed=1 week=1: stores gift economics and uses its markup in v3 orders without changing everyday fallbacks', () => {
    const gift = beta.skus.find(sku => sku.id === 'C12-03')!
    const category = beta.market!.categories.find(row => row.categoryId === 'C12')!
    const markup = gift.outletMarkupBps ?? category.outletMarkupBps!
    expect(gift.outletMarkupBps).toBe(2500)
    expect(gift.priceSensitivityBps).toBe(80_000)
    expect(Math.floor(gift.wholesalePriceVnd * (10_000 + markup) / 10_000)).toBe(280_000)
    expect(gift.shelfPriceVnd).toBe(280_000)
    expect(category.outletMarkupBps).toBe(2000)
    const outlet = beta.outlets.find(row => regionOf.get(row.clusterId) === 'residential')!
    const orders = logitV3.outletReorderDay({
      day: 1, content: beta, shelves: [], recentSales: [], openOrders: [], rng: createRng(1), priceMath: 'integer',
      offers: beta.skus.filter(sku => sku.categoryId === 'C12').map(sku => ({
        companyId: 'company_test', outletId: outlet.id, skuId: sku.id, wholesalePriceVnd: sku.wholesalePriceVnd,
      })),
    })
    expect(orders.map(order => [order.skuId, order.shelfPriceVnd])).toEqual([['C12-01', 18_000], ['C12-02', 24_000], ['C12-03', 280_000]])
    for (const cohort of beta.cohorts) {
      expect(gift.priceSensitivityBps ?? cohort.priceSensitivityByCategoryBps!.C12).toBe(80_000)
      for (const id of ['C12-01', 'C12-02']) {
        const everyday = beta.skus.find(sku => sku.id === id)!
        expect(everyday.outletMarkupBps ?? category.outletMarkupBps).toBe(2000)
        expect(everyday.priceSensitivityBps ?? cohort.priceSensitivityByCategoryBps!.C12).toBe(100_000)
      }
    }
  })

  it('ERROR F11 #11: records the allowed seasonal limitation at calendar weeks 3/4 and 46/47 without blocking Beta', () => {
    for (const [week, everydayTea, giftTea, everydaySnack, giftSnack] of [
      [3, 11000, 13000, 11500, 15000], [4, 9000, 7000, 8500, 5000],
      [46, 10000, 10000, 10000, 10000], [47, 11000, 13000, 11500, 15000],
    ]) {
      const demand = (categoryId: string) => beta.seasons!.filter(season => season.scope.categoryIds?.includes(categoryId)
        && (season.fromWeek <= season.toWeek ? week! >= season.fromWeek && week! <= season.toWeek : week! >= season.fromWeek || week! <= season.toWeek))
        .flatMap(season => season.effects).filter(effect => effect.target === 'demand').reduce((bps, effect) => bps * effect.bps / 10000, 10000)
      expect(demand('C04'), `ERROR F11 neutral diagnostic tea week=${week}`).toBe(10000)
      expect(demand('C12'), `ERROR F11 diagnostic snack week=${week}`).toBe(everydaySnack)
      if (week !== 46) {
        expect(demand('C04')).not.toBe(everydayTea)
        expect(demand('C04')).not.toBe(giftTea)
        expect(demand('C12')).not.toBe(giftSnack)
      }
      expect(rationale).toContain('useGroupSeasonCalendarIntegration')
    }
  })

  it('hides cohorts, market, events, event rules and online reach from the public projection', () => {
    const shown = publicContent(beta)
    for (const key of ['cohorts', 'market', 'events', 'eventRules', 'onlineReach']) expect(shown, `ERROR T253 leak ${key}`).not.toHaveProperty(key)
    expect(Object.keys(shown)).toEqual(expect.arrayContaining(['regions', 'skus', 'seasons', 'tech', 'channels', 'risk', 'sector']))
    const text = JSON.stringify(shown)
    expect(text).not.toContain('weeklyDemandUnits')
    expect(text).not.toContain('noBuyWeightBps')
  })

  it('documents every remaining to-measure input in the rationale', () => {
    expect(Object.values(betaToMeasure).every(value => value === 'to measure')).toBe(true)
    for (const key of Object.keys(betaToMeasure)) expect(rationale, `ERROR T253 undocumented ${key}`).toContain(key)
  })

  it('runs a match on the Beta content without throwing', () => {
    const result = runMatch({ seed: 1, weeks: 2, content: beta })
    expect(result.reports).toHaveLength(2)
  }, 60_000)
})
