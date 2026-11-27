import { decideNpcCommands as decideRules, pickNpcSetup as pickRules } from './rules-v1.ts'
import { utilityV1 } from './utility-v1.ts'

export type NpcModel = { id: string; pickSetup: typeof pickRules; decide: typeof decideRules }
export const npcModels: Record<string, NpcModel> = {
  'rules-v1': { id: 'rules-v1', pickSetup: pickRules, decide: decideRules },
  'utility-v1': utilityV1,
}

const modelFor = (id = 'rules-v1'): NpcModel => {
  if (!Object.hasOwn(npcModels, id)) throw new Error(`Unknown NPC model ${id}`)
  return npcModels[id]!
}

export function pickNpcSetup(...args: [...Parameters<typeof pickRules>, model?: string]): ReturnType<typeof pickRules> {
  const [state, companyId, content, rng, model] = args
  return modelFor(model).pickSetup(state, companyId, content, rng)
}

export function decideNpcCommands(...args: [...Parameters<typeof decideRules>, model?: string]): ReturnType<typeof decideRules> {
  const [state, companyId, content, rng, model] = args
  return modelFor(model).decide(state, companyId, content, rng)
}

export { COVER_DAYS } from './rules-v1.ts'
export { NPC_PARAMS } from './utility-v1.ts'
