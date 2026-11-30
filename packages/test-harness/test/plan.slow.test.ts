import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { runPlan } from '../src/plan.ts'

it('ERROR plan-speed: 50 seeds x 12 weeks finish under 40 s', () => {
  const started = performance.now()
  expect(runPlan({ contentVersion: 'an-phu-m1', regionId: 'industrial', categoryId: 'C07', seeds: 50, weeks: 12 }, loadContent('an-phu-m1')).weeks).toHaveLength(12)
  expect(performance.now() - started).toBeLessThan(40_000) // ~19 s measured after T71; headroom for slower machines
}, 180_000)
