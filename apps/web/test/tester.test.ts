import { describe, expect, it } from 'vitest'
import { PlanRequestSchema, type PlanStat, type PlanWeek } from '@tc/contracts'
import { bpsToPercent, chartGeometry, formatBps, percentToBps, planLabel } from '../src/tester/plan.ts'
import { toRequest } from '../src/tester/TesterPanel.tsx'

const stat = (median: number, p10 = median, p90 = median): PlanStat => ({ p10, median, p90 })
const week = (n: number, profit: PlanStat): PlanWeek => ({ week: n, profit, cash: stat(0), revenue: stat(0), shareBps: stat(0), alerts: stat(0), stockoutDays: stat(0), npcShareBps: {} })

describe('tester plan helpers', () => {
  it('sends calendar and event flags, omitting the override when events are off', () => {
    const form = { contentVersion: 'an-phu-m1', regionId: 'industrial', categoryId: 'C07', percent: 100, coverDays: 10, limited: false, limit: 100, sales: 0, warehouse: 0, admin: 0, seeds: '50', weeks: 12, events: false, startWeekOfYear: 52, forceEventId: ' rain ' }
    expect(PlanRequestSchema.parse(toRequest(form))).toMatchObject({ events: 'off', startWeekOfYear: 52 })
    expect(toRequest(form).forceEventId).toBeUndefined()
    expect(toRequest({ ...form, events: true })).toMatchObject({ events: 'on', forceEventId: 'rain' })
    expect(PlanRequestSchema.parse(toRequest({ ...form, contentVersion: 'an-phu-beta', weeks: 52 }))).toMatchObject({ contentVersion: 'an-phu-beta', weeks: 52 })
  })
  it('converts percent and bps both ways within the schema bounds', () => {
    expect(percentToBps(95)).toBe(9500)
    expect(percentToBps(110)).toBe(11000)
    expect(percentToBps(102.5)).toBe(10250)
    expect(bpsToPercent(10000)).toBe(100)
    expect(formatBps(1250)).toBe('12,5%')
  })
  it('summarises a plan, preferring names over ids', () => {
    const request = PlanRequestSchema.parse({ contentVersion: 'an-phu-m1', regionId: 'residential', categoryId: 'dairy', hire: { sales: 2, warehouse: 1 } })
    expect(planLabel(request)).toBe('an-phu-m1 · 12 tuần · residential · dairy · giá 100% · phủ 10 ngày · giao không giới hạn · tuyển +3')
    expect(planLabel({ ...request, priceIndexBps: 9500, deliveryLimitPerDay: 500, hire: { sales: 0, warehouse: 0, admin: 0 } }, { region: 'Khu dân cư', category: 'Sữa' }))
      .toBe('an-phu-m1 · 12 tuần · Khu dân cư · Sữa · giá 95% · phủ 10 ngày · giao ≤ 500/ngày · không tuyển')
  })
  it('builds the median line and a closed p10–p90 band', () => {
    const geometry = chartGeometry([week(1, stat(0, -100, 100)), week(2, stat(50, 0, 200))], 100, 100, 10, 10)
    // range [-100, 200] maps to y 90..10: y(v) = 10 + (200 - v) / 300 * 80
    expect(geometry.xs).toEqual([10, 90])
    expect(geometry.zeroY).toBeCloseTo(63.33, 1)
    expect(geometry.line).toBe('M10.0 63.3 L90.0 50.0')
    expect(geometry.band).toBe('M10.0 36.7 L90.0 10.0 L90.0 63.3 L10.0 90.0 Z')
  })
  it('handles empty and flat data without NaN', () => {
    expect(chartGeometry([], 100, 100).band).toBe('')
    const flat = chartGeometry([week(1, stat(0))], 100, 100)
    expect(`${flat.line} ${flat.band} ${flat.zeroY}`).not.toContain('NaN')
  })
})
