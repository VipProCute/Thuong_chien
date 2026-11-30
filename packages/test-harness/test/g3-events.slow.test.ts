import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { runExperiment } from '../src/experiment.ts'
import experiment, { defaultPlayer, evaluate } from '../src/experiments/g3-events.ts'
import { playerCommands, runMatch } from '../src/match.ts'

it('ERROR G3-policy seed=1 week=1: exact G2 100/14 plan and paired controls', () => {
  const content = loadContent('an-phu-m1')
  const match = runMatch({ seed: 1, weeks: 1, content })
  expect(defaultPlayer({ regionId: 'industrial', categoryId: 'C07' }).policy!(match.states[0], content)).toEqual([
    { type: 'SET_PRICE_INDEX', indexBps: 10_000 }, ...playerCommands(match.states[0], content, undefined, 14),
  ])
  const seeds = [1]
  const { rows } = runExperiment({ ...experiment, seeds }, content)
  const result = evaluate(seeds, content, rows)
  for (const index of [0, 1, 3, 4, 5]) expect(result.checks[index], `ERROR G3.${index} seed=1 week=1..12\n${result.text}`).toBe(true)
  expect(result.text).toContain('G3.c')
  expect(result.text).toContain('REPORT events-on positive median profit')
  expect(result.directions.every(direction => direction.fired === 0 || direction.deltas.length === direction.fired)).toBe(true)
}, 300_000)
