import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ContentSchema } from '@tc/contracts'
import { anPhuBeta } from '../src/an-phu-beta.ts'
import { allocateSharedCapacity, integerPriceWeights, integerUtilityWeight, mulDivFloor, WEIGHT_SCALE } from '../../sim-core/src/market/allocation.ts'
import { chooseDay } from '../../sim-core/src/market/models/choice.ts'
import { createRng } from '../../sim-core/src/rng/index.ts'

const site = anPhuBeta.channels!.retailSites.find(row => row.regionId === 'industrial')!
const region = anPhuBeta.market!.regions!.find(row => row.regionId === site.regionId)!
const cases = [
  { categoryId: 'C11', clusterPacks: [4680, 1560, 1560], regionPacks: 14352, beta: 100000, localDaily: 63 },
  { categoryId: 'C15', clusterPacks: [16000, 8000, 4000], regionPacks: 51520, beta: 90000, localDaily: 244 },
]
const smoke = readFileSync(new URL('../../../docs/content-beta/channels-smoke.md', import.meta.url), 'utf8').split('## T358 —')[1]!
const decisions = readFileSync(new URL('../../../docs/content-beta/decisions.md', import.meta.url), 'utf8').split('## T358 diagnosis record')[1]!

describe('T358 owned-store reach diagnosis (no match or experiment)', () => {
  it('ERROR T358 validates retained site economics (staffing superseded by T369)', () => {
    const channels = ContentSchema.parse(anPhuBeta).channels!
    for (const row of channels.retailSites) {
      for (const field of ['shelfCapacityPacks', 'dailyServiceCapacityPacks', 'openingCostVnd'] as const) {
        const line = decisions.split('\n').find(line => line.startsWith(`| \`channels.retailSites[*].${field}\` |`))
        expect(line, `ERROR T358 documented ${field}`).toBeDefined()
        expect(line!.replaceAll('_', ''), `ERROR T358 unchanged ${field}`).toContain(`| ${row[field]} → ${row[field]} |`)
      }
      for (const field of ['weeklyRentVnd', 'weeklyFixedCashCostVnd'] as const) {
        const line = decisions.split('\n').find(line => line.startsWith(`| \`channels.retailSites[*].${field}\` |`))!
        expect(line.replaceAll('_', ''), `ERROR T358 documented ${field} ${row.id}`)
          .toContain(`${row.regionId.replaceAll('_', '')} ${row[field]}`)
        expect(line, `ERROR T358 retained ${field} ${row.id}`).toContain('→ unchanged')
      }
      expect(row.weeklyFixedCashCostVnd - row.weeklyRentVnd, `ERROR T358 fixed overhead ${row.id}`).toBe(200000)
    }
    expect(channels.retailSites.filter(row => row.regionId === site.regionId))
      .toHaveLength(anPhuBeta.clusters.filter(row => row.regionId === site.regionId).length)
    expect(site.clusterId).toBe('ind_factory_gate')
    expect(anPhuBeta.startingWorkforce.sales, 'ERROR T358 normal GT route staff stay unchanged').toBe(2)
  })

  it.each(cases)('ERROR T358 $categoryId pins cluster reach and initial attraction seed=1 week=1', row => {
    const skus = anPhuBeta.skus.filter(sku => sku.categoryId === row.categoryId)
    const cohorts = anPhuBeta.cohorts.filter(cohort => cohort.clusterId === site.clusterId)
    const gt = anPhuBeta.outlets.filter(outlet => outlet.clusterId === site.clusterId)
    const clusterPacks = skus.map(sku => cohorts.reduce((sum, cohort) => sum
      + cohort.weeklyDemandByGroupMilliUnits![sku.choice!.comparisonGroupId]! / (1000 * sku.pack.standardUnits), 0))
    const regionPacks = skus.reduce((sum, sku) => sum + anPhuBeta.cohorts.filter(cohort => cohort.regionId === site.regionId)
      .reduce((total, cohort) => total + cohort.weeklyDemandByGroupMilliUnits![sku.choice!.comparisonGroupId]!
        / (1000 * sku.pack.standardUnits), 0), 0)
    expect(clusterPacks).toEqual(row.clusterPacks)
    expect(regionPacks).toBe(row.regionPacks)
    expect(cohorts.reduce((sum, cohort) => sum + cohort.count, 0)).toBe(10000)
    expect(gt).toHaveLength(6)
    expect(new Set(gt.map(outlet => JSON.stringify(outlet.position))).size).toBe(6)
    expect(gt.some(outlet => JSON.stringify(outlet.position) === JSON.stringify(site.position))).toBe(false)
    expect(region).toMatchObject({ storeChoiceLambdaBps: 8000, distancePenaltyBps: 0 })
    const category = anPhuBeta.market!.categories.find(category => category.categoryId === row.categoryId)!
    expect(category.noBuyWeightBps).toBe(2500)
    expect(category.serviceWeightBps).toBeUndefined()
    expect(cohorts[0]!.priceSensitivityByCategoryBps![row.categoryId]).toBe(row.beta)
    const local = anPhuBeta.market!.localSupply!.find(local => local.clusterId === site.clusterId && local.categoryId === row.categoryId)!
    expect(local).toMatchObject({ priceBps: 8000, dailyPacksPerSku: row.localDaily })
    const power = (weight: number) => integerPriceWeights([WEIGHT_SCALE], [weight], region.storeChoiceLambdaBps!, true)[0]!
    const ownWeight = power(integerUtilityWeight(skus[0]!.choice!.qualityBps!))
    const localProduct = mulDivFloor(integerPriceWeights([8000], [10000], row.beta, true)[0]!,
      integerUtilityWeight(skus[0]!.choice!.qualityBps!), WEIGHT_SCALE)
    const localWeight = power(localProduct)
    const share = ownWeight / (7 * ownWeight + localWeight + 250000)
    const packs = clusterPacks.reduce((a, b) => a + b, 0)
    const tableRows = smoke.split('\n').filter(line => line.startsWith(`| ${row.categoryId} |`))
    expect(tableRows[0], `ERROR T358 demand table ${row.categoryId} seed=1 week=1`).toContain(`| ${row.categoryId} | ${clusterPacks.join(' / ')} | ${packs} | ${regionPacks} |`)
    expect(tableRows[1], `ERROR T358 share table ${row.categoryId} seed=1 week=1`).toBe(`| ${row.categoryId} | ${(share * 100).toFixed(4)}% | ${(packs * share).toFixed(2)} |`)
    const ownedId = `owned_${site.id}`, localId = `local_${site.clusterId}`
    const content = { ...anPhuBeta, outlets: [...anPhuBeta.outlets,
      { ...gt[0]!, id: ownedId, position: site.position }, { ...gt[0]!, id: localId, position: { x: 0, y: 0 } }] }
    const sku = skus[0]!
    // Isolate the first pass with ample stock and only one use; this is not a production stock snapshot.
    const shelves = [...gt.map(outlet => ({ outletId: outlet.id, skuId: sku.id, supplierCompanyId: 'gt-owner', qty: 100000, shelfPriceVnd: sku.shelfPriceVnd })),
      { outletId: ownedId, skuId: sku.id, supplierCompanyId: 'test-owner', qty: site.dailyServiceCapacityPacks, shelfPriceVnd: sku.shelfPriceVnd },
      { outletId: localId, skuId: sku.id, supplierCompanyId: 'local', qty: 100000, shelfPriceVnd: sku.shelfPriceVnd * 0.8 }]
    const result = chooseDay({ day: 1, content, shelves, carry: {}, rng: createRng(1), priceMath: 'integer',
      needs: [{ day: 1, cohortId: cohorts[0]!.id, categoryId: row.categoryId, comparisonGroupId: sku.choice!.comparisonGroupId,
        units: 7000 * sku.pack.standardUnits }] })
    const ownedPacks = result.sales.filter(sale => sale.outletId === ownedId).reduce((sum, sale) => sum + sale.qty, 0)
    expect(Math.abs(ownedPacks - 7000 * share), `ERROR T358 actual first pass ${row.categoryId} seed=1 week=1`).toBeLessThan(1)
    expect(result.unmet, `ERROR T358 no shortage retry ${row.categoryId} seed=1 week=1`).toEqual([])
  })

  it('ERROR T358 finite service is apportioned by stock, not demand seed=1 week=1', () => {
    const requests = [240, 630, 630].map(qty => ({ qty, price: 0 }))
    expect(allocateSharedCapacity(requests, 300, Number.MAX_SAFE_INTEGER, createRng(1))).toEqual([48, 126, 126])
    expect(allocateSharedCapacity(requests, site.dailyServiceCapacityPacks, Number.MAX_SAFE_INTEGER, createRng(1)))
      .toEqual([240, 630, 630])
    expect(allocateSharedCapacity(requests.map(row => ({ ...row, qty: row.qty * 4 })),
      site.dailyServiceCapacityPacks, Number.MAX_SAFE_INTEGER, createRng(1))).toEqual([240, 630, 630])
  })

  it('ERROR T358 one owned point cannot serve the other cluster even without GT seed=1 week=1', () => {
    const sku = anPhuBeta.skus.find(row => row.id === 'C11-01')!
    const ownedId = `owned_${site.id}`
    const outlet = { ...anPhuBeta.outlets[0]!, id: ownedId, clusterId: site.clusterId, position: site.position }
    const result = chooseDay({ day: 1, content: { ...anPhuBeta, outlets: [...anPhuBeta.outlets, outlet] },
      shelves: [{ outletId: ownedId, skuId: sku.id, supplierCompanyId: 'test-owner', qty: 1500, shelfPriceVnd: sku.shelfPriceVnd }],
      carry: {}, rng: createRng(1), priceMath: 'integer' })
    expect(result.sales.length).toBeGreaterThan(0)
    expect(result.sales.every(sale => sale.clusterId === site.clusterId && sale.outletId === ownedId)).toBe(true)
    expect(result.unmet.some(miss => miss.clusterId === 'ind_worker_dorm' && miss.skuId === sku.id && miss.qty > 0)).toBe(true)
    expect(result.sales.reduce((sum, sale) => sum + sale.qty, 0)).toBeLessThanOrEqual(1500)
  })
})
