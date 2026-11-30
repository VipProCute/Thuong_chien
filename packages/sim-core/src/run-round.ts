import type { Command, Content, MatchConfig, MatchState, ValidatedCommand } from '@tc/contracts'
import { decideNpcCommands, pickNpcSetup } from './npc/index.ts'
import { createRng, seedFor } from './rng/index.ts'
import type { SetupPick } from './setup.ts'
import { validateCommands } from './validate.ts'

export function setupPicks(state: MatchState, config: MatchConfig, content: Content, playerPick: Omit<SetupPick, 'companyId'>): SetupPick[] {
  const picks = new Map<string, SetupPick>()
  const taken = new Map<string, number>()
  const addPick = (companyId: string, pick: Omit<SetupPick, 'companyId'>) => {
    picks.set(companyId, { companyId, ...pick })
    const key = `${pick.regionId}|${pick.categoryId}`
    taken.set(key, (taken.get(key) ?? 0) + 1)
  }
  for (const company of state.companies) {
    if (company.profile === 'PLAYER') addPick(company.id, playerPick)
  }
  for (const company of state.companies) {
    if (company.profile !== 'PLAYER') addPick(company.id, pickNpcSetup(state, company.id, content,
      createRng(seedFor(config.seed, `npc-setup:${company.id}`, 0)), config.npcModel, taken))
  }
  return state.companies.map(company => picks.get(company.id)!)
}

export function roundCommands(state: MatchState, config: MatchConfig, content: Content, playerCommands: Command[]): ValidatedCommand[] {
  const companies = [...state.companies.filter(company => company.profile === 'PLAYER'), ...state.companies.filter(company => company.profile !== 'PLAYER')]
  return companies.flatMap(company => validateCommands(state, company.id,
    company.profile === 'PLAYER' ? playerCommands
      : decideNpcCommands(state, company.id, content, createRng(seedFor(config.seed, `npc:${company.id}`, state.round)), config.npcModel, config), content, config).accepted)
}
