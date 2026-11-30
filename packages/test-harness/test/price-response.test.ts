import { describe, expect, it } from 'vitest'
import { ContentSchema } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { runExperiment } from '../src/experiment.ts'
import experiment, { arcElasticity } from '../src/experiments/price-response.ts'
import { playerCommands, runMatch } from '../src/match.ts'

const content = loadContent('an-phu-m1')

describe('price-response experiment', () => {
  it('defines paired seeds, valid content variants and the industrial/C07 14-day policy', () => {
    expect(experiment.seeds).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(experiment.weeks).toBe(12)
    const match = runMatch({ seed: 1, weeks: 1, content })
    for (const arm of experiment.arms) {
      const variant = arm.content?.(structuredClone(content)) ?? content
      expect(ContentSchema.safeParse(variant).success, `ERROR content-${arm.id} seed=1 week=1`).toBe(true)
      expect(arm.player).toMatchObject({ regionId: 'industrial', categoryId: 'C07' })
      expect(arm.model, `ERROR model-${arm.id} seed=1 week=1`).toBe(arm.id.startsWith('v2-') ? 'logit-v2' : 'logit-v1')
      const indexBps = Number(arm.id.split('-').at(-1)) * 100
      expect(experiment.plans![arm.planId!](arm.params ?? {})(match.states[0], variant), `ERROR price-${arm.id} seed=1 week=1`)
        .toEqual([{ type: 'SET_PRICE_INDEX', indexBps }, ...playerCommands(match.states[0], variant, undefined, 14)])
      expect(experiment.plans![arm.planId!](arm.params ?? {})({ ...match.states[1], round: 2 }, variant, match.reports[0])
        .filter(command => command.type === 'SET_PRICE_INDEX'), `ERROR price-once-${arm.id} seed=1 week=2`).toEqual([])
    }
    const credit = experiment.arms.find(arm => arm.id === 'credit-shelf-x5-95')!.content!(content)
    expect(credit.outlets.map(outlet => outlet.creditLimitVnd)).toEqual(content.outlets.map(outlet => outlet.creditLimitVnd * 5))
    expect(credit.outlets.map(outlet => outlet.shelfCapacityPacks)).toEqual(content.outlets.map(outlet => outlet.shelfCapacityPacks * 5))
    const households = experiment.arms.find(arm => arm.id === 'households-div20-95')!.content!(content)
    expect(households.cohorts.map(cohort => cohort.count)).toEqual(content.cohorts.map(cohort => Math.max(1, Math.floor(cohort.count / 20))))
    const warehouse = experiment.arms.find(arm => arm.id === 'credit-shelf-wh-x5-95')!.content!(content)
    expect(warehouse.startingWarehouseCapacityUnits).toBe(content.startingWarehouseCapacityUnits * 5)
  })

  it('ERROR price-smoke seed=1..2 week=1..2: paired price rows', () => {
    const { rows } = runExperiment({ ...experiment, seeds: [1, 2], weeks: 2, arms: experiment.arms.slice(0, 1) }, content)
    expect(rows).toHaveLength(2 * 2 * 4)
  })

  it('computes signed midpoint arc elasticity', () => {
    expect(arcElasticity(100, 100)).toBe(0)
    expect(arcElasticity(110, 95)).toBeCloseTo(-1)
    expect(arcElasticity(95, 110)).toBeCloseTo(1)
    expect(experiment.summary!([])).toContain('base | n/a')
  })

})
