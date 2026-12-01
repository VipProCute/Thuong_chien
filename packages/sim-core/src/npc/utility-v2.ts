import type { NpcModel } from './index.ts'
import { NPC_PARAMS, decideUtilityCommands, pickUtilitySetup, type NpcParameters, type NpcProfile, type UtilityPolicy } from './utility-v1.ts'

// GDD §4.5 game assumptions, to measure: recombine existing tuned anchors, never retune NPC_PARAMS.
export const BETA_NPC_PARAMS = {
  LEAN_OPERATOR: { ...NPC_PARAMS.DIGITAL_OPTIMIZER,
    priorElasticity: NPC_PARAMS.COST_LEADER.priorElasticity, paybackWeeks: NPC_PARAMS.COVERAGE_BUILDER.paybackWeeks,
    setupRentWeight: NPC_PARAMS.COST_LEADER.setupRentWeight },
  SERVICE_CHAMPION: { ...NPC_PARAMS.COVERAGE_BUILDER,
    lowPriceWeight: NPC_PARAMS.DIGITAL_OPTIMIZER.lowPriceWeight, paybackWeeks: NPC_PARAMS.DIGITAL_OPTIMIZER.paybackWeeks,
    tau: NPC_PARAMS.DIGITAL_OPTIMIZER.tau, warningCoverDays: NPC_PARAMS.COST_LEADER.warningCoverDays },
  BRAND_BUILDER: { ...NPC_PARAMS.DIGITAL_OPTIMIZER,
    shareWeight: NPC_PARAMS.COST_LEADER.shareWeight, safetyWeeks: NPC_PARAMS.COST_LEADER.safetyWeeks,
    paybackWeeks: NPC_PARAMS.COST_LEADER.paybackWeeks, setupNoise: NPC_PARAMS.COVERAGE_BUILDER.setupNoise,
    newsTrust: NPC_PARAMS.COVERAGE_BUILDER.newsTrust },
  BALANCED: { ...NPC_PARAMS.COVERAGE_BUILDER,
    shareWeight: NPC_PARAMS.COST_LEADER.shareWeight, marginWeight: NPC_PARAMS.DIGITAL_OPTIMIZER.marginWeight,
    lowPriceWeight: NPC_PARAMS.DIGITAL_OPTIMIZER.lowPriceWeight, tau: NPC_PARAMS.COST_LEADER.tau,
    paybackWeeks: NPC_PARAMS.COST_LEADER.paybackWeeks },
} satisfies Partial<Record<NpcProfile, NpcParameters>>

export function npcParams(profile: NpcProfile): NpcParameters {
  switch (profile) {
    case 'COST_LEADER': case 'COVERAGE_BUILDER': case 'DIGITAL_OPTIMIZER': return NPC_PARAMS[profile]
    default: return BETA_NPC_PARAMS[profile]
  }
}

// All bounds are subsets of utility-v1's price/cover grid; no new economic constants.
export function profilePolicy(profile: NpcProfile): UtilityPolicy {
  const prices = [9500, 9750, 10000, 10250, 10500, 10750, 11000]
  switch (profile) {
    case 'LEAN_OPERATOR': return { prices, covers: [7] }
    case 'SERVICE_CHAMPION': return { prices, covers: [14, 21] }
    case 'BRAND_BUILDER': return { prices: prices.filter(price => price >= 10000), covers: [10, 14] }
    case 'BALANCED': return { prices, covers: [10, 14] }
    default: return { prices, covers: [7, 10, 14, 21] }
  }
}

export const utilityV2: NpcModel = {
  id: 'utility-v2',
  // Unlocked setup choices are not public, even though the orchestrator knows them.
  pickSetup: (state, companyId, content, rng) => pickUtilitySetup(state, companyId, content, rng, undefined, npcParams),
  decide: (state, companyId, content, rng, config, profileOverride) =>
    decideUtilityCommands(state, companyId, content, rng, config, profileOverride, npcParams, profilePolicy),
}
