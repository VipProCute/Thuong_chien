import type { Command, Content, MatchConfig, MatchState, ValidatedCommand } from '@tc/contracts'
import { decideNpcCommands, pickNpcSetup } from './npc/index.ts'
import { createRng, seedFor } from './rng/index.ts'
import type { SetupPick } from './setup.ts'
import { prepareDmsRoundContent } from './tech/dms.ts'
import { operationsFromContent, validateCommands, type RoundOperations } from './validate.ts'

// Coverage keeps disconnected seats supplied and staffed without changing their PLAYER identity.
const TAKEOVER_PROFILE = 'COVERAGE_BUILDER' as const

export function setupPicks(state: MatchState, config: MatchConfig, content: Content,
  playerPick: Omit<SetupPick, 'companyId'> | ReadonlyMap<string, Omit<SetupPick, 'companyId'>>): SetupPick[] {
  const picks = new Map<string, SetupPick>()
  const taken = new Map<string, number>()
  const addPick = (companyId: string, pick: Omit<SetupPick, 'companyId'>) => {
    picks.set(companyId, { companyId, ...pick })
    const key = `${pick.regionId}|${pick.categoryId}`
    taken.set(key, (taken.get(key) ?? 0) + 1)
  }
  for (const company of state.companies) {
    if (company.profile !== 'PLAYER') continue
    const pick = 'regionId' in playerPick ? playerPick : playerPick.get(company.id)
    if (pick) addPick(company.id, pick)
  }
  for (const company of state.companies) {
    if (picks.has(company.id)) continue
    const npcState = company.profile === 'PLAYER'
      ? { ...state, companies: state.companies.map(candidate => candidate.id === company.id ? { ...candidate, profile: TAKEOVER_PROFILE } : candidate) }
      : state
    addPick(company.id, pickNpcSetup(npcState, company.id, content,
      createRng(seedFor(config.seed, `npc-setup:${company.id}`, 0)), config.npcModel, taken))
  }
  return state.companies.map(company => picks.get(company.id)!)
}

export function roundCommands(state: MatchState, config: MatchConfig, content: Content,
  playerCommands: Command[] | ReadonlyMap<string, Command[]>, npcControlled?: ReadonlySet<string>, operations?: RoundOperations): ValidatedCommand[] {
  if (content.tech) content = prepareDmsRoundContent(content)
  operations ??= operationsFromContent(content, state)
  const companies = [...state.companies.filter(company => company.profile === 'PLAYER'), ...state.companies.filter(company => company.profile !== 'PLAYER')]
  return companies.flatMap(company => validateCommands(state, company.id,
    company.profile === 'PLAYER' && !npcControlled?.has(company.id)
      ? Array.isArray(playerCommands) ? playerCommands : playerCommands.get(company.id) ?? []
      : decideNpcCommands(state, company.id, content, createRng(seedFor(config.seed, `npc:${company.id}`, state.round)), config.npcModel, config,
        company.profile === 'PLAYER' ? TAKEOVER_PROFILE : undefined), content, config, operations).accepted)
}
