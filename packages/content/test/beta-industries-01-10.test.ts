import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CategorySchema, CohortSchema, MarketParamsSchema, SeasonSchema, SkuSchema, SupplierSchema } from '@tc/contracts'
import { betaIndustries01To10 as data } from '../src/beta-industries-01-10.ts'

// V01 physical/reference values, with T262d balanced costs: units, footprint, days, W, S, cost, MOQ, lead.
const expectedGoods: [string, number, number, number, number, number, number, number, number][] = [
  ['C01-01', 1, 1, 365, 4000, 4600, 2800, 50, 2],
  ['C01-02', 3, 2, 365, 8000, 9200, 5600, 30, 2],
  ['C01-03', 6, 4, 365, 22000, 25300, 15400, 20, 3],
  ['C02-01', 25, 1, 180, 8000, 9600, 5800, 50, 3],
  ['C02-02', 16, 1, 180, 8000, 9600, 5800, 50, 3],
  ['C02-03', 9, 1, 180, 5000, 6000, 3625, 50, 3],
  ['C03-01', 1, 1, 365, 2800, 3500, 1400, 100, 3],
  ['C03-02', 20, 2, 180, 60000, 75000, 45000, 10, 3],
  ['C03-03', 1, 1, 180, 8000, 10000, 6000, 40, 3],
  ['C04-01', 50, 1, 365, 32000, 40000, 26400, 20, 3],
  ['C04-02', 25, 1, 365, 30000, 37500, 24750, 20, 3],
  ['C04-03', 100, 4, 365, 120000, 150000, 99000, 5, 3],
  ['C05-01', 9, 1, 180, 5000, 5800, 3500, 50, 3],
  ['C05-02', 50, 2, 180, 26000, 29900, 18200, 20, 3],
  ['C05-03', 54, 4, 180, 48000, 55200, 33600, 10, 3],
  ['C06-01', 1, 1, 30, 6000, 6900, 4200, 50, 2],
  ['C06-02', 4, 3, 30, 22000, 25300, 15400, 25, 2],
  ['C06-03', 1, 1, 35, 7000, 8100, 4900, 40, 3],
  ['C07-01', 1, 1, 180, 3600, 3900, 2250, 100, 3],
  ['C07-02', 1, 1, 180, 10000, 10900, 6000, 60, 3],
  ['C07-03', 1, 2, 180, 6000, 6500, 3750, 80, 4],
  ['C08-01', 50, 10, 365, 84000, 92400, 63000, 5, 3],
  ['C08-02', 20, 4, 365, 38000, 41800, 28500, 10, 3],
  ['C08-03', 10, 2, 180, 26000, 28600, 19500, 10, 3],
  ['C09-01', 65, 2, 365, 40000, 48000, 32800, 20, 3],
  ['C09-02', 50, 1, 365, 10000, 12000, 8200, 30, 3],
  ['C09-03', 90, 3, 365, 60000, 72000, 49200, 10, 3],
  ['C10-01', 4, 1, 365, 20000, 22400, 15700, 30, 3],
  ['C10-02', 10, 2, 365, 50000, 56000, 39250, 20, 3],
  ['C10-03', 20, 4, 365, 95000, 106400, 74575, 10, 3],
]
const categoryIds = ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C08', 'C09', 'C10']
const regionIds = ['industrial', 'residential', 'central_market', 'new_urban', 'suburban']
const groups = [
  'drinking_water', 'drinking_water', 'drinking_water',
  'refreshment', 'refreshment', 'refreshment',
  'instant_sweet_coffee', 'black_brew_coffee', 'black_brew_coffee',
  'everyday_tea', 'everyday_tea', 'tea_gift',
  'uht_cow_milk', 'uht_cow_milk', 'uht_nut_milk',
  'chilled_yogurt', 'chilled_yogurt', 'chilled_fermented_drink',
  'instant_meal', 'instant_meal', 'instant_meal',
  'rice_meal', 'rice_meal', 'brown_rice_diet',
  'fish_sauce', 'soy_sauce', 'seasoning_granules',
  'cooking_oil', 'cooking_oil', 'cooking_oil',
]

