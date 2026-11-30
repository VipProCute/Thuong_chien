import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { runExperiment } from '../src/experiment.ts'
import experiment, { capacityCheck, seats } from '../src/experiments/g2-balance.ts'
import { playerCommands, runMatch } from '../src/match.ts'

const content = loadContent('an-phu-m1')

it('ERROR G2-capacity seed=static week=0: reference no-buy, mean packs, shared shelf/credit and local turnover', () => {
  const fixture = structuredClone(content)
  fixture.skus = fixture.skus.map(sku => ({ ...sku, wholesalePriceVnd: 100, pack: { ...sku.pack, standardUnits: 2 } }))
  fixture.cohorts = fixture.cohorts.map(cohort => ({ ...cohort, count: 100,
    weeklyDemandUnits: { C01: 10, C07: 10, C06: 10, C16: 10 } }))
  fixture.market = { categories: fixture.categories.map(category => ({ categoryId: category.id, noBuyWeightBps: 2500, supplierBetaBps: 20_000 })),
    localSupply: [{ clusterId: 'ind_factory_gate', categoryId: 'C01', priceBps: 10_000, dailyPacksPerSku: 10 }] }
  fixture.outlets = fixture.outlets.map(outlet => ({ ...outlet, shelfCapacityPacks: 1000, creditLimitVnd: 40_000, receivableDays: 14 }))
  const rows = capacityCheck(fixture)
  expect(rows).toHaveLength(8)
  // 2 cohorts × 100 × 10 / 2 / 1.25 = 800; credit binds: 6 × (40000/4/100/2) + 10×3×7 = 510.
  expect(rows.find(row => row.seat === 'industrial-C01')).toEqual({ seat: 'industrial-C01', reachable: 800, capacity: 510, ratio: 510 / 800 })
  expect(rows.find(row => row.seat === 'industrial-C06')!.capacity).toBe(100)
  fixture.outlets = fixture.outlets.map(outlet => ({ ...outlet, creditLimitVnd: 1_000_000 }))
  expect(capacityCheck(fixture).find(row => row.seat === 'industrial-C01')!.capacity).toBe(1710)
  expect(seats(content).map(seat => seat.id)).toEqual([...new Set(experiment.arms.map(arm => arm.id.split('-p')[0]))])
  expect(experiment.arms).toHaveLength(96)
  expect(capacityCheck(content).every(row => row.ratio >= 1.2), 'ERROR G2-capacity seed=static week=0').toBe(true)
  expect(experiment.seeds).toEqual(Array.from({ length: 50 }, (_, index) => index + 1))
})

it('ERROR G2-policy seed=1 week=1..2: every arm sets price once and uses its cover', () => {
  const match = runMatch({ seed: 1, weeks: 1, content })
  for (const arm of experiment.arms) {
    const [, price, cover] = arm.id.match(/-p(\d+)-c(\d+)$/)!
    expect(arm.model).toBe('logit-v2')
    expect(experiment.plans![arm.planId!](arm.params ?? {})(match.states[0], content)).toEqual([
      { type: 'SET_PRICE_INDEX', indexBps: Number(price) * 100 },
      ...playerCommands(match.states[0], content, undefined, Number(cover)),
    ])
    const next = { ...match.states[1], round: 2 }
    expect(experiment.plans![arm.planId!](arm.params ?? {})(next, content, match.reports[0])).toEqual(playerCommands(next, content, match.reports[0], Number(cover)))
  }
})

it('ERROR G2-smoke seed=1..2 week=1..2: paired balance rows', () => {
  const { rows } = runExperiment({ ...experiment, seeds: [1, 2], weeks: 2, arms: experiment.arms.slice(0, 1) }, content)
  expect(rows).toHaveLength(2 * 2 * 4)
}, 60_000)
