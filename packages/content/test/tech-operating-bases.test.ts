import { describe, expect, it } from 'vitest'
import { ContentSchema, fixtureContentMini } from '@tc/contracts'
import { anPhuBeta } from '../src/an-phu-beta.ts'
import { anPhuM1 } from '../src/an-phu-m1.ts'

const bases = { repeatOrderRetentionBps: 9000, receivingProcessLossBps: 50, weeklyWarehouseTheftBps: 20,
  adminMinutesPerOrder: 10, variableAdminVndPerMinute: 500 }

describe('T352 optional operational assumptions', () => {
  it('ERROR Beta opts into documented small bases without adding defaults to legacy content seed=11 week=1', () => {
    expect(anPhuBeta.techOperatingBases).toEqual(bases)
    expect(ContentSchema.parse({ ...fixtureContentMini, techOperatingBases: bases }).techOperatingBases).toEqual(bases)
    for (const content of [anPhuM1, fixtureContentMini]) {
      expect(ContentSchema.parse(content)).not.toHaveProperty('techOperatingBases')
      expect(ContentSchema.parse({ ...content, techOperatingBases: undefined }).techOperatingBases).toBeUndefined()
    }
  })

  it('ERROR strict bases reject invalid probabilities workload money and unknown fields seed=11 week=1', () => {
    for (const key of Object.keys(bases) as (keyof typeof bases)[]) {
      for (const value of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '50', null]) {
        expect(ContentSchema.safeParse({ ...fixtureContentMini, techOperatingBases: { ...bases, [key]: value } }).success,
          `ERROR invalid-${key} seed=11 week=1`).toBe(false)
      }
      const incomplete: Partial<typeof bases> = { ...bases }
      delete incomplete[key]
      expect(ContentSchema.safeParse({ ...fixtureContentMini, techOperatingBases: incomplete }).success).toBe(false)
    }
    for (const override of [{ repeatOrderRetentionBps: 9501 }, { receivingProcessLossBps: 10001 },
      { weeklyWarehouseTheftBps: 10001 }, { adminMinutesPerOrder: 1441 }, { variableAdminVndPerMinute: 1_000_001 }, { extra: 1 }]) {
      expect(ContentSchema.safeParse({ ...fixtureContentMini, techOperatingBases: { ...bases, ...override } }).success).toBe(false)
    }
    expect(ContentSchema.safeParse({ ...fixtureContentMini, techOperatingBases: { ...bases,
      repeatOrderRetentionBps: 0, receivingProcessLossBps: 0, weeklyWarehouseTheftBps: 0,
      adminMinutesPerOrder: 0, variableAdminVndPerMinute: 0 } }).success).toBe(true)
  })
})
