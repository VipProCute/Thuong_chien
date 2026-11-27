import type { Command, Content, MatchConfig, MatchState, ValidatedCommand } from '@tc/contracts'
import { decideNpcCommands, pickNpcSetup } from './npc/index.ts'
import { createRng, seedFor } from './rng/index.ts'
import type { SetupPick } from './setup.ts'
import { validateCommands } from './validate.ts'

export function setupPicks(state: MatchState, config: MatchConfig, content: Content, playerPick: Omit<SetupPick, 'companyId'>): SetupPick[] {
  return state.companies.map(company => ({ companyId: company.id,
    ...(company.profile === 'PLAYER' ? playerPick
      : pickNpcSetup(state, company.id, content, createRng(seedFor(config.seed, `npc-setup:${company.id}`, 0)), config.npcModel)),
  }))
}

export function roundCommands(state: MatchState, config: MatchConfig, content: Content, playerCommands: Command[]): ValidatedCommand[] {
  const companies = [...state.companies.filter(company => company.profile === 'PLAYER'), ...state.companies.filter(company => company.profile !== 'PLAYER')]
  return companies.flatMap(company => validateCommands(state, company.id,
    company.profile === 'PLAYER' ? playerCommands
      : decideNpcCommands(state, company.id, content, createRng(seedFor(config.seed, `npc:${company.id}`, state.round)), config.npcModel, config), content, config).accepted)
}
