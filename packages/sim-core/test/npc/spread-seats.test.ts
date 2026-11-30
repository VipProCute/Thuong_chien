import { describe, expect, it } from 'vitest'
import { anPhuM1, loadContent } from '@tc/content'
import type { MatchConfig, MatchState } from '@tc/contracts'
import { pickNpcSetup } from '../../src/npc/index.ts'
import { createInitialState } from '../../src/setup.ts'
import { createRng, seedFor } from '../../src/rng/index.ts'
import { setupPicks } from '../../src/run-round.ts'

const content = loadContent('an-phu-m1')
const seats = [
  { regionId: 'industrial', categoryId: 'C07' },
  { regionId: 'residential', categoryId: 'C07' },
  { regionId: 'residential', categoryId: 'C01' },
] as const

function makeState(seed: number): { state: MatchState; config: MatchConfig } {
  const config: MatchConfig = {
    matchId: `spread-${seed}`, seed, contentVersion: content.contentVersion,
    weeks: 12, prepareSeconds: 30, mode: 'STANDARD_PVE', npcModel: 'utility-v1',
  }
  return {
    config,
    state: createInitialState(config, content, [
      { id: 'player', name: 'Player', profile: 'PLAYER' },
      { id: 'cost_leader', name: 'Cost Leader', profile: 'COST_LEADER' },
      { id: 'coverage_builder', name: 'Coverage Builder', profile: 'COVERAGE_BUILDER' },
      { id: 'digital_optimizer', name: 'Digital Optimizer', profile: 'DIGITAL_OPTIMIZER' },
    ]),
  }
}

describe('NPC setup seat spreading', () => {
  it.each(seats)('ERROR spreads seats for player $regionId/$categoryId seed=1..20', playerSeat => {
    let rivalSeeds = 0
    const unrivaledSeeds: number[] = []
    for (let seed = 1; seed <= 20; seed++) {
      const { state, config } = makeState(seed)
      const picks = setupPicks(state, config, content, playerSeat)
      const counts = new Map<string, number>()
      for (const pick of picks) {
        const key = `${pick.regionId}|${pick.categoryId}`
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      const prefix = `ERROR spread-seats seed=${seed}`
      expect(Math.max(...counts.values()), prefix).toBeLessThanOrEqual(2)
      if (counts.get(`${playerSeat.regionId}|${playerSeat.categoryId}`)! > 1) rivalSeeds++
      else unrivaledSeeds.push(seed)
    }
    expect(rivalSeeds, `ERROR spread-seats seed=${unrivaledSeeds.join(',')}`).toBeGreaterThanOrEqual(15)
  })

  it('ERROR is deterministic for the same seed seed=7', () => {
    const { state, config } = makeState(7)
    expect(setupPicks(state, config, content, seats[0])).toEqual(setupPicks(state, config, content, seats[0]))
  })

  it('ERROR rules-v1 setup picks ignore seat crowding seed=7', () => {
    const { state, config } = makeState(7)
    config.npcModel = 'rules-v1'
    const picks = setupPicks(state, config, content, seats[0])
    for (const company of state.companies.filter(company => company.profile !== 'PLAYER')) {
      expect(picks.find(pick => pick.companyId === company.id)).toEqual({
        companyId: company.id,
        ...pickNpcSetup(state, company.id, content,
          createRng(seedFor(config.seed, `npc-setup:${company.id}`, 0)), 'rules-v1'),
      })
    }
  })
})
