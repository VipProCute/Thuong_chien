import { describe, expect, it } from 'vitest'
import { ContentSchema, MatchStateSchema, fixtureContentMini, fixtureMatchConfig, type Content, type MatchState } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { betaRisk } from '../../content/src/beta-risk.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { marketModels } from '../src/market/index.ts'
import { traceReorderMultipliers } from '../src/risk/intelligence.ts'
import { makeResolveWeek } from '../src/round.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { validateCommands } from '../src/validate.ts'
import { lcg, reorderInput, sale } from './market/fixtures.ts'

const config = { ...fixtureMatchConfig, seed: 11, stateRules: 'v2' as const }
const content = ContentSchema.parse({ ...fixtureContentMini, risk: betaRisk, tech: betaTech, traceTrustPenaltyBps: 2000 })
const seats = ['a', 'b', 'c'].map(id => ({ id, name: id.toUpperCase(), profile: 'PLAYER' as const }))
const settings = { disruptionEnabled: true, cyberEnabled: false, hazardsEnabled: false, peace: false }
function opening(source = content) {
  const state = startMatch(createInitialState(config, source, seats, { settings }), seats.map(seat => ({
    companyId: seat.id, regionId: 'industrial', categoryId: 'C07',
  })), source, 30000)
  state.gtOrders = []
  const gear = state.techState!.companies.find(row => row.companyId === 'b')!
  const product = betaTech.products.find(row => row.familyId === 'soc_siem')!
  const base = betaTech.families.find(row => row.id === 'soc_siem')!.basePriceVnd
  gear.products = [{ productId: product.id, familyId: product.familyId, vendorId: product.vendorId, stars: 2,
    purchasePaymentsVnd: [base, base * 2], equipped: true, lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }]
  const paid = base * 3
  state.companies[1].cash -= paid
  const balances = state.ledgerBalances[1].balances
  balances.cash -= paid; balances.tech_asset = paid
  return state
}
function ready(input: MatchState, round: number): MatchState {
  const state = structuredClone(input)
  state.round = round; state.phase = 'PREPARE'; state.phaseDeadline = 30000
  state.techState!.companies.forEach(row => { row.shop.week = round })
  return state
}
function history() {
  const state = opening().riskState!
  state.cardResolutions = [{ id: 'trace', round: 8, attackerCompanyId: 'a', targetCompanyId: 'b', cardId: 'malware',
    outcome: 'SUCCEEDED', chargedVnd: 8_000_000, refundedVnd: 0, traced: true }]
  return state
}

