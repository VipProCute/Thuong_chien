import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, fixtureMatchConfig, type Content } from '@tc/contracts'
import { decideNpcCommands, pickNpcSetup } from '../src/npc/index.ts'
import { npcParams, profilePolicy } from '../src/npc/utility-v2.ts'
import { v3Profile } from '../src/npc/utility-v3.ts'
import type { NpcProfile } from '../src/npc/utility-v1.ts'
import { createRng } from '../src/rng/index.ts'

const profiles: NpcProfile[] = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'SERVICE_CHAMPION',
  'BRAND_BUILDER', 'LEAN_OPERATOR', 'BALANCED']
const companyId = fixtureInventoryCase.companyId
const config = { ...fixtureMatchConfig, npcModel: 'utility-v3' }
function stateFor(profile: NpcProfile) {
  const state = structuredClone(fixtureInventoryCase.state)
  state.round = 2
  state.companies[0]!.profile = profile
  state.inventoryLots = []
  state.gtOrders = []
  state.recentSales = [{ day: 7, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: companyId, qty: 70 }]
  state.companyHistory = { [companyId]: [{ round: 1, priceIndexBps: 10000, packsSold: 70, revenueVnd: 700000, stockoutDays: 0 }] }
  return state
}
function decisionBytes(profile: NpcProfile, content: Content, model = 'utility-v3', seed = 7) {
  const rng = createRng(seed)
  const commands = decideNpcCommands(stateFor(profile), companyId, content, rng, model, config)
  return JSON.stringify({ commands, nextDraw: rng.nextU32() })
}

describe('T363 v3 content tuning seam', () => {
  it.each(profiles)('ERROR absent/empty tuning preserves %s params and decision bytes seed=7 week=2', profile => {
    const params = { ...npcParams(profile) }, policy = profilePolicy(profile)
    if (profile === 'BRAND_BUILDER') {
      params.cashPenaltyWeight = npcParams('COVERAGE_BUILDER').cashPenaltyWeight
      params.safetyWeeks = npcParams('DIGITAL_OPTIMIZER').safetyWeeks
      params.carryingWeight = npcParams('COVERAGE_BUILDER').carryingWeight
    }
    if (profile === 'LEAN_OPERATOR') params.carryingWeight = npcParams('COVERAGE_BUILDER').carryingWeight
    const baseline = { params, policy: profile === 'LEAN_OPERATOR' ? { ...policy, covers: [7, 10] } : policy }
    expect(v3Profile(profile)).toEqual(baseline)
    for (const npcV3ProfileTuning of [{}, { [profile]: {} }, { [profile]: { tau: undefined, covers: undefined } }]) {
      expect(v3Profile(profile, npcV3ProfileTuning)).toEqual(baseline)
      expect(decisionBytes(profile, { ...fixtureContentMini, npcV3ProfileTuning }))
        .toBe(decisionBytes(profile, fixtureContentMini))
    }
  })

  it.each(profiles)('ERROR only named %s changes and overrides apply last seed=7 week=2', named => {
    const before = profiles.map(profile => structuredClone({ params: npcParams(profile), policy: profilePolicy(profile) }))
    const tuning: Content['npcV3ProfileTuning'] = { [named]: { carryingWeight: 0.25, cashPenaltyWeight: 2,
      safetyWeeks: 2, shareWeight: 100, lowPriceWeight: 1000, tau: 1, priorElasticity: -3,
      newsTrust: 0.5, warningCoverDays: 3, covers: [21] } }
    const unchanged = structuredClone(tuning)
    const { covers, ...weights } = tuning[named]!
    for (const profile of profiles) {
      const baseline = v3Profile(profile)
      expect(v3Profile(profile, tuning)).toEqual(profile === named
        ? { params: { ...baseline.params, ...weights }, policy: { ...baseline.policy, covers } } : baseline)
      if (profile !== named) expect(decisionBytes(profile, { ...fixtureContentMini, npcV3ProfileTuning: tuning }))
        .toBe(decisionBytes(profile, fixtureContentMini))
    }
    expect(profiles.map(profile => ({ params: npcParams(profile), policy: profilePolicy(profile) }))).toEqual(before)
    expect(tuning).toEqual(unchanged)
  })

  it('ERROR operational decisions consume named tuning deterministically seed=7 week=2', () => {
    const content: Content = { ...fixtureContentMini, npcV3ProfileTuning: { LEAN_OPERATOR: { covers: [21] } } }
    const bytes = decisionBytes('LEAN_OPERATOR', content)
    expect(bytes).not.toBe(decisionBytes('LEAN_OPERATOR', fixtureContentMini))
    expect(decisionBytes('LEAN_OPERATOR', content)).toBe(bytes)
    const commands = JSON.parse(bytes).commands as { type: string; qty?: number }[]
    const baseCommands = JSON.parse(decisionBytes('LEAN_OPERATOR', fixtureContentMini)).commands as { type: string; qty?: number }[]
    expect(commands.find(row => row.type === 'PLACE_PO')!.qty)
      .toBeGreaterThan(baseCommands.find(row => row.type === 'PLACE_PO')!.qty!)
  })

  it('ERROR tuning does not alter setup or historical model decisions seed=7 week=2', () => {
    const content: Content = { ...fixtureContentMini, npcV3ProfileTuning: { LEAN_OPERATOR: {
      shareWeight: 10000, safetyWeeks: 52, tau: 1, priorElasticity: -8, covers: [21] } } }
    for (const model of ['rules-v1', 'utility-v1', 'utility-v2']) {
      expect(decisionBytes('LEAN_OPERATOR', content, model)).toBe(decisionBytes('LEAN_OPERATOR', fixtureContentMini, model))
    }
    const setup = (value: Content) => {
      const rng = createRng(7)
      return { pick: pickNpcSetup(stateFor('LEAN_OPERATOR'), companyId, value, rng, 'utility-v3'), nextDraw: rng.nextU32() }
    }
    expect(setup(content)).toEqual(setup(fixtureContentMini))
  })
})
