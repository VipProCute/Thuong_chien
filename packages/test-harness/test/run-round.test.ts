import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import type { WeeklyReport } from '@tc/contracts'
import { createInitialState, createRng, decideNpcCommands, pickNpcSetup, seedFor, startMatch, validateCommands, makeResolveWeek, marketModels } from '@tc/sim-core'
import { matchConfig, playerCommands, runMatch } from '../src/match.ts'

const content = loadContent('an-phu-m1')

// Compare with the pre-extraction loop because concurrent content tuning invalidates pinned goldens.
for (const model of [undefined, 'logit-v1']) {
  describe(`shared orchestration compatibility ${model ?? 'default-logit-v2'}`, () => {
    it.each([1, 2, 3])('ERROR orchestration-compatibility seed=%i week=12: all hashes match the original loop', seed => {
      const config = matchConfig(seed, content, model)
      const actual = runMatch({ seed, weeks: 12, content, ...(model === undefined ? {} : { model }) })
      let state = createInitialState(config, content, [
        { id: 'player', name: 'Player', profile: 'PLAYER' },
        { id: 'cost_leader', name: 'Cost leader', profile: 'COST_LEADER' },
        { id: 'coverage_builder', name: 'Coverage builder', profile: 'COVERAGE_BUILDER' },
        { id: 'digital_optimizer', name: 'Digital optimizer', profile: 'DIGITAL_OPTIMIZER' },
      ])
      state = startMatch(state, state.companies.map(company => ({ companyId: company.id,
        ...(company.profile === 'PLAYER' ? { regionId: 'industrial', categoryId: 'C07' }
          : pickNpcSetup(state, company.id, content, createRng(seedFor(seed, `npc-setup:${company.id}`, 0)), config.npcModel)),
      })), content, 30_000)
      expect(actual.states[0], `ERROR orchestration-setup seed=${seed} week=0`).toEqual(state)
      const resolveWeek = makeResolveWeek(marketModels)
      let previous: WeeklyReport | undefined
      for (let week = 1; week <= 12; week++) {
        const label = `ERROR orchestration-compatibility seed=${seed} week=${week}`
        state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
        const commands = state.companies.flatMap(company => validateCommands(state, company.id,
          company.profile === 'PLAYER' ? playerCommands(state, content, previous)
            : decideNpcCommands(state, company.id, content, createRng(seedFor(seed, `npc:${company.id}`, week)), config.npcModel), content).accepted)
        const resolved = resolveWeek(state, commands, config, content)
        expect(actual.commands[week - 1], label).toEqual(commands)
        expect(actual.stateHashes[week - 1], label).toBe(resolved.stateHash)
        expect(actual.states[week], label).toEqual(resolved.state)
        state = resolved.state
        previous = resolved.report
      }
    }, 60_000)
  })
}
