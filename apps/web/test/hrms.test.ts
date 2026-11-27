import { describe, expect, it } from 'vitest'
import type { Command, Content, WorkforceGroup } from '@tc/contracts'
import { capacityPerDay, layoffCap, projectedHeadcount, projectedWageBill, projectWorkforce } from '../src/screens/hrms/selectors.ts'

const roles: Content['roles'] = [
  { role: 'sales', baseWeeklyWageVnd: 100, dailyCapacity: 10 },
  { role: 'warehouse', baseWeeklyWageVnd: 200, dailyCapacity: 20 },
  { role: 'admin', baseWeeklyWageVnd: 300, dailyCapacity: 1 },
]
const workforce: WorkforceGroup[] = [
  { role: 'sales', headcount: 2, weeklyWageVnd: 150, effectiveDay: 1 },
  { role: 'sales', headcount: 3, weeklyWageVnd: 120, effectiveDay: 8 },
  { role: 'warehouse', headcount: 1, weeklyWageVnd: 200, effectiveDay: 1 },
]

describe('HRMS selectors', () => {
  it('projects ordered hires and layoffs by wage cohort without mutating state', () => {
    const commands: Command[] = [
      { type: 'HIRE', role: 'sales', count: 2 },
      { type: 'LAYOFF', role: 'sales', count: 3 },
      { type: 'SET_WAGE', role: 'sales', weeklyVnd: 999 },
      { type: 'HIRE', role: 'admin', count: 1 },
      { type: 'SET_PRICE_INDEX', indexBps: 10000 },
    ]
    const projected = projectWorkforce(workforce, roles, commands)
    expect(projectedHeadcount(projected, 'sales')).toBe(4)
    expect(projectedWageBill(projected, 'sales')).toBe(440)
    expect(projectedWageBill(projected)).toBe(940)
    expect(capacityPerDay(projected, roles, 'sales')).toBe(40)
    expect(capacityPerDay(projected, roles, 'admin')).toBe(1)
    expect(workforce[0].headcount).toBe(2)
  })

  it('caps a replacement layoff using only earlier accepted hires', () => {
    expect(layoffCap(workforce, [], 'sales')).toBe(5)
    expect(layoffCap(workforce, [
      { type: 'HIRE', role: 'sales', count: 2 },
      { type: 'LAYOFF', role: 'sales', count: 4 },
      { type: 'HIRE', role: 'sales', count: 3 },
    ], 'sales')).toBe(7)
    expect(layoffCap(workforce, [{ type: 'HIRE', role: 'warehouse', count: 2 }], 'admin')).toBe(0)
  })

  it('ignores commands rejected by workforce bounds and handles missing roles', () => {
    const projected = projectWorkforce(workforce, roles, [
      { type: 'LAYOFF', role: 'sales', count: 6 },
      { type: 'HIRE', role: 'sales', count: 10000 },
    ])
    expect(projectedHeadcount(projected, 'sales')).toBe(5)
    expect(capacityPerDay(projected, [], 'sales')).toBe(0)
  })

  it('rejects unsafe wage and capacity calculations', () => {
    const huge: WorkforceGroup[] = [{ role: 'sales', headcount: 2, weeklyWageVnd: Number.MAX_SAFE_INTEGER, effectiveDay: 0 }]
    expect(() => projectedWageBill(huge)).toThrow(RangeError)
    expect(() => capacityPerDay(huge, [{ ...roles[0], dailyCapacity: Number.MAX_SAFE_INTEGER }], 'sales')).toThrow(RangeError)
  })
})
