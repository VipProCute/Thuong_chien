import type { Command, Company, Content, MatchConfig, MatchState, Rng } from '@tc/contracts'
import { decideNpcCommands as decideRules, pickNpcSetup as pickRules } from './rules-v1.ts'
import { utilityV1 } from './utility-v1.ts'
import { utilityV2 } from './utility-v2.ts'
import { utilityV3 } from './utility-v3.ts'

export type NpcModel = {
  id: string
  pickSetup: (state: MatchState, companyId: string, content: Content, rng: Rng, taken?: ReadonlyMap<string, number>) => ReturnType<typeof pickRules>
  decide: typeof decideRules
}
export const npcModels: Record<string, NpcModel> = {
  'rules-v1': { id: 'rules-v1', pickSetup: pickRules, decide: decideRules },
  'utility-v1': utilityV1,
  'utility-v2': utilityV2,
  'utility-v3': utilityV3,
}

const modelFor = (id = 'rules-v1'): NpcModel => {
  if (!Object.hasOwn(npcModels, id)) throw new Error(`Unknown NPC model ${id}`)
  return npcModels[id]!
}

export function pickNpcSetup(...args: [...Parameters<typeof pickRules>, model?: string, taken?: ReadonlyMap<string, number>]): ReturnType<typeof pickRules> {
  const [state, companyId, content, rng, model, taken] = args
  return modelFor(model).pickSetup(state, companyId, content, rng, taken)
}

export function decideNpcCommands(state: MatchState, companyId: string, content: Content, rng: Rng,
  model?: string, config?: MatchConfig, profileOverride?: Exclude<Company['profile'], 'PLAYER'>): Command[] {
  return modelFor(model).decide(state, companyId, content, rng, config, profileOverride)
}

export { COVER_DAYS } from './rules-v1.ts'
export { NPC_PARAMS } from './utility-v1.ts'
