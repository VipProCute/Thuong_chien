import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ContentSchema, type Content } from '@tc/contracts'
import { anPhuBeta as beta, betaToMeasure } from '../src/an-phu-beta.ts'
import { anPhuM1 } from '../src/an-phu-m1.ts'
import { createBetaOperations, operationsToMeasure } from '../src/beta-operations.ts'
import { publicContent } from '../src/public.ts'

const operations = beta.operations!
const dms = operations.dms!
const hrms = operations.hrms!
// T319: campaign offers are added to the generated terms after assembly; the generator itself stays campaign-free.
const { campaignTerms: _campaigns, ...generatedDms } = dms
const generated = { ...operations, dms: generatedDms }
const regionOf = new Map(beta.clusters.map(cluster => [cluster.id, cluster.regionId]))
const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8')
  .split('## Beta: T297')[1]!

describe('T297 Beta content-owned operation terms', () => {
  it('ERROR T297 parses the assembled public terms without opting legacy content in', () => {
    expect(ContentSchema.parse(beta).operations).toEqual(operations)
    expect(createBetaOperations(beta)).toEqual(generated)
    expect(publicContent(beta).operations).toEqual(operations)
    expect(anPhuM1).not.toHaveProperty('operations')
    expect(ContentSchema.parse(anPhuM1)).not.toHaveProperty('operations')
    const { operations: _removed, ...withoutOperations } = beta
    expect(ContentSchema.parse(withoutOperations)).not.toHaveProperty('operations')
    expect(dms.campaignTerms!.length).toBeGreaterThan(0)
    expect(dms.campaignTerms!.every(term => term.costVnd > 0 && term.durationDays > 0)).toBe(true)
  })

  it('ERROR T297 gives every home region feasible unpartnered cross-region targets, not already-owned home outlets', () => {
    expect(dms.expansionTerms).toHaveLength(beta.regions.length)
    expect(Object.fromEntries(dms.expansionTerms.map(term => [term.regionId, term.outletIds.length])))
      .toEqual({ industrial: 4, residential: 2, central_market: 6, new_urban: 8, suburban: 12 })
    for (const home of beta.regions) {
      const partners = beta.outlets.filter(outlet => regionOf.get(outlet.clusterId) === home.id)
        .map(outlet => outlet.id).sort().slice(0, beta.startingOutletCount)
      const available = dms.expansionTerms.filter(term => term.outletIds.every(id => !partners.includes(id)))
      expect(available, `ERROR T297 unpartnered targets ${home.id}`).toHaveLength(beta.regions.length - 1)
      for (const term of available) {
        expect(term.regionId).not.toBe(home.id)
        expect(term.outletIds.length).toBeGreaterThan(0)
        expect(term.outletIds.length).toBeLessThanOrEqual(beta.startingOutletCount)
        expect(term.outletIds).toEqual([...term.outletIds].sort())
        expect(term.outletIds.every(id => regionOf.get(beta.outlets.find(outlet => outlet.id === id)!.clusterId) === term.regionId)).toBe(true)
        expect(term.requiredSales).toBeLessThanOrEqual(beta.startingWorkforce.sales)
        expect(term.requiredSales).toBe(Math.ceil(term.outletIds.length / beta.roles.find(role => role.role === 'sales')!.dailyCapacity))
        for (const category of beta.categories) {
          const compatible = beta.outlets.some(outlet => regionOf.get(outlet.clusterId) === term.regionId
            && outlet.storageCapabilities![category.storage])
          if (compatible) expect(term.outletIds.every(id => beta.outlets.find(outlet => outlet.id === id)!.storageCapabilities![category.storage]),
            `ERROR T297 expansion sector storage ${term.regionId}/${category.id}`).toBe(true)
        }
        expect(term.costVnd).toBe(beta.regions.find(region => region.id === term.regionId)!.weeklyRentVnd)
        expect(term.leadTimeDays).toBe(7)
      }
    }
  })

  it('ERROR T297 covers every SKU and region with only storage-compatible exclusive offers', () => {
    expect(new Set(dms.exclusiveTerms.map(term => term.skuId))).toEqual(new Set(beta.skus.map(sku => sku.id)))
    expect(new Set(dms.exclusiveTerms.map(term => regionOf.get(beta.outlets.find(outlet => outlet.id === term.outletId)!.clusterId))))
      .toEqual(new Set(beta.regions.map(region => region.id)))
    expect(new Set(dms.exclusiveTerms.map(term => term.id)).size).toBe(dms.exclusiveTerms.length)
    expect(new Set(dms.exclusiveTerms.map(term => term.txId)).size).toBe(dms.exclusiveTerms.length)
    for (const region of beta.regions) {
      for (const sku of beta.skus) {
        const storage = beta.categories.find(category => category.id === sku.categoryId)!.storage
        const eligible = beta.outlets.filter(outlet => regionOf.get(outlet.clusterId) === region.id
          && (outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage))
          .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
        const terms = dms.exclusiveTerms.filter(term => term.skuId === sku.id
          && regionOf.get(beta.outlets.find(outlet => outlet.id === term.outletId)!.clusterId) === region.id)
        expect(terms, `ERROR T297 eligible exclusive ${region.id}/${sku.id}`).toHaveLength(eligible.length ? 1 : 0)
        if (terms.length) {
          expect(terms[0]!.outletId).toBe(eligible[0]!.id)
          expect(terms[0]!.costVnd).toBe(sku.wholesalePriceVnd * 7)
          expect(terms[0]!.durationDays).toBe(7)
        }
      }
    }
  })

  it('ERROR T297 supplies every staffing scope, role profile and plan plus four distinct executives', () => {
    expect(hrms.staffingRules).toHaveLength(3)
    expect(hrms.regionLimits).toHaveLength(15)
    for (const role of beta.roles) {
      expect(hrms.staffingRules.find(rule => rule.role === role.role)).toEqual({
        role: role.role, hireDelayDays: 7, hireCostPerHeadVnd: role.baseWeeklyWageVnd,
        transferDelayDays: 7, transferCostPerHeadVnd: Math.ceil(role.baseWeeklyWageVnd / 7),
        severancePerHeadVnd: role.baseWeeklyWageVnd * 2,
      })
      for (const region of beta.regions) {
        const limit = hrms.regionLimits.find(row => row.regionId === region.id && row.role === role.role)!
        expect(limit.maxHeadcount).toBe(region.outletCount * beta.startingWorkforce[role.role])
        expect(limit.maxHeadcount).toBeGreaterThan(beta.startingWorkforce[role.role])
      }
      expect(hrms.advancedContent.kpiPlans.find(plan => plan.role === role.role)!.targetPerHead).toBe(role.dailyCapacity * 7)
      for (const rows of [hrms.advancedContent.expertProfiles, hrms.advancedContent.trainingPrograms,
        hrms.advancedContent.managerRules, hrms.advancedContent.kpiPlans, hrms.advancedContent.retentionPlans]) {
        expect(rows.filter(row => row.role === role.role)).toHaveLength(1)
      }
      expect(hrms.advancedContent.churnBpsByRole[role.role]).toBeGreaterThan(0)
      expect(hrms.advancedContent.retentionPlans.find(plan => plan.role === role.role)!.churnReductionBps).toBe(5000)
    }
    expect(hrms.advancedContent.executiveProfiles!.map(profile => profile.title)).toEqual(['CFO', 'COO', 'CCO', 'CTO'])
    expect(hrms.advancedContent.executiveProfiles!.map(profile => profile.role)).toEqual(['admin', 'warehouse', 'sales', 'admin'])
    expect(hrms.advancedContent.executiveProfiles!.map(profile => profile.allowedActions))
      .toEqual([['HIRE'], ['HIRE', 'TRANSFER_STAFF'], ['HIRE', 'TRANSFER_STAFF'], ['HIRE']])
    expect(hrms.advancedContent.capacityBonusCapBps).toBe(beta.tech!.rules.caps.capacityBonusBps)
  })

  const invalid: [string, (content: Content) => void][] = [
    ['unknown expansion region', content => { content.operations!.dms!.expansionTerms[0]!.regionId = 'unknown' }],
    ['unknown expansion outlet', content => { content.operations!.dms!.expansionTerms[0]!.outletIds = ['unknown'] }],
    ['wrong expansion outlet region', content => { content.operations!.dms!.expansionTerms[0]!.outletIds = content.operations!.dms!.expansionTerms[1]!.outletIds }],
    ['duplicate expansion', content => { content.operations!.dms!.expansionTerms.push(content.operations!.dms!.expansionTerms[0]!) }],
    ['duplicate expansion outlet', content => { const term = content.operations!.dms!.expansionTerms[0]!; term.outletIds.push(term.outletIds[0]!) }],
    ['unknown exclusive outlet', content => { content.operations!.dms!.exclusiveTerms[0]!.outletId = 'unknown' }],
    ['unknown exclusive SKU', content => { content.operations!.dms!.exclusiveTerms[0]!.skuId = 'unknown' }],
    ['duplicate exclusive id', content => { content.operations!.dms!.exclusiveTerms[1]!.id = content.operations!.dms!.exclusiveTerms[0]!.id }],
    ['duplicate exclusive transaction', content => { content.operations!.dms!.exclusiveTerms[1]!.txId = content.operations!.dms!.exclusiveTerms[0]!.txId }],
    ['missing staffing role', content => { content.operations!.hrms!.staffingRules.pop() }],
    ['duplicate staffing role', content => { content.operations!.hrms!.staffingRules[1] = content.operations!.hrms!.staffingRules[0]! }],
    ['unknown staffing region', content => { content.operations!.hrms!.regionLimits[0]!.regionId = 'unknown' }],
    ['missing staffing scope', content => { content.operations!.hrms!.regionLimits.pop() }],
    ['duplicate staffing scope', content => { content.operations!.hrms!.regionLimits[1] = content.operations!.hrms!.regionLimits[0]! }],
    ['duplicate expert profile', content => { content.operations!.hrms!.advancedContent.expertProfiles.push(content.operations!.hrms!.advancedContent.expertProfiles[0]!) }],
    ['duplicate executive title', content => { content.operations!.hrms!.advancedContent.executiveProfiles![1]!.title = 'CFO' }],
    ['negative fee', content => { content.operations!.dms!.expansionTerms[0]!.costVnd = -1 }],
    ['fractional wage', content => { content.operations!.hrms!.advancedContent.expertProfiles[0]!.weeklyWageVnd = 0.5 }],
    ['unsafe money', content => { content.operations!.dms!.exclusiveTerms[0]!.costVnd = Number.MAX_SAFE_INTEGER + 1 }],
    ['free campaign', content => { content.operations!.dms!.campaignTerms![0]!.costVnd = 0 }],
  ]
  it.each(invalid)('ERROR T297 rejects invalid content: %s', (_name, mutate) => {
    const bad = structuredClone(beta)
    mutate(bad)
    expect(ContentSchema.safeParse(bad).success).toBe(false)
  })

  it('ERROR T297 generates deterministic independent terms without mutating input or depending on catalogue order', () => {
    const before = JSON.stringify(beta)
    const reordered = { ...beta, regions: [...beta.regions].reverse(), roles: [...beta.roles].reverse(),
      outlets: [...beta.outlets].reverse(), clusters: [...beta.clusters].reverse(), skus: [...beta.skus].reverse(), categories: [...beta.categories].reverse() }
    expect(createBetaOperations(reordered)).toEqual(generated)
    const copy = createBetaOperations(beta)
    copy.dms!.expansionTerms[0]!.outletIds.pop()
    copy.hrms!.advancedContent.expertProfiles[0]!.weeklyWageVnd = 1
    expect(createBetaOperations(beta)).toEqual(generated)
    expect(JSON.stringify(beta)).toBe(before)
  })

  it('ERROR T297 documents every numeric term and every named to-measure input', () => {
    const lines = rationale.split('\n')
    function documented(value: unknown, path: string): void {
      if (typeof value === 'number') {
        expect(lines.some(line => line.includes(`\`${path}\``)
          && (line.includes('inherited') || line.includes(String(value)))
          && /GDD|Game assumption|game assumption/.test(line)), `ERROR T297 rationale ${path}=${value}`).toBe(true)
      } else if (Array.isArray(value)) {
        for (const row of value) documented(row, `${path}[*]`)
      } else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) documented(child, `${path}.${key}`)
      }
    }
    documented(operations, 'operations')
    for (const [key, value] of Object.entries(operationsToMeasure)) {
      expect(value).toBe('to measure')
      expect(betaToMeasure[key]).toBe(value)
      expect(rationale, `ERROR T297 undocumented ${key}`).toContain(key)
    }
  })
})
