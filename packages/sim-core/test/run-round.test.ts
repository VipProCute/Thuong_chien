import { describe, expect, it } from 'vitest'
import { fixtureContentMini as content, fixtureMatchConfig, type Command } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { eventSchedule } from '../src/events/index.ts'
import { matchConfig, runMatch } from '../../test-harness/src/match.ts'
import { createInitialState, createRng, decideNpcCommands, npcModels, pickNpcSetup, resolveWeek, roundCommands, seedFor, setupPicks, startMatch, validateCommands } from '../src/index.ts'

const seats = [
  { id: 'player', name: 'Player', profile: 'PLAYER' as const },
  { id: 'cost', name: 'Cost', profile: 'COST_LEADER' as const },
  { id: 'coverage', name: 'Coverage', profile: 'COVERAGE_BUILDER' as const },
  { id: 'digital', name: 'Digital', profile: 'DIGITAL_OPTIMIZER' as const },
]
const playerPick = { regionId: 'industrial', categoryId: 'C07' }

it('ERROR rng-salt-absent seed=1 week=1..2: matches the pre-T400 performance golden and salt changes real market sales', () => {
  const content = loadContent('an-phu-m1')
  const base = runMatch({ seed: 1, weeks: 2, content, model: 'logit-v2' })
  // First two hashes from the untouched perf.test.ts neutral/integer golden.
  expect(base.stateHashes).toEqual(['e7b4edd1', '64fa35fd'])
  const config = { ...matchConfig(1, content, 'logit-v2'), rngSalt: 'j1' }
  const salted = resolveWeek(base.states[0], base.commands[0], config, content)
  expect(salted.stateHash).not.toBe(base.stateHashes[0])
  expect(salted.state.recentSales).not.toEqual(base.states[1].recentSales)
  expect(resolveWeek(base.states[0], base.commands[0], config, content)).toEqual(salted)
})

it('ERROR rng-salt-isolation seed=27 week=0..1: setup, tech shops, hazard/event schedules and same-state NPC commands are unchanged', () => {
  const content = loadContent('an-phu-beta')
  const config = matchConfig(27, content, 'logit-v3', 'utility-v3', 'on')
  const salted = { ...config, rngSalt: 'j1' }
  const initial = createInitialState(config, content, seats)
  expect(createInitialState(salted, content, seats)).toEqual(initial)
  expect(initial.techState?.companies[0].shop.offers.length).toBeGreaterThan(0)
  const picks = setupPicks(initial, config, content, playerPick)
  expect(setupPicks(initial, salted, content, playerPick)).toEqual(picks)
  const state = startMatch(initial, picks, content, 30_000)
  expect(roundCommands(state, salted, content, [])).toEqual(roundCommands(state, config, content, []))
  expect(eventSchedule(salted, content)).toEqual(eventSchedule(config, content))
})
const playerCommands: Command[] = [{ type: 'HIRE', role: 'sales', count: 1 }, { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 9000 }]

for (const npcModel of [undefined, 'rules-v1', 'utility-v1']) {
  describe(`shared orchestration ${npcModel ?? 'default'}`, () => {
    const config = { ...fixtureMatchConfig, seed: 27, ...(npcModel === undefined ? {} : { npcModel }) }
    it('ERROR setup-picks seed=27 week=0: preserves the player pick and matches the NPC setup stream', () => {
      const state = createInitialState(config, content, seats)
      const before = structuredClone(state)
      const expected = state.companies.map(company => ({ companyId: company.id,
        ...(company.profile === 'PLAYER' ? playerPick
          : pickNpcSetup(state, company.id, content, createRng(seedFor(config.seed, `npc-setup:${company.id}`, 0)), config.npcModel)),
      }))
      expect(setupPicks(state, config, content, playerPick)).toEqual(expected)
      expect(setupPicks(state, config, content, playerPick)).toEqual(expected)
      expect(state).toEqual(before)
    })
    it('ERROR round-commands seed=27 week=3: deterministic, pure and identical to direct NPC decisions', () => {
      const initial = createInitialState(config, content, seats)
      const state = { ...startMatch(initial, setupPicks(initial, config, content, playerPick), content, 30_000), round: 3 }
      const before = structuredClone(state)
      const expected = state.companies.flatMap(company => validateCommands(state, company.id,
        company.profile === 'PLAYER' ? playerCommands
          : decideNpcCommands(state, company.id, content, createRng(seedFor(config.seed, `npc:${company.id}`, state.round)), config.npcModel, config), content).accepted)
      const commands = roundCommands(state, config, content, playerCommands)
      expect(commands).toEqual(expected)
      expect(roundCommands(state, config, content, playerCommands)).toEqual(commands)
      expect(commands[0]).toEqual({ companyId: 'player', command: playerCommands[0] })
      expect(commands.some(item => item.companyId !== 'player')).toBe(true)
      expect(commands.some(item => item.command.type === 'SET_PRICE')).toBe(false)
      expect(state).toEqual(before)
      expect(roundCommands({ ...state, phase: 'LOCKED' }, config, content, playerCommands)).toEqual([])
    })
  })
}

it('ERROR command-order seed=27 week=1: player first, then NPCs in company order even with reordered seats', () => {
  const config = { ...fixtureMatchConfig, seed: 27 }
  const initial = createInitialState(config, content, [seats[2]!, seats[0]!, seats[3]!, seats[1]!])
  const state = startMatch(initial, setupPicks(initial, config, content, playerPick), content, 30_000)
  const ids = [...new Set(roundCommands(state, config, content, playerCommands).map(item => item.companyId))]
  expect(ids).toEqual(['player', 'coverage', 'digital', 'cost'])
})

it('ERROR rng-streams seed=27 week=3: uses each company-specific setup and weekly stream with the selected model', () => {
  const config = { ...fixtureMatchConfig, seed: 27, npcModel: 'round-test', events: 'on' as const, startWeekOfYear: 50 }
  const draws: number[] = []
  npcModels[config.npcModel] = {
    id: config.npcModel,
    pickSetup: (_state, _id, _content, rng) => { draws.push(rng.nextU32()); return playerPick },
    decide: (_state, _id, _content, rng, passedConfig) => {
      expect(passedConfig, 'ERROR npc-config seed=27 week=3').toBe(config)
      return [{ type: 'SET_PRICE_INDEX', indexBps: 9500 + rng.nextInt(1501) }]
    },
  }
  try {
    const initial = createInitialState(config, content, seats)
    const state = { ...startMatch(initial, setupPicks(initial, config, content, playerPick), content, 30_000), round: 3 }
    expect(draws).toEqual(seats.slice(1).map(company => createRng(seedFor(config.seed, `npc-setup:${company.id}`, 0)).nextU32()))
    expect(roundCommands(state, config, content, [])).toEqual(seats.slice(1).map(company => ({ companyId: company.id,
      command: { type: 'SET_PRICE_INDEX', indexBps: 9500 + createRng(seedFor(config.seed, `npc:${company.id}`, 3)).nextInt(1501) },
    })))
  } finally { delete npcModels[config.npcModel] }
})
