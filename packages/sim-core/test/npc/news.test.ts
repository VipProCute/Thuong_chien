import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, fixtureMatchConfig, type Content, type Effect, type EffectScope, type MatchConfig } from '@tc/contracts'
import { decideNpcCommands, NPC_PARAMS } from '../../src/npc/index.ts'
import { newsBelief } from '../../src/npc/news.ts'
import { eventSchedule, newsFor } from '../../src/events/index.ts'
import { createRng } from '../../src/rng/index.ts'
import { validateCommands } from '../../src/validate.ts'

const profiles = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'] as const
const models = ['rules-v1', 'utility-v1'] as const
const companyId = fixtureInventoryCase.companyId
const config: MatchConfig = { ...fixtureMatchConfig, seed: 1, events: 'on', startWeekOfYear: 1 }
const scope = { regionIds: ['industrial'], categoryIds: ['C07'] }

function newsContent(kind: 'EVENT' | 'SEASON', direction: 'UP' | 'DOWN' | 'MIXED', affected: EffectScope = scope): Content {
  const content = structuredClone(fixtureContentMini)
  const effects: Effect[] = [{ target: 'demand', bps: direction === 'DOWN' ? 8000 : 12000 },
    ...(direction === 'MIXED' ? [{ target: 'budget' as const, bps: 8000 }] : [])]
  if (kind === 'SEASON') content.seasons = [{ id: 'season', name: 'Season', fromWeek: 3, toWeek: 3, scope: affected, effects }]
  else {
    content.events = [{ id: 'event', name: 'Event', newsText: 'Public demand news', scope: affected, weight: 1, phases: [{ weeks: 1, effects }] }]
    content.eventRules = { firstWeek: 3, gapWeeks: { min: 12, max: 12 }, warningAccuracyBps: 10000 }
  }
  return content
}

function makeState(profile: typeof profiles[number], round = 3) {
  const state = structuredClone(fixtureInventoryCase.state)
  state.companies[0]!.profile = profile
  state.round = round
  state.inventoryLots = []
  state.gtOrders = []
  state.recentSales = [{ day: (round - 1) * 7, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: companyId, qty: 1000 }]
  state.companyHistory = { [companyId]: [{ round: round - 1, priceIndexBps: 10000, packsSold: 1000, revenueVnd: 10_000_000, stockoutDays: 0 }] }
  return state
}