describe('T326 A06 dealer trust', () => {
  it('ERROR optional content validates basis points and leaves legacy content absent seed=11 week=9', () => {
    expect(anPhuBeta.traceTrustPenaltyBps).toBe(2000)
    expect(ContentSchema.parse(fixtureContentMini)).not.toHaveProperty('traceTrustPenaltyBps')
    for (const value of [-1, 0.5, 10001, NaN, Infinity, '2000', null]) {
      expect(ContentSchema.safeParse({ ...content, traceTrustPenaltyBps: value }).success).toBe(false)
    }
    for (const value of [0, 2000, 10000]) {
      expect(ContentSchema.parse({ ...content, traceTrustPenaltyBps: value }).traceTrustPenaltyBps).toBe(value)
    }
  })

  it('ERROR derive only successful traced attacker weeks plus1 plus2 without changing state seed=11 week=9', () => {
    const state = history(), before = JSON.stringify(state)
    expect([8, 9, 10, 11].map(round => traceReorderMultipliers(state, round, content)))
      .toEqual([{}, { a: 8000 }, { a: 8000 }, {}])
    expect(JSON.stringify(state)).toBe(before)
    expect(traceReorderMultipliers(JSON.parse(before), 10, content)).toEqual({ a: 8000 })
    for (const play of [
      { ...state.cardResolutions[0], traced: false },
      { ...state.cardResolutions[0], outcome: 'FAILED' as const },
      { ...state.cardResolutions[0], outcome: 'REFUNDED' as const, refundedVnd: 8_000_000, traced: false },
    ]) expect(traceReorderMultipliers({ ...state, cardResolutions: [play] }, 9, content)).toEqual({})
    expect(traceReorderMultipliers(undefined, 9, content)).toBeUndefined()
    expect(traceReorderMultipliers(state, 9, fixtureContentMini)).toBeUndefined()
    expect(traceReorderMultipliers(state, 9, { ...content, traceTrustPenaltyBps: undefined })).toBeUndefined()
    expect(traceReorderMultipliers(state, 9, { ...content, traceTrustPenaltyBps: 0 })).toBeUndefined()
    expect(traceReorderMultipliers(state, 9, { ...content, traceTrustPenaltyBps: 10000 })).toEqual({ a: 0 })
  })

  it.each(['logit-v1', 'logit-v2', 'logit-v3'])('ERROR %s reorders drop exactly 20 percent without benefiting rivals seed=11 week=9', id => {
    const hook = marketModels[id].outletReorderDay
    const input = reorderInput({ day: 63, recentSales: [sale(105)] })
    input.offers = ['a', 'b', 'c'].map(companyId => ({ ...input.offers[0], companyId }))
    const before = JSON.stringify(input)
    const baseline = hook({ ...input, rng: lcg(11) })
    expect(baseline.map(row => row.qty)).toEqual([70, 70, 70])
    for (const week of [8, 9, 10, 11]) {
      const result = hook({ ...input, rng: lcg(11), reorderMultiplierBps: traceReorderMultipliers(history(), week, content) })
      expect(result, `ERROR A06 factor seed=11 week=${week}`).toEqual(baseline.map(row => row.companyId === 'a'
        ? { ...row, qty: week === 9 || week === 10 ? 56 : 70 } : row))
    }
    expect(hook({ ...input, rng: lcg(11), reorderMultiplierBps: { a: 0 } })).toEqual(baseline.slice(1))
    expect(hook({ ...input, rng: lcg(11), reorderMultiplierBps: { a: 10000 } })).toEqual(baseline)
    expect(JSON.stringify(input)).toBe(before)
  })

  it.each(['logit-v1', 'logit-v2', 'logit-v3'])('ERROR %s household choice and RNG ignore dealer trust content seed=11 week=9', id => {
    const hook = marketModels[id].sellOutDay
    const shelves = ['a', 'b', 'c'].map(supplierCompanyId => ({ outletId: 'gt_factory_01', skuId: 'noodle_cup',
      supplierCompanyId, qty: 100, shelfPriceVnd: 12000 }))
    const legacy = { ...content }
    delete legacy.traceTrustPenaltyBps
    const rng = lcg(11), legacyRng = lcg(11)
    const actual = hook({ day: 57, content, shelves, carry: {}, rng })
    expect(actual).toEqual(hook({ day: 57, content: legacy, shelves, carry: {}, rng: legacyRng }))
    expect(actual.sales.length).toBeGreaterThan(0)
    expect(rng.nextU32()).toBe(legacyRng.nextU32())
  })

  it('ERROR reorder floors whole packs after shared credit caps with no refill seed=11 week=9', () => {
    const input = reorderInput({ recentSales: [sale(4)] })
    input.content.outlets[0].creditLimitVnd = 50_000
    const hook = marketModels['logit-v3'].outletReorderDay
    expect(hook({ ...input, reorderMultiplierBps: { company_a: 8000 } })[0].qty).toBe(4)
    expect(hook(reorderInput({ recentSales: [], reorderMultiplierBps: { company_a: 8000 } }))).toEqual([])
    for (const value of [-1, 0.5, 10001, NaN, Infinity]) {
      expect(() => hook({ ...input, reorderMultiplierBps: { company_a: value } })).toThrow()
    }
  })

  it('ERROR real SOC2 trace reaches GT only weeks plus1 plus2 and JSON resumes identically seed=11 week=8', () => {
    let expected: Record<string, number> = {}
    let calls = 0
    const resolve = makeResolveWeek({ 'logit-v1': { ...marketModels['logit-v1'],
      outletReorderDay: input => {
        expect(input.reorderMultiplierBps, `ERROR A06 reorder seam seed=11 week=${Math.ceil(input.day / 7)}`).toEqual(expected)
        calls++
        return marketModels['logit-v1'].outletReorderDay(input)
      },
      sellOutDay: input => {
        expect(input).not.toHaveProperty('reorderMultiplierBps')
        return marketModels['logit-v1'].sellOutDay(input)
      },
    } })
    let state = opening()
    for (const round of [8, 9, 10, 11]) {
      expected = round === 9 || round === 10 ? { a: 8000 } : {}
      const prepare = ready(state, round)
      const commands = round === 8 ? validateCommands(prepare, 'a', [
        { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'b' },
      ], content, config) : { accepted: [], rejected: [] }
      expect(commands.rejected, `ERROR A06 draft seed=11 week=${round}`).toEqual([])
      const locked = { ...prepare, phase: 'LOCKED' as const, phaseDeadline: null }
      const before = JSON.stringify(locked)
      const live = resolve(locked, commands.accepted, config, content)
      expect(resolve(MatchStateSchema.parse(JSON.parse(before)), commands.accepted, config, content),
        `ERROR A06 resume seed=11 week=${round}`).toEqual(live)
      expect(JSON.stringify(locked)).toBe(before)
      state = MatchStateSchema.parse(JSON.parse(JSON.stringify(live.state)))
      expect(state.riskState!.cardResolutions[0]).toMatchObject({ traced: true, outcome: 'SUCCEEDED', attackerCompanyId: 'a' })
    }
    expect(calls).toBe(56)
  })

  it('ERROR absent content keeps round seam and hashes identical to disabled penalty seed=11 week=9', () => {
    const legacy: Content = { ...content }
    delete legacy.traceTrustPenaltyBps
    const state = ready(opening(legacy), 9)
    state.riskState = { ...state.riskState!, cardResolutions: history().cardResolutions }
    const resolve = makeResolveWeek({ 'logit-v1': { ...marketModels['logit-v1'], outletReorderDay: input => {
      expect(input).not.toHaveProperty('reorderMultiplierBps')
      return marketModels['logit-v1'].outletReorderDay(input)
    } } })
    const original = resolve(state, [], config, ContentSchema.parse(legacy))
    expect(resolve(state, [], config, { ...legacy, traceTrustPenaltyBps: 0 })).toEqual(original)
    expect(resolve(JSON.parse(JSON.stringify(state)), [], config, legacy)).toEqual(original)
    const noRisk = { ...state, riskState: undefined }
    expect(resolve(noRisk, [], config, content)).toEqual(resolve(noRisk, [], config, legacy))
  })
})
