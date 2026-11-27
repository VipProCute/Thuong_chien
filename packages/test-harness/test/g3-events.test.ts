import { expect, it } from 'vitest'
import { ContentSchema } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { eventSchedule, modifiersFor, seasonOf, type ScheduledEvent } from '@tc/sim-core'
import { runExperiment } from '../src/experiment.ts'
import experiment, { defaultPlayer, directionPass, directions, evaluate, publicNewsOnly, withoutEvent } from '../src/experiments/g3-events.ts'
import { matchConfig, playerCommands, runMatch } from '../src/match.ts'

const content = loadContent('an-phu-m1')

it('ERROR G3-content seed=static week=1..52: calendar windows, scopes and phase expectations', () => {
  expect(ContentSchema.safeParse(content).success).toBe(true)
  expect(content.scenarioStarts).toEqual([44, 1, 14, 30])
  expect(content.eventRules).toEqual({ firstWeek: 4, gapWeeks: { min: 3, max: 5 }, warningAccuracyBps: 7000 })
  expect(content.modifierClampBps).toEqual({ min: 5000, max: 20_000 })
  const config = { ...matchConfig(1, content, 'logit-v2', undefined, 'on'), startWeekOfYear: 1 }
  const demand = (week: number, category: string) => modifiersFor(config, content, [], week).cohort.get(`cohort_res_market:${category}`)?.demandBps ?? 10_000
  for (const week of [47, 52, 1, 3]) {
    for (const category of ['C01', 'C07', 'C16']) expect(demand(week, category)).toBeGreaterThan(10_000)
  }
  for (const week of [4, 5, 6]) for (const category of content.categories) expect(demand(week, category.id)).toBeLessThan(10_000)
  for (const week of [14, 30]) for (const category of ['C01', 'C06']) expect(demand(week, category)).toBeGreaterThan(10_000)
  expect(demand(13, 'C06')).toBe(10_000)
  expect(demand(31, 'C06')).toBe(10_000)
  for (let week = 1; week <= 52; week++) {
    const pay = seasonOf(config, content, week).filter(season => season.scope.regionIds?.includes('industrial')
      && season.effects.some(effect => effect.target === 'budget' && effect.bps > 10_000))
    expect(pay.length, `ERROR G3-pay seed=static week=${week}`).toBe(week % 4 === 0 ? 1 : 0)
  }
  for (const event of content.events!) {
    expect(event.weight).toBeGreaterThan(0)
    expect(event.newsText).toMatch(/[à-ỹđ]/i)
    const demandSide = event.phases.some(item => item.effects.some(effect => ['demand', 'budget', 'sensitivity'].includes(effect.target)))
    if (demandSide) event.phases.forEach((_, phase) => { // supply-only events set no sell-out direction (see g3-events.ts)
      for (const categoryId of event.scope.categoryIds ?? content.categories.map(category => category.id)) {
        expect(directions.some(direction => direction.eventId === event.id && direction.phase === phase && direction.categoryId === categoryId),
          `ERROR G3-expectation-${event.id}-${categoryId} seed=static week=phase${phase + 1}`).toBe(true)
      }
    })
  }
  expect(experiment.arms).toHaveLength(8)
  expect(experiment.seeds).toHaveLength(50)
})

it('ERROR G3-neutral seed=1..50 week=1..12: neutralization preserves schedule and every other field', () => {
  for (const event of content.events!) {
    const variant = withoutEvent(content, event.id)
    const expected = structuredClone(content)
    expected.events!.find(item => item.id === event.id)!.phases.forEach(phase => phase.effects.forEach(effect => { effect.bps = 10_000 }))
    expect(variant).toEqual(expected)
    for (let seed = 1; seed <= 50; seed++) {
      const config = matchConfig(seed, content, 'logit-v2', undefined, 'on')
      const normalize = (schedule: ScheduledEvent[]) => schedule.map(item => ({ ...item,
        phases: item.phases.map(phase => ({ ...phase, effects: [] })) }))
      expect(normalize(eventSchedule(config, variant)), `ERROR G3-schedule-${event.id} seed=${seed} week=1..12`)
        .toEqual(normalize(eventSchedule(config, content)))
    }
  }
})

it('ERROR G3-threshold seed=synthetic week=4: ties and unobserved events cannot pass the 90% gate', () => {
  const result = { ...directions[0], fired: 10, moved: 9, tied: 1, deltas: [], failures: [] }
  expect(directionPass(result)).toBe(true)
  expect(directionPass({ ...result, moved: 8 })).toBe(false)
  expect(directionPass({ ...result, fired: 0, moved: 0 })).toBe(false)
  expect(directionPass({ ...result, moved: 0, tied: 10 })).toBe(false)
})

it('ERROR G3-news seed=synthetic week=3: reject early, false and wrong-scope event news', () => {
  const schedule: ScheduledEvent[] = [{ eventId: 'heat_wave', regionId: 'industrial', categoryIds: ['C01'], startRound: 4,
    phases: [{ fromRound: 4, toRound: 5, effects: [{ target: 'demand', bps: 14_000 }] }], warned: true }]
  const item = { kind: 'EVENT' as const, id: 'heat_wave', name: 'Nắng nóng', text: 'Nắng nóng', regionIds: ['industrial'],
    categoryIds: ['C01'], weeksLeft: 2, demandDirection: 'UP' as const }
  expect(publicNewsOnly(schedule, [item], 3)).toBe(true)
  expect(publicNewsOnly(schedule, [item], 2)).toBe(false)
  expect(publicNewsOnly(schedule, [item], 6)).toBe(false)
  expect(publicNewsOnly(schedule, [{ ...item, regionIds: ['residential'] }], 3)).toBe(false)
  expect(publicNewsOnly([{ ...schedule[0], phases: [], falseWarning: true }], [item], 3)).toBe(false)
  expect(publicNewsOnly(schedule, [{ ...item, kind: 'WARNING' }], 3)).toBe(true)
  expect(publicNewsOnly(schedule, [{ ...item, kind: 'WARNING' }], 2)).toBe(false)
})

it('ERROR G3-policy seed=1 week=1: exact G2 100/14 plan and paired controls', () => {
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
