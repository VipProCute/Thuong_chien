import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ContentSchema } from '@tc/contracts'
import { runMatch } from '@tc/test-harness'
import { anPhuBeta as beta, betaToMeasure, contentVersions, loadContent, publicContent } from '../src/index.ts'

const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8').split('## Beta: T253')[1]!
const regionOf = new Map(beta.clusters.map(cluster => [cluster.id, cluster.regionId]))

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

  it('opens every industry with stock that fits the warehouse and the opening cash', () => {
    for (const category of beta.categories) {
      const lots = beta.startingInventory.filter(lot => lot.skuId.startsWith(`${category.id}-`))
      const capacity = lots.reduce((sum, lot) => sum + lot.qty * beta.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits, 0)
      const value = lots.reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd, 0)
      expect(lots, `ERROR T253 lots ${category.id}`).toHaveLength(3)
      expect(capacity <= beta.startingWarehouseCapacityUnits && value < beta.startingCashVnd, `ERROR T253 opening ${category.id}`).toBe(true)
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
