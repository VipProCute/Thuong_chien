import { describe, expect, test, vi } from 'vitest'
import { loadContent } from '../../content/src/index.ts'
import { ContentSchema, MatchStateSchema, fixtureContentMini, fixtureMatchConfig, isBalanced, type Command, type Content, type MatchState } from '@tc/contracts'
import { marketModels } from '../src/market/index.ts'
import { makeResolveWeek } from '../src/round.ts'
import { roundCommands } from '../src/run-round.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { operationsFromContent, validateCommands } from '../src/validate.ts'
import * as hrms from '../src/tech/hrms.ts'

const beta = loadContent('an-phu-beta')
const config = { ...fixtureMatchConfig, contentVersion: beta.contentVersion, seed: 19, stateRules: 'v2' as const }
const companyId = 'player'
const resolve = makeResolveWeek(marketModels)
function opening(content = beta) {
  let state = startMatch(createInitialState(config, content, [{ id: companyId, name: 'Player', profile: 'PLAYER' }]),
    [{ companyId, regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  for (let week = 1; week < 6; week++) {
    state = resolve({ ...state, round: week, phase: 'LOCKED', phaseDeadline: null }, [], config, content).state
  }
  state.round = 6
  state.phase = 'PREPARE'
  state.phaseDeadline = 30_000
  state.gtOrders = []
  const tech = state.techState!.companies[0]
  tech.shop.week = 6
  tech.everOwnedActiveFamilies = ['dms', 'hrms']
  tech.products = tech.everOwnedActiveFamilies.map(familyId => ({ familyId, vendorId: 'viettel', productId: `viettel_${familyId}`,
    stars: 3, equipped: true, purchasePaymentsVnd: [1, 2, 3].map(stars => content.tech!.families.find(row => row.id === familyId)!.basePriceVnd * stars),
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }))
  tech.shop.offers = tech.shop.offers.map(({ offerId, slot, generatedWeek, refreshIndex }) =>
    ({ offerId, slot, generatedWeek, refreshIndex, status: 'EMPTY', reason: 'INVALIDATED' }))
  const asset = tech.products.flatMap(row => row.purchasePaymentsVnd).reduce((sum, amount) => sum + amount, 0)
  state.ledgerBalances[0].balances.tech_asset = asset
  state.ledgerBalances[0].balances.equity -= asset
  return state
}
function play(state: MatchState, commands: Command[] = [], content = beta) {
  const ready = { ...state, phase: 'PREPARE' as const, phaseDeadline: 30_000 }
  const validation = validateCommands(ready, companyId, commands, content, config)
  expect(validation.rejected, `ERROR content-operations-draft seed=19 week=${state.round}`).toEqual([])
  expect(roundCommands(ready, config, content, commands)).toEqual(validation.accepted)
  const before = structuredClone(ready)
  const result = resolve({ ...ready, phase: 'LOCKED', phaseDeadline: null }, validation.accepted, config, content)
  expect(ready).toEqual(before)
  expect(result.ledger.every(isBalanced), `ERROR content-operations-balanced seed=19 week=${state.round}`).toBe(true)
  expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state)
  expect(result.ledger.filter(row => row.cause === 'hrms.weekly')).toHaveLength(1)
  expect(result.ledger.some(row => row.cause === 'Trả lương tuần')).toBe(false)
  expect(result.state.hrmsState!.companies[0].advanced!.lastSettledWeek).toBe(state.round)
  const wages = result.ledger.flatMap(row => row.lines).filter(row => row.account === 'wages').reduce((sum, row) => sum + row.debit, 0)
  const expected = result.state.hrmsState!.companies[0].groups.filter(row => row.payrollFromDay <= state.round * 7)
    .reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
  expect(wages, `ERROR content-operations-no-double-payroll seed=19 week=${state.round}`).toBe(expected)
  expect(result.state.ledgerBalances[0].balances.cash).toBe(result.state.companies[0].cash)
  return result
}
const next = (state: MatchState): MatchState => ({ ...state, round: state.round + 1, phase: 'PREPARE', phaseDeadline: 30_000 })

describe('T297 replayable content-backed operations', () => {
  test('ERROR beta-operations-no-host seed=19 week=6', () => {
    const state = opening()
    const expansion = beta.operations!.dms!.expansionTerms.find(row => row.regionId === 'residential')!
    const skuId = state.companies[0].policies.prices[0]?.skuId ?? beta.skus.find(row => row.categoryId === 'C07')!.id
    const exclusive = beta.operations!.dms!.exclusiveTerms.find(row => row.skuId === skuId && state.companies[0].partnerOutletIds.includes(row.outletId))!
    const expert = beta.operations!.hrms!.advancedContent.expertProfiles.find(row => row.role === 'sales')!
    const kpi = beta.operations!.hrms!.advancedContent.kpiPlans.find(row => row.role === 'sales')!
    const commands: Command[] = [
      { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: expansion.regionId, headcount: expansion.requiredSales }] },
      { type: 'EXPAND_OUTLETS', regionId: expansion.regionId, budgetVnd: expansion.costVnd },
      { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: exclusive.id, budgetVnd: exclusive.costVnd },
      { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: expert.id },
      { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: kpi.id },
    ]
    const settle = vi.spyOn(hrms, 'settleHrmsWeek')
    try {
      const first = play(state, commands)
      expect(settle).toHaveBeenCalledTimes(1)
      expect(first.state.dmsState!.companies[0].expansions).toMatchObject([{ id: expansion.id }])
      expect(first.state.dmsState!.companies[0].exclusives).toMatchObject([{ id: exclusive.id }])
      expect(first.state.hrmsState!.companies[0].groups.some(row => row.expertProfileId === expert.id)).toBe(true)
      expect(first.state.hrmsState!.companies[0].advanced!.policies).toMatchObject([{ kind: 'KPI', ruleId: kpi.id }])
      expect(resolve({ ...JSON.parse(JSON.stringify(state)), phase: 'LOCKED', phaseDeadline: null },
        roundCommands(state, config, beta, commands), config, beta)).toEqual(first)
      const second = play(next(first.state))
      expect(second.state.companies[0].partnerOutletIds).toEqual(expect.arrayContaining(expansion.outletIds))
      const third = play(next(second.state), [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 }])
      expect(third.state.hrmsState!.companies[0].groups.some(row => row.role === 'sales' && row.regionId === 'residential')).toBe(true)
    } finally {
      settle.mockRestore()
    }
  })

  test('ERROR content-operations-host-override seed=19 week=6', () => {
    const { operations: _operations, ...without } = beta
    const state = opening(ContentSchema.parse(without))
    const command: Command = { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: beta.operations!.hrms!.advancedContent.expertProfiles[0].id }
    expect(validateCommands(state, companyId, [command], beta, config).accepted).toHaveLength(1)
    expect(validateCommands(state, companyId, [command], beta, config, {}).rejected[0].reason).toContain('staffing rules')
    expect(roundCommands(state, config, beta, [command], undefined, {})).toEqual([])
    const result = makeResolveWeek(marketModels, {})({ ...state, phase: 'LOCKED', phaseDeadline: null }, [], config, beta)
    expect(result.ledger.some(row => row.cause === 'hrms.weekly')).toBe(false)
    expect(result.ledger.filter(row => row.cause === 'Trả lương tuần')).toHaveLength(1)
  })

  test('ERROR content-operations-absent-and-per-resolution-default seed=19 week=6', () => {
    expect(operationsFromContent(fixtureContentMini)).toBeUndefined()
    expect(operationsFromContent(loadContent('an-phu-m1'))).toBeUndefined()
    const { operations: _operations, ...without } = beta
    const legacy: Content = ContentSchema.parse(without)
    const state = opening(legacy)
    const commands: Command[] = [
      { type: 'EXPAND_OUTLETS', regionId: 'residential', budgetVnd: 10_000_000 },
      { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: beta.operations!.dms!.exclusiveTerms[0].id, budgetVnd: 10_000_000 },
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 },
      { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: beta.operations!.hrms!.advancedContent.expertProfiles[0].id },
      { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: beta.operations!.hrms!.advancedContent.kpiPlans[0].id },
    ]
    const checked = validateCommands(state, companyId, commands, legacy, config)
    expect(checked.accepted).toEqual([])
    expect(checked.rejected).toHaveLength(commands.length)
    // One resolver may serve different content versions; its defaults must not stick to the first match.
    play(opening())
    const result = resolve({ ...state, phase: 'LOCKED', phaseDeadline: null }, [], config, legacy)
    expect(result.ledger.some(row => row.cause === 'hrms.weekly')).toBe(false)
    expect(result.ledger.filter(row => row.cause === 'Trả lương tuần')).toHaveLength(1)
    expect(result.state.hrmsState!.companies[0].advanced).toBeUndefined()
  })
})