for (const model of models) describe(`public news ${model}`, () => {
  it.each(profiles)('ERROR %s no-config/events-off compatibility and RNG seed=1 week=3', profile => {
    const state = makeState(profile), content = newsContent('EVENT', 'UP')
    const run = (cfg?: MatchConfig) => {
      const rng = createRng(1)
      const commands = decideNpcCommands(state, companyId, content, rng, model, cfg)
      return { commands, nextDraw: rng.nextU32() }
    }
    const legacy = run()
    expect(run({ ...config, events: 'off' })).toEqual(legacy)
    expect(run({ ...config, events: undefined })).toEqual(legacy)
    const hidden = structuredClone(content)
    Object.defineProperty(hidden, 'events', { get: () => { throw new Error('ERROR hidden-event-read seed=1 week=3') } })
    expect(decideNpcCommands(state, companyId, hidden, createRng(1), model)).toEqual(legacy.commands)
    expect(decideNpcCommands(state, companyId, hidden, createRng(1), model, { ...config, events: 'off' })).toEqual(legacy.commands)
  })

  for (const kind of ['EVENT', 'SEASON'] as const) {
    it.each(profiles)(`ERROR %s ${kind} direction changes purchases and expires seed=1 week=3`, profile => {
      const state = makeState(profile)
      const saved = { ...NPC_PARAMS[profile] }
      // Remove softmax noise so this checks purchase direction rather than a different candidate draw.
      Object.assign(NPC_PARAMS[profile], { tau: 1 })
      try {
        const commands = (content: Content) => decideNpcCommands(state, companyId, content, createRng(1), model, config)
        const qty = (content: Content) => commands(content).filter(command => command.type === 'PLACE_PO').reduce((sum, po) => sum + po.qty, 0)
        const neutral = qty(fixtureContentMini)
        expect(qty(newsContent(kind, 'UP'))).toBeGreaterThan(neutral)
        expect(qty(newsContent(kind, 'DOWN'))).toBeLessThan(neutral)
        expect(commands(newsContent(kind, 'MIXED'))).toEqual(commands(fixtureContentMini))
        const active = newsContent(kind, 'UP')
        const before = structuredClone({ state, active, config })
        const decided = commands(active)
        expect(validateCommands(state, companyId, decided, active).rejected).toEqual([])
        expect(commands(active)).toEqual(decided)
        expect({ state, active, config }).toEqual(before)
        state.round = 4
        expect(commands(active)).toEqual(commands(fixtureContentMini))
      } finally { Object.assign(NPC_PARAMS[profile], saved) }
    })
  }

  it.each(profiles)('ERROR %s warning adds cover, not demand, then expires seed=1 week=2', profile => {
    const state = makeState(profile, 2), content = newsContent('EVENT', 'DOWN')
    const params = NPC_PARAMS[profile], saved = { ...params }
    // Test warning cover independently of tuned profiles that opt out with zero days.
    Object.assign(params, { tau: 1, warningCoverDays: 5 })
    try {
      expect(newsFor(config, content, eventSchedule(config, content), 2)[0]!.kind).toBe('WARNING')
      expect(newsBelief(state, state.companies[0]!, content, params, config)).toEqual({ demandMultiplier: 1, extraCoverDays: params.warningCoverDays })
      const commands = () => decideNpcCommands(state, companyId, content, createRng(1), model, config)
      const warned = commands()
      Object.assign(params, { warningCoverDays: 0 })
      const baseline = commands()
      const qty = (items: typeof warned) => items.filter(command => command.type === 'PLACE_PO').reduce((sum, po) => sum + po.qty, 0)
      expect(qty(warned)).toBeGreaterThan(qty(baseline))
      expect(validateCommands(state, companyId, warned, content).rejected).toEqual([])
      expect(validateCommands(state, companyId, baseline, content).rejected).toEqual([])
      Object.assign(params, { warningCoverDays: 5 })
      state.round = 4
      expect(commands()).toEqual(decideNpcCommands(state, companyId, fixtureContentMini, createRng(1), model, config))
    } finally { Object.assign(params, saved) }
  })

  it.each(profiles)('ERROR %s ignores out-of-scope news for either axis seed=1 week=3', profile => {
    const state = makeState(profile)
    const baseline = decideNpcCommands(state, companyId, fixtureContentMini, createRng(1), model, config)
    for (const affected of [{ regionIds: ['elsewhere'], categoryIds: ['C07'] }, { regionIds: ['industrial'], categoryIds: ['other'] }]) {
      for (const kind of ['EVENT', 'SEASON'] as const) {
        const content = newsContent(kind, 'UP', affected)
        expect(decideNpcCommands(state, companyId, content, createRng(1), model, config)).toEqual(baseline)
        state.round = 2
        expect(decideNpcCommands(state, companyId, content, createRng(1), model, config))
          .toEqual(decideNpcCommands(state, companyId, fixtureContentMini, createRng(1), model, config))
        state.round = 3
      }
    }
  })

  it.each(profiles)('ERROR %s same public news means same commands despite hidden magnitudes seed=1 week=3', profile => {
    const state = makeState(profile)
    const content = newsContent('EVENT', 'UP')
    content.events![0]!.phases.push({ weeks: 1, effects: [{ target: 'demand', bps: 8000 }] })
    const hidden = structuredClone(content)
    hidden.events![0]!.phases[0]!.effects[0]!.bps = 19000
    hidden.events![0]!.phases[1]!.effects[0]!.bps = 5000
    for (const round of [2, 3, 4, 5]) {
      state.round = round
      expect(newsFor(config, hidden, eventSchedule(config, hidden), round)).toEqual(newsFor(config, content, eventSchedule(config, content), round))
      for (const seed of [1, 7, 42]) {
        expect(decideNpcCommands(state, companyId, hidden, createRng(seed), model, config), `ERROR hidden-magnitude seed=${seed} week=${round}`)
          .toEqual(decideNpcCommands(state, companyId, content, createRng(seed), model, config))
      }
    }
  })
})

it.each(profiles)('ERROR %s profile trust composes current news and ignores cost-only effects seed=1 week=3', profile => {
  const state = makeState(profile), company = state.companies[0]!, params = NPC_PARAMS[profile]
  const content = newsContent('EVENT', 'UP')
  content.seasons = newsContent('SEASON', 'DOWN', {}).seasons
  expect(params.warningCoverDays).toBeGreaterThanOrEqual(0)
  expect(params.warningCoverDays).toBeLessThanOrEqual(7)
  expect(newsBelief(state, company, content, params, config)).toEqual({ demandMultiplier: (1 - params.newsTrust) * (1 + params.newsTrust), extraCoverDays: 0 })
  content.seasons![0]!.effects = [{ target: 'supplierCost', bps: 15000 }]
  expect(newsBelief(state, company, content, params, config)).toEqual({ demandMultiplier: 1 + params.newsTrust, extraCoverDays: 0 })
  content.events = []
  content.seasons![0]!.effects = [{ target: 'demand', bps: 15000 }]
  expect(newsBelief(state, company, content, { ...params, newsTrust: 0 }, config)).toEqual({ demandMultiplier: 1, extraCoverDays: 0 })
})
