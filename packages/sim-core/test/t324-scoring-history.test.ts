import { describe, expect, it } from 'vitest'
import {
  MatchStateSchema, fixtureBetaScoring, fixtureContentMini, fixtureInventoryCase, fixtureMatchConfig,
  type Command, type MatchState,
} from '@tc/contracts'
import { anPhuBeta as content } from '../../content/src/an-phu-beta.ts'
import { resolveWeek } from '../src/round.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { validateCommands } from '../src/validate.ts'

const config = { ...fixtureMatchConfig, seed: 322, weeks: 52 as const, stateRules: 'v2' as const,
  marketModel: 'logit-v3', contentVersion: content.contentVersion }
const prepare = (state: MatchState): MatchState => ({ ...state, round: state.round + 1,
  phase: 'PREPARE', phaseDeadline: 30_000, version: state.version + 1 })
const roundTrip = (state: MatchState) => MatchStateSchema.parse(JSON.parse(JSON.stringify(state)))

function opening() {
  return startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C01' }], content, 30_000)
}

function play(state: MatchState, commands: Command[] = []) {
  const validation = validateCommands(state, 'player', commands, content, config)
  expect(validation.rejected, `ERROR scoring-history-draft seed=322 week=${state.round}`).toEqual([])
  return resolveWeek({ ...state, phase: 'LOCKED', phaseDeadline: null }, validation.accepted, config, content)
}

describe('T324 phase-aware completed scoring history', () => {
  it('M05 ERROR serialize next PREPARE during a pivot without rejecting completed scoring history seed=322 week=3', () => {
    const sku = content.skus.find(row => row.categoryId === 'C02')!
    const supplier = content.suppliers.find(row => row.offers.some(offer => offer.skuId === sku.id))!
    const offer = supplier.offers.find(row => row.skuId === sku.id)!
    const first = play(opening(), [{ type: 'SWITCH_SECTOR', targetCategoryId: 'C02' },
      { type: 'PLACE_PO', supplierId: supplier.id, skuId: sku.id, qty: offer.moq }])
    expect(first.state.sectorState!.companies[0].activeProject).not.toBeNull()
    const second = play(prepare(first.state))
    expect(second.state).toMatchObject({ round: 2, phase: 'REPORT' })
    expect(second.state.companies[0].categoryId).toBe('C02')
    expect(second.state.sectorState!.companies[0].activeProject).toBeNull()
    expect(second.state.scoring!.weeks.map(week => week.round)).toEqual([1, 2])
    const ready = prepare(second.state)
    const saved = roundTrip(ready)
    expect(saved).toEqual(ready)
    const uninterrupted = play(ready)
    const resumed = play(saved)
    expect(resumed.state.scoring!.weeks.map(week => week.round)).toEqual([1, 2, 3])
    expect(resumed.state.scoring!.weeks.slice(0, 2)).toEqual(second.state.scoring!.weeks)
    expect(resumed.stateHash).toBe(uninterrupted.stateHash)
    expect(resumed).toEqual(uninterrupted)
    const reported = roundTrip(resumed.state)
    expect(reported).toEqual(uninterrupted.state)
  }, 60_000)

  it('ERROR no-pivot save rejects a missing completed week before and after resolution seed=322 week=3', () => {
    const second = play(prepare(play(opening()).state))
    expect(second.state.companies[0].categoryId).toBe('C01')
    const ready = prepare(second.state)
    expect(roundTrip(ready)).toEqual(ready)
    const third = play(ready).state
    expect(roundTrip(third)).toEqual(third)
    for (const state of [ready, third]) {
      const result = MatchStateSchema.safeParse({ ...state, scoring: { ...state.scoring!,
        weeks: state.scoring!.weeks.filter(week => week.round !== 2) } })
      expect(result.success).toBe(false)
      if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({
        path: ['scoring', 'weeks'], message: 'Scoring requires every completed week in order',
      }))
    }
  }, 60_000)

  it.each([
    ['SETUP', 0, 0],
    ...([1, 3, 52] as const).flatMap(round => ([
      ['PREPARE', round, round - 1], ['LOCKED', round, round - 1], ['RESOLVING', round, round - 1],
      ['REPORT', round, round], ['FINISHED', round, round],
    ] as const)),
  ] as const)('ERROR exact scoring count phase=%s seed=322 week=%i', (phase, round, count) => {
    const weeks = Array.from({ length: count }, (_, i) => ({ ...fixtureBetaScoring.weeks[0], round: i + 1 }))
    const state: MatchState = { ...fixtureInventoryCase.state, phase, round,
      phaseDeadline: phase === 'PREPARE' ? 30_000 : null, scoring: { ...fixtureBetaScoring, weeks } }
    expect(roundTrip(state)).toEqual(state)
    const invalid = [weeks.slice(1), [...weeks, { ...fixtureBetaScoring.weeks[0], round: count + 1 }],
      weeks.map(week => ({ ...week, round: week.round + 1 })), [...weeks].reverse(),
      weeks.map(week => ({ ...week, round: 1 }))]
    for (const rows of invalid) {
      if (JSON.stringify(rows) === JSON.stringify(weeks)) continue
      expect(MatchStateSchema.safeParse({ ...state, scoring: { ...state.scoring!, weeks: rows } }).success).toBe(false)
    }
  })

  it('ERROR absent scoring stays absent and legacy JSON is unchanged seed=322 week=1', () => {
    const state = fixtureInventoryCase.state
    const saved = roundTrip(state)
    expect(saved).not.toHaveProperty('scoring')
    expect(saved).toEqual(state)
    expect(JSON.stringify(roundTrip(saved))).toBe(JSON.stringify(saved))
    const uninterrupted = resolveWeek(state, [], fixtureMatchConfig, fixtureContentMini)
    const resumed = resolveWeek(saved, [], fixtureMatchConfig, fixtureContentMini)
    expect(resumed.stateHash).toBe(uninterrupted.stateHash)
    expect(resumed).toEqual(uninterrupted)
  })
})
