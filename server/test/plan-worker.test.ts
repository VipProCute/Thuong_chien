import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import type { PlanRequest } from '@tc/contracts'
import { runPlan } from '@tc/test-harness'
import { runPlanInWorker } from '../src/plan-worker.ts'

const content = loadContent('an-phu-m1')
const request: PlanRequest = {
  contentVersion: content.contentVersion,
  regionId: 'industrial',
  categoryId: 'C07',
  seeds: 1,
  weeks: 1,
  priceIndexBps: 10000,
  coverDays: 10,
  deliveryLimitPerDay: null,
  hire: { sales: 0, warehouse: 0, admin: 0 },
  firstSeed: 1,
}

describe('runPlanInWorker', () => {
  it('matches the harness result apart from elapsed time', async () => {
    const actual = await runPlanInWorker(request, content)
    const expected = runPlan(request, content)
    expect(actual.weeks).toEqual(expected.weeks)
    expect(actual.summary).toEqual(expected.summary)
  })

  it('keeps the main thread responsive while the plan runs', async () => {
    let ticks = 0
    const timer = setInterval(() => ticks++, 1)
    try {
      await runPlanInWorker({ ...request, seeds: 2, weeks: 2 }, content)
      expect(ticks).toBeGreaterThanOrEqual(2)
    } finally {
      clearInterval(timer)
    }
  })

  it('rejects an invalid request', async () => {
    await expect(runPlanInWorker({ ...request, seeds: 0 }, content)).rejects.toThrow()
  })
})