describe('T250 C01–C10 standalone Beta content', () => {
  it('parses each slice against its owning contract, without supplying unchosen economics', () => {
    expect(CategorySchema.array().parse(data.categories), 'ERROR T250 category schema').toEqual(data.categories)
    expect(SkuSchema.array().parse(data.skus), 'ERROR T250 SKU schema').toEqual(data.skus)
    expect(SupplierSchema.array().parse(data.suppliers), 'ERROR T250 supplier schema').toEqual(data.suppliers)
    expect(SeasonSchema.array().parse(data.seasons), 'ERROR T250 season schema').toEqual(data.seasons)
    expect(MarketParamsSchema.shape.categories.unwrap().element.pick({ categoryId: true, outletMarkupBps: true }).array().parse(data.marketCategoryOverrides), 'ERROR T250 market overrides').toEqual(data.marketCategoryOverrides)
    for (const row of data.cohortOverrides) {
      expect(CohortSchema.shape.regionId.parse(row.regionId), 'ERROR T250 cohort region').toBe(row.regionId)
      expect(CohortSchema.shape.priceSensitivityByCategoryBps.parse(row.priceSensitivityByCategoryBps), 'ERROR T250 cohort beta overrides').toEqual(row.priceSensitivityByCategoryBps)
    }
    expect(data.marketCategoryOverrides.every(row => !('supplierBetaBps' in row) && !('noBuyWeightBps' in row)), 'ERROR T250 unchosen economics').toBe(true)
  })

  it('has unique IDs, exactly three goods/profiles per industry and coherent references', () => {
    expect(data.categories.map(row => row.id), 'ERROR T250 category coverage').toEqual(categoryIds)
    expect(data.skus.map(row => row.id), 'ERROR T250 SKU coverage').toEqual(expectedGoods.map(row => row[0]))
    expect(data.suppliers, 'ERROR T250 supplier count').toHaveLength(30)
    const ids = [...data.categories, ...data.skus, ...data.suppliers, ...data.seasons].map(row => row.id)
    expect(new Set(ids).size, 'ERROR T250 unique IDs').toBe(ids.length)
    expect(data.marketCategoryOverrides.map(row => row.categoryId), 'ERROR T250 markup coverage').toEqual(categoryIds)
    expect(data.cohortOverrides.map(row => row.regionId), 'ERROR T250 region coverage').toEqual(regionIds)
    for (const row of data.cohortOverrides) {
      expect(Object.keys(row.priceSensitivityByCategoryBps ?? {}), `ERROR T250 beta coverage ${row.regionId}`).toEqual(categoryIds)
    }
    for (const category of data.categories) {
      const skus = data.skus.filter(sku => sku.categoryId === category.id)
      expect(skus, `ERROR T250 goods per industry ${category.id}`).toHaveLength(3)
      expect(category.storage, `ERROR T250 storage ${category.id}`).toBe(category.id === 'C06' ? 'chilled' : 'ambient')
      for (const profile of ['economy', 'balanced', 'fast']) {
        const supplier = data.suppliers.find(row => row.id === `sup_${category.id}_${profile}`)!
        expect(supplier.offers.map(row => row.skuId), `ERROR T250 offer coverage ${supplier.id}`).toEqual(skus.map(sku => sku.id))
      }
    }
    for (const season of data.seasons) {
      expect(new Set(season.scope.categoryIds).size, `ERROR T250 season unique refs ${season.id}`).toBe(season.scope.categoryIds!.length)
      for (const categoryId of season.scope.categoryIds!) expect(categoryIds, `ERROR T250 season refs ${season.id}`).toContain(categoryId)
      expect(season.scope.regionIds, `ERROR T250 all-region schedule ${season.id}`).toBeUndefined()
    }
  })

  it.each(expectedGoods)('%s retains exact physical/economic values and all three supplier offers', (id, units, capacity, expiry, wholesale, shelf, cost, moq, days) => {
    const sku = data.skus.find(row => row.id === id)!
    expect([sku.pack.standardUnits, sku.pack.capacityUnits, sku.expiryDays, sku.wholesalePriceVnd, sku.shelfPriceVnd], `ERROR T250 goods ${id}`)
      .toEqual([units, capacity, expiry, wholesale, shelf])
    const markup = data.marketCategoryOverrides.find(row => row.categoryId === sku.categoryId)!.outletMarkupBps!
    expect(shelf, `ERROR T250 half-up shelf ${id}`).toBe(100 * Math.floor(wholesale * (10000 + markup) / 1000000 + 0.5))
    const expected = [
      ['economy', cost * 96 / 100, 2 * moq, days + 2],
      ['balanced', cost, moq, days],
      ['fast', cost * 104 / 100, Math.ceil(moq / 2), Math.max(1, days - 1)],
    ] as const
    for (const [profile, unitCostVnd, quantity, leadTimeDays] of expected) {
      const offer = data.suppliers.find(row => row.id === `sup_${sku.categoryId}_${profile}`)!.offers.find(row => row.skuId === id)!
      expect(offer, `ERROR T250 offer ${id}/${profile}`).toEqual({ skuId: id, unitCostVnd, moq: quantity, leadTimeDays })
      expect(Number.isSafeInteger(offer.unitCostVnd) && offer.unitCostVnd > 0 && offer.unitCostVnd < wholesale, `ERROR T250 safe cost ${id}/${profile}`).toBe(true)
      expect(Number.isSafeInteger(offer.moq) && offer.moq > 0 && offer.leadTimeDays < expiry, `ERROR T250 viable offer ${id}/${profile}`).toBe(true)
    }
  })

  it('ERROR T262d: prices every C10 offer at 78.5% of reference wholesale with unchanged profile factors', () => {
    const skus = data.skus.filter(sku => sku.categoryId === 'C10')
    expect(skus, 'ERROR T262d C10 coverage').toHaveLength(3)
    for (const sku of skus) {
      const balanced = Math.round(sku.wholesalePriceVnd * 785 / 1000)
      for (const [profile, percent] of [['economy', 96], ['balanced', 100], ['fast', 104]] as const) {
        const offer = data.suppliers.find(supplier => supplier.id === `sup_C10_${profile}`)!.offers.find(row => row.skuId === sku.id)!
        expect(offer.unitCostVnd, `ERROR T262d cost ${sku.id}/${profile}`).toBe(Math.round(balanced * percent / 100))
      }
    }
  })

  it('keeps unlike uses separate without adding quality premiums or frequency weights', () => {
    expect(data.skus.map(sku => sku.choice?.comparisonGroupId), 'ERROR T250 comparison groups').toEqual(groups)
    for (const sku of data.skus) {
      expect(sku.choice, `ERROR T250 neutral choice ${sku.id}`).toEqual({
        comparisonGroupId: groups[expectedGoods.findIndex(row => row[0] === sku.id)],
        brandId: `beta_${sku.categoryId}`, mixWeight: 1, qualityBps: 10000,
      })
    }
  })

  it('retains all category markups and regional consumer beta overrides, never supplier beta', () => {
    expect(data.marketCategoryOverrides.map(row => row.outletMarkupBps), 'ERROR T250 markups').toEqual([1500, 2000, 2500, 2500, 1500, 1500, 900, 1000, 2000, 1200])
    const betaVectors = [
      [100000, 80000, 100000, 100000, 100000],
      [100000, 100000, 100000, 100000, 100000],
      [80000, 80000, 80000, 80000, 80000],
      [80000, 80000, 80000, 80000, 80000],
      [100000, 100000, 100000, 100000, 100000],
      [90000, 100000, 100000, 100000, 100000],
      [100000, 100000, 100000, 100000, 100000],
      [100000, 100000, 100000, 100000, 100000],
      [80000, 80000, 80000, 80000, 80000],
      [100000, 100000, 100000, 100000, 100000],
    ]
    for (const [index, id] of categoryIds.entries()) {
      expect(data.cohortOverrides.map(row => row.priceSensitivityByCategoryBps![id]), `ERROR T250 beta ${id}`).toEqual(betaVectors[index])
    }
  })

  it('matches every representable seasonal week, with C04 demand deliberately blocked', () => {
    expect(data.seasons, 'ERROR T250 season count').toHaveLength(4)
    for (let week = 1; week <= 52; week++) {
      const tet = week >= 47 || week <= 3
      const post = week >= 4 && week <= 6
      const heat = week >= 14 && week <= 30
      for (const id of categoryIds) {
        const effects = data.seasons.filter(season => season.scope.categoryIds!.includes(id)
          && (season.fromWeek <= season.toWeek ? week >= season.fromWeek && week <= season.toWeek : week >= season.fromWeek || week <= season.toWeek))
          .flatMap(season => season.effects)
        const demand = effects.filter(effect => effect.target === 'demand')
        const budget = effects.filter(effect => effect.target === 'budget')
        const expectedDemand = id === 'C04' ? 10000 : post ? 8500
          : tet && !['C03', 'C06'].includes(id) ? 11500
          : heat && ['C01', 'C02', 'C06'].includes(id) ? 11500 : 10000
        expect(demand.map(effect => effect.bps), `ERROR T250 demand ${id} week=${week}`).toEqual(expectedDemand === 10000 ? [] : [expectedDemand])
        expect(budget.map(effect => effect.bps), `ERROR T250 budget ${id} week=${week}`).toEqual(tet ? [11000] : [])
      }
    }
  })

  it('has no real vendor/brand names in any exported text', () => {
    const publicText = JSON.stringify(data).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    const vendors = /viettel|vnpt|\bfpt\b|\bmisa\b|\bcmc\b|\bbkav\b|\bvng\b|aquafina|la vie|dasani|coca[ -]?cola|pepsi|vinamilk|th true|nescafe|trung nguyen|maccoffee|\bg7\b|lipton|yakult|acecook|vifon|chin[ -]?su|nam ngu|knorr|neptune|orchid|happi koki|janbee|fristi|lof kun|masan/
    expect(publicText, 'ERROR T250 public vendor names').not.toMatch(vendors)
    expect(data.suppliers.every(supplier => supplier.name.startsWith('Nguồn hàng mô phỏng ')), 'ERROR T250 fictional suppliers').toBe(true)
  })

  it('documents every exported number with an exact value and game-assumption reason', () => {
    const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8')
      .split('## Beta: Industries C01–C10 goods, suppliers and categories')[1]?.split('\n## ')[0]
    expect(rationale, 'ERROR T250 rationale section').toBeDefined()
    const rows = rationale!.split('\n').filter(line => line.startsWith('| `'))
      .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))
    const documented = new Map(rows.map(([path, value, reason]) => [path!.replaceAll('`', ''), { value, reason }]))
    const constants = { economyCostPercent: 96, fastCostPercent: 104, percentDenominator: 100, economyMoqMultiplier: 2, fastMoqDivisor: 2, economyExtraDays: 2, fastDaysReduction: 1, minimumFastDays: 1 }
    for (const [key, value] of Object.entries(constants)) {
      expect(documented.get(key)?.value, `ERROR T250 profile rationale ${key}`).toBe(String(value))
      expect(documented.get(key)?.reason, `ERROR T250 profile reason ${key}`).toMatch(/game assumption: .+/)
    }
    function provenance(path: string) {
      const direct = documented.get(path) ?? documented.get(path.replace(/^(skus|cohortOverrides)\.[^.]+/, '$1.*'))
      if (direct) return direct
      const profile = path.match(/^suppliers\.sup_C\d{2}_(economy|fast)\./)?.[1]
      const base = documented.get(path.replace(/_(economy|fast)\./, '_balanced.'))
      if (!profile || !base) return undefined
      const value = Number(base.value)
      const slow = profile === 'economy'
      const derived = path.endsWith('.unitCostVnd') ? value * (slow ? constants.economyCostPercent : constants.fastCostPercent) / constants.percentDenominator
        : path.endsWith('.moq') ? slow ? value * constants.economyMoqMultiplier : Math.ceil(value / constants.fastMoqDivisor)
        : slow ? value + constants.economyExtraDays : Math.max(constants.minimumFastDays, value - constants.fastDaysReduction)
      return { value: String(derived), reason: base.reason }
    }
    let numbers = 0
    function visit(value: unknown, path: string) {
      if (typeof value === 'number') {
        numbers++
        expect(provenance(path)?.value, `ERROR T250 rationale value ${path}`).toBe(String(value))
        expect(provenance(path)?.reason, `ERROR T250 rationale reason ${path}`).toMatch(/game assumption: .+/)
      } else if (Array.isArray(value)) {
        value.forEach((item: Record<string, unknown>, index) => visit(item, `${path}.${item.id ?? item.skuId ?? item.categoryId ?? item.regionId ?? index}`))
      } else if (value && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) visit(item, path ? `${path}.${key}` : key)
      }
    }
    visit(data, '')
    expect(numbers, 'ERROR T250 numeric coverage').toBe(552)
    expect(rationale, 'ERROR T250 blocked tea everyday').toContain('T: 11000 / 9000')
    expect(rationale, 'ERROR T250 blocked tea gift').toContain('G: 13000 / 7000')
    expect(rationale, 'ERROR T250 representation blocker').toContain('use-group seasons')
  })
})
