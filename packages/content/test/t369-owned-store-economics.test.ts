import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ContentSchema } from '@tc/contracts'
import { anPhuBeta } from '../src/an-phu-beta.ts'
import { integerPriceWeights, integerUtilityWeight, mulDivFloor, WEIGHT_SCALE } from '../../sim-core/src/market/allocation.ts'
import { chooseDay } from '../../sim-core/src/market/models/choice.ts'
import { createRng } from '../../sim-core/src/rng/index.ts'

const site = anPhuBeta.channels!.retailSites.find(row => row.id === 'site_industrial')!
const wage = anPhuBeta.regions.find(row => row.id === site.regionId)!.baseWeeklyWageVndByRole!.sales
const smoke = readFileSync(new URL('../../../docs/content-beta/channels-smoke.md', import.meta.url), 'utf8').split('## T369 —')[1]!
const decisions = readFileSync(new URL('../../../docs/content-beta/decisions.md', import.meta.url), 'utf8').split('## T369 —')[1]!

// Staffing alone differs from the pre-T369 catalogue; do not update this pin to excuse other tuning.
describe('T369 one-operator store candidate (no match or experiment)', () => {
  it('ERROR T369 validates one paid operator and pins every other Beta content value', () => {
    const content = ContentSchema.parse(anPhuBeta)
    expect(content.channels!.retailSites).toHaveLength(12)
    for (const row of content.channels!.retailSites) expect(row.staffRequired, `ERROR T369 staff ${row.id}`).toBe(1)
    // Re-pinned in T376/T381 for the bffa69b seat-par table.
    const unchanged = { ...content, channels: { ...content.channels!, retailSites: content.channels!.retailSites
      .map(({ staffRequired: _staff, ...row }) => row) } }
    expect(createHash('sha256').update(JSON.stringify(unchanged)).digest('hex'))
      .toBe('1819a42fd76be0a6a26427c8863bfda5d47a2bad15176eb954977494fe42816b')
    expect(content.startingWorkforce.sales, 'ERROR T369 paid routes are not reused by store').toBe(2)
    expect(wage).toBe(2_000_000)
    expect(site.staffRequired! * wage + site.weeklyFixedCashCostVnd).toBe(4_000_000)
    const line = decisions.split('\n').find(row => row.startsWith('| `channels.retailSites[*].staffRequired` |'))
    expect(line, 'ERROR T369 documented candidate').toContain('| 2 → 1 |')
    expect(line, 'ERROR T369 explicit assumption').toContain('game assumption, to measure')
  })

  it.each([
    { skuId: 'C10-01', supplierId: 'sup_C10_economy', cost: 15072, old: 819, candidate: 546, oldPayback: 884, payback: 611 },
    { skuId: 'C10-01', supplierId: 'sup_C10_balanced', cost: 15700, old: 896, candidate: 598, oldPayback: 967, payback: 669 },
    { skuId: 'C10-01', supplierId: 'sup_C10_fast', cost: 16328, old: 989, candidate: 659, oldPayback: 1067, payback: 738 },
    { skuId: 'C11-01', supplierId: 'sup_beta_c11_fast', cost: 14400, old: 834, candidate: 556, oldPayback: 900, payback: 622 },
  ])('ERROR T369 $supplierId operating and 42-week fit-out thresholds', row => {
    const sku = anPhuBeta.skus.find(sku => sku.id === row.skuId)!
    const cost = anPhuBeta.suppliers.find(supplier => supplier.id === row.supplierId)!.offers.find(offer => offer.skuId === sku.id)!.unitCostVnd
    expect(cost).toBe(row.cost)
    const margin = sku.shelfPriceVnd - cost
    const oldFixed = 2 * wage + site.weeklyFixedCashCostVnd
    const fixed = site.staffRequired! * wage + site.weeklyFixedCashCostVnd
    expect(Math.ceil(oldFixed / margin)).toBe(row.old)
    expect(Math.ceil(fixed / margin)).toBe(row.candidate)
    expect(Math.ceil((oldFixed * 42 + site.openingCostVnd) / (42 * margin))).toBe(row.oldPayback)
    expect(Math.ceil((fixed * 42 + site.openingCostVnd) / (42 * margin))).toBe(row.payback)
    expect(row.candidate * margin).toBeGreaterThanOrEqual(fixed)
    expect((row.candidate - 1) * margin).toBeLessThan(fixed)
    expect(smoke, `ERROR T369 threshold table ${row.supplierId}`)
      .toContain(`| ${row.supplierId} | ${sku.shelfPriceVnd} | ${cost} | ${margin} | ${row.old} → ${row.candidate} | ${row.oldPayback} → ${row.payback} |`)
  })

  it.each([
    { categoryId: 'C11', share: '7.6495', packs: 7800 },
    { categoryId: 'C15', share: '8.2656', packs: 28000 },
  ])('ERROR T369 $categoryId current first-pass share equals two-staff baseline seed=1 week=1', row => {
    const sku = anPhuBeta.skus.find(sku => sku.categoryId === row.categoryId)!
    const cohort = anPhuBeta.cohorts.find(cohort => cohort.clusterId === site.clusterId)!
    const gt = anPhuBeta.outlets.filter(outlet => outlet.clusterId === site.clusterId)
    const region = anPhuBeta.market!.regions!.find(region => region.regionId === site.regionId)!
    const category = anPhuBeta.market!.categories.find(category => category.categoryId === row.categoryId)!
    expect(gt).toHaveLength(6)
    expect(category.serviceWeightBps, 'ERROR T369 no fabricated service utility').toBeUndefined()
    const power = (weight: number) => integerPriceWeights([WEIGHT_SCALE], [weight], region.storeChoiceLambdaBps!, true)[0]!
    const quality = integerUtilityWeight(sku.choice!.qualityBps!)
    const ownWeight = power(quality)
    const beta = cohort.priceSensitivityByCategoryBps![row.categoryId]!
    const localWeight = power(mulDivFloor(integerPriceWeights([8000], [10000], beta, true)[0]!, quality, WEIGHT_SCALE))
    const share = ownWeight / (7 * ownWeight + localWeight + category.noBuyWeightBps! * WEIGHT_SCALE / 10000)
    expect((share * 100).toFixed(4)).toBe(row.share)
    expect(smoke, `ERROR T369 first-pass table ${row.categoryId} seed=1 week=1`)
      .toContain(`| ${row.categoryId} | ${row.share}% → ${row.share}% | ${(row.packs * share).toFixed(2)} |`)
    const ownedId = `owned_${site.id}`, localId = `local_${site.clusterId}`
    const outlets = [...anPhuBeta.outlets, { ...gt[0]!, id: ownedId, position: site.position },
      { ...gt[0]!, id: localId, position: { x: 0, y: 0 } }]
    // One use, ample stock and wallet isolate first-pass attraction from staffing, stockouts and retries.
    const shelves = [...gt.map(outlet => ({ outletId: outlet.id, skuId: sku.id, supplierCompanyId: 'gt', qty: 100000, shelfPriceVnd: sku.shelfPriceVnd })),
      { outletId: ownedId, skuId: sku.id, supplierCompanyId: 'owner', qty: site.dailyServiceCapacityPacks, shelfPriceVnd: sku.shelfPriceVnd },
      { outletId: localId, skuId: sku.id, supplierCompanyId: 'local', qty: 100000, shelfPriceVnd: sku.shelfPriceVnd * 0.8 }]
    const results = [2, 1].map(staffRequired => chooseDay({ day: 1,
      content: { ...anPhuBeta, outlets, channels: { ...anPhuBeta.channels!,
        retailSites: anPhuBeta.channels!.retailSites.map(site => ({ ...site, staffRequired })) } },
      shelves, carry: {}, rng: createRng(1), priceMath: 'integer',
      needs: [{ day: 1, cohortId: cohort.id, categoryId: row.categoryId,
        comparisonGroupId: sku.choice!.comparisonGroupId, units: 7000 * sku.pack.standardUnits }] }))
    expect(results[1], `ERROR T369 unchanged choices ${row.categoryId} seed=1 week=1`).toEqual(results[0])
    const sold = results[1]!.sales.filter(sale => sale.outletId === ownedId).reduce((sum, sale) => sum + sale.qty, 0)
    expect(Math.abs(sold - 7000 * share), `ERROR T369 observed share ${row.categoryId} seed=1 week=1`).toBeLessThan(1)
    expect(results[1]!.unmet, `ERROR T369 no shortage retries ${row.categoryId} seed=1 week=1`).toEqual([])
  })
})
