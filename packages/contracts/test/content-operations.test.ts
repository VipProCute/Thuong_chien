import { expect, it } from 'vitest'
import {
  ContentSchema, ExpansionTermsSchema, ExclusiveTermsSchema, HrmsAdvancedContentSchema,
  RegionLimitSchema, StaffingRuleSchema, fixtureContentMini, type Content,
} from '../src/index.ts'

const data: Content = { ...fixtureContentMini, operations: {
  dms: {
    expansionTerms: [{ id: 'expansion', regionId: 'industrial', outletIds: ['gt_factory_01'],
      costVnd: 1, requiredSales: 1, leadTimeDays: 7 }],
    exclusiveTerms: [{ id: 'exclusive', txId: 'exclusive_tx', outletId: 'gt_factory_01', skuId: 'noodle_cup', costVnd: 1, durationDays: 7 }],
  },
  hrms: {
    staffingRules: fixtureContentMini.roles.map(({ role }) => ({ role, hireDelayDays: 7, hireCostPerHeadVnd: 0,
      transferDelayDays: 7, transferCostPerHeadVnd: 0, severancePerHeadVnd: 0 })),
    regionLimits: fixtureContentMini.regions.flatMap(({ id: regionId }) => fixtureContentMini.roles.map(({ role }) => ({ regionId, role, maxHeadcount: 10_000 }))),
    advancedContent: { expertProfiles: [], trainingPrograms: [], managerRules: [], kpiPlans: [], retentionPlans: [],
      churnBpsByRole: { sales: 0, warehouse: 0, admin: 0 }, capacityBonusCapBps: 6000 },
  },
} }

it('ERROR content operation terms are optional, public and use the five exported schemas', () => {
  expect(ContentSchema.parse(fixtureContentMini)).not.toHaveProperty('operations')
  expect(ContentSchema.parse(data).operations).toEqual(data.operations)
  expect(ContentSchema.parse({ ...fixtureContentMini, operations: {} }).operations).toEqual({})
  expect(ContentSchema.parse({ ...fixtureContentMini, operations: { dms: data.operations!.dms } }).operations?.hrms).toBeUndefined()
  expect(ContentSchema.parse({ ...fixtureContentMini, operations: { hrms: data.operations!.hrms } }).operations?.dms).toBeUndefined()
  expect(ExpansionTermsSchema.parse(data.operations!.dms!.expansionTerms[0])).toEqual(data.operations!.dms!.expansionTerms[0])
  expect(ExclusiveTermsSchema.parse(data.operations!.dms!.exclusiveTerms[0])).toEqual(data.operations!.dms!.exclusiveTerms[0])
  expect(StaffingRuleSchema.parse(data.operations!.hrms!.staffingRules[0])).toEqual(data.operations!.hrms!.staffingRules[0])
  expect(RegionLimitSchema.parse(data.operations!.hrms!.regionLimits[0])).toEqual(data.operations!.hrms!.regionLimits[0])
  expect(HrmsAdvancedContentSchema.parse(data.operations!.hrms!.advancedContent)).toEqual(data.operations!.hrms!.advancedContent)
})

it('ERROR content operation terms reject campaigns and ambiguous expansion regions', () => {
  const campaigns = structuredClone(data)
  Object.assign(campaigns.operations!.dms!, { campaignTerms: [] })
  expect(ContentSchema.safeParse(campaigns).success).toBe(false)
  const ambiguous = structuredClone(data)
  ambiguous.operations!.dms!.expansionTerms.push({ ...ambiguous.operations!.dms!.expansionTerms[0], id: 'second' })
  expect(ContentSchema.safeParse(ambiguous).success).toBe(false)
})

it('ERROR moved term schemas retain runtime quantity and uniqueness bounds', () => {
  const expansion = data.operations!.dms!.expansionTerms[0]
  expect(ExpansionTermsSchema.safeParse({ ...expansion, outletIds: ['gt_factory_01', 'gt_factory_01'] }).success).toBe(false)
  expect(ExpansionTermsSchema.safeParse({ ...expansion, requiredSales: 10_001 }).success).toBe(false)
  expect(ExclusiveTermsSchema.safeParse({ ...data.operations!.dms!.exclusiveTerms[0], durationDays: 0 }).success).toBe(false)
  expect(StaffingRuleSchema.safeParse({ ...data.operations!.hrms!.staffingRules[0], hireDelayDays: 10_001 }).success).toBe(false)
  expect(RegionLimitSchema.safeParse({ ...data.operations!.hrms!.regionLimits[0], maxHeadcount: 10_001 }).success).toBe(false)
  expect(HrmsAdvancedContentSchema.safeParse({ ...data.operations!.hrms!.advancedContent, capacityBonusCapBps: 6001 }).success).toBe(false)
})
