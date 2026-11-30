import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { runExperiment } from '../src/experiment.ts'
import experiment, { evaluate } from '../src/experiments/g2-balance.ts'

it('G2 balance', () => {
  const content = loadContent('an-phu-m1')
  const seeds = Array.from({ length: 20 }, (_, index) => index + 1)
  const { rows } = runExperiment({ ...experiment, seeds }, content)
  const result = evaluate(rows, content, seeds)
  expect(result.elasticities.every(value => value < 0), 'ERROR G2-elasticity seed=1..20 week=1..12').toBe(true)
  for (const [index, pass] of result.checks.entries()) {
    expect(pass, `ERROR G2.${index + 1} seed=1..20 week=1..12\n${result.text}`).toBe(true)
  }
}, 7_200_000)
