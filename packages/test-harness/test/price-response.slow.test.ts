import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { armMedians, runExperiment } from '../src/experiment.ts'
import experiment, { arcElasticity } from '../src/experiments/price-response.ts'

it('G1 price response on logit-v2: units fall at every price step, elasticity in [-3.5, -0.7]', () => {
  const { rows } = runExperiment({ ...experiment, arms: experiment.arms.filter(arm => /^v2-base-/.test(arm.id)) }, loadContent('an-phu-m1'))
  const medians = armMedians(rows)
  const quantities = [95, 100, 105, 110].map(price => medians.find(row => row.arm === `v2-base-${price}`)!.packsSold)
  for (let index = 1; index < quantities.length; index++) {
    expect(quantities[index], `ERROR G1-${[95, 100, 105, 110][index]} seed=1..8 week=1..12`).toBeLessThan(quantities[index - 1])
  }
  const elasticity = arcElasticity(quantities[0], quantities[3])
  expect(elasticity, 'ERROR G1-elasticity seed=1..8 week=1..12').toBeGreaterThanOrEqual(-3.5)
  expect(elasticity, 'ERROR G1-elasticity seed=1..8 week=1..12').toBeLessThanOrEqual(-0.7)
}, 300_000)
