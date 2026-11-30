import { beforeAll, expect, it, vi } from 'vitest'
import * as sim from '@tc/sim-core'
import { ContentSchema, type Content, type MarketNews, type MatchState, type WeeklyReport } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { evaluate, informationArms, informationPlayer, newsPlan, runInformation, seat, sensitivityContent } from '../src/experiments/g4-information.ts'
import { playerCommands, runMatch, type MatchResult } from '../src/match.ts'

const content = loadContent('an-phu-m1')
const warning: MarketNews = { kind: 'WARNING', id: 'public_warning', name: 'Public warning', text: 'Demand up',
  ...{ regionIds: [seat.regionId], categoryIds: [seat.categoryId] }, weeksLeft: 0, demandDirection: 'UP' }
let match: MatchResult
beforeAll(() => { match = runMatch({ seed: 1, weeks: 4, content, events: 'on', player: informationPlayer(false) }) }, 60_000)

it('ERROR G4-determinism seed=1,2 week=1..4: paired events-on rows repeat exactly', () => {
  const first = runInformation([1, 2], content, 4)
  expect(runInformation([1, 2], content, 4)).toEqual(first)
  expect(new Set(first.map(row => row.arm))).toEqual(new Set(informationArms.map(arm => arm.id)))
  expect(first.filter(row => row.profile === 'PLAYER')).toHaveLength(6 * 2 * 4)
  expect(evaluate(first, 4).sensitivities).toHaveLength(4)
}, 120_000)

it('ERROR G4-baseline seed=1 week=1..4: ignore is exactly G2/G3 price100 cover14', () => {
  for (let index = 0; index < 4; index++) {
    const state = { ...match.states[index], round: index + 1 }
    expect(informationPlayer(false).policy!(state, content, match.reports[index - 1])).toEqual([
      ...(index === 0 ? [{ type: 'SET_PRICE_INDEX', indexBps: 10_000 }] : []),
      ...playerCommands(state, content, match.reports[index - 1], 14),
    ])
  }
})

it('ERROR G4-public-only seed=1 week=3: forbidden hidden data and schedule are never read', () => {
  const state = { ...match.states[2], round: 3 }
  const player = state.companies.find(company => company.profile === 'PLAYER')!
  // Only state fields represented in the real owner projection may be read by this policy/helper.
  const ownerFields = new Set(['round', 'companies', 'inventoryLots', 'purchaseOrders'])
  const ownerState = new Proxy({ ...state, companies: [player],
    inventoryLots: state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === player.id),
    purchaseOrders: state.purchaseOrders.filter(po => po.companyId === player.id),
  }, { get(target, key, receiver) {
    if (typeof key === 'string' && !ownerFields.has(key)) throw new Error(`ERROR G4-private-${key} seed=1 week=3`)
    return Reflect.get(target, key, receiver)
  } }) as MatchState
  const publicContent = new Proxy(content, { get(target, key, receiver) {
    if (['cohorts', 'market', 'events', 'eventRules', 'scenarioStarts', 'seasons', 'schedule', 'seed'].includes(String(key))) {
      throw new Error(`ERROR G4-hidden-${String(key)} seed=1 week=3`)
    }
    return Reflect.get(target, key, receiver)
  } }) as Content
  const previous: WeeklyReport = { ...match.reports[1], marketNews: [warning] }
  for (const item of [warning, { ...warning, kind: 'EVENT' as const, weeksLeft: 2 },
    { ...warning, kind: 'EVENT' as const, weeksLeft: 1, demandDirection: 'DOWN' as const },
    { ...warning, kind: 'SEASON' as const, weeksLeft: 3 }]) {
    expect(informationPlayer(true, () => [item]).policy!(ownerState, publicContent, previous))
      .toEqual(informationPlayer(true, () => [item]).policy!(state, content, previous))
  }
  expect(newsPlan([warning]).coverDays).toBe(15.75)
  expect(informationPlayer(true).policy!(state, content, { ...previous, companyId: 'another_company' }))
    .toEqual(informationPlayer(false).policy!(state, content, undefined))
  expect(informationPlayer(true).policy!(state, content, { ...previous, round: 1 }))
    .toEqual(informationPlayer(false).policy!(state, content, undefined))
})

it('ERROR G4-projection seed=1 week=3: policy reads only current public news, never the schedule', () => {
  const state = { ...match.states[2], round: 3 }
  const previous = { ...match.reports[1], marketNews: [{ ...warning, demandDirection: 'DOWN' as const }] }
  const observeNews = vi.fn((round: number) => {
    if (round !== state.round) throw new Error(`ERROR G4-future-news seed=1 week=${round}`)
    return [warning]
  })
  const schedule = vi.spyOn(sim, 'eventSchedule').mockImplementation(() => { throw new Error('ERROR G4-schedule seed=1 week=3') })
  try {
    expect(informationPlayer(true, observeNews).policy!(state, content, previous)).toEqual(
      informationPlayer(true).policy!(state, content, { ...previous, marketNews: [warning] }))
    expect(observeNews).toHaveBeenCalledExactlyOnceWith(3)
    observeNews.mockClear()
    informationPlayer(false, observeNews).policy!(state, content, previous)
    expect(observeNews).not.toHaveBeenCalled()
    expect(schedule).not.toHaveBeenCalled()
  } finally { schedule.mockRestore() }
})

it('ERROR G4-warning-orders seed=1 week=3: public targeted UP warning increases PO quantity on the same state', () => {
  const state = { ...match.states[2], round: 3 }
  const previous = { ...match.reports[1], marketNews: [warning] }
  const quantity = (reads: boolean) => informationPlayer(reads).policy!(state, content, previous)
    .reduce((sum, command) => sum + (command.type === 'PLACE_PO' ? command.qty : 0), 0)
  expect(quantity(true)).toBeGreaterThan(quantity(false))
  expect(informationPlayer(true).policy!(state, content, { ...previous, marketNews: [] }))
    .toEqual(informationPlayer(false).policy!(state, content, { ...previous, marketNews: [] }))
})

it('ERROR G4-cover seed=public week=3..4: partial warnings, full events, lead time, expiry and safety floor', () => {
  const event: MarketNews = { ...warning, kind: 'EVENT', weeksLeft: 2 }
  const baseline = { coverDays: 14, indexBps: 10_000 }
  for (const item of [
    { ...warning, regionIds: ['residential'] }, { ...warning, categoryIds: ['C01'] },
    { ...warning, demandDirection: 'MIXED' as const }, { ...warning, demandDirection: undefined },
    { ...warning, kind: 'SEASON' as const, weeksLeft: 1 },
    { ...warning, kind: 'SEASON' as const, weeksLeft: 2 }, { ...event, weeksLeft: 0 },
    { ...warning, kind: 'SEASON' as const, weeksLeft: 0 },
  ]) expect(newsPlan([item], seat, 5)).toEqual(baseline)
  expect(newsPlan([], seat, 5)).toEqual(baseline)
  expect(newsPlan([warning], seat, 5)).toEqual({ coverDays: 15.75, indexBps: 10_000 })
  expect(newsPlan([event], seat, 5)).toEqual({ coverDays: 21, indexBps: 10_500 })
  expect(newsPlan([{ ...event, kind: 'SEASON', weeksLeft: 3 }], seat, 5)).toEqual(newsPlan([event], seat, 5))
  expect(newsPlan([{ ...event, weeksLeft: 1 }], seat, 5)).toEqual({ coverDays: 16, indexBps: 10_500 })
  expect(newsPlan([event], seat, 14).coverDays).toBe(14)
  expect(newsPlan([{ ...event, demandDirection: 'DOWN' }], seat, 5)).toEqual({ coverDays: 14, indexBps: 9500 })
  expect(newsPlan([{ ...warning, demandDirection: 'DOWN' }], seat, 5)).toEqual(baseline)
  expect(newsPlan([warning, warning], seat, 5)).toEqual(newsPlan([warning], seat, 5))
  expect(newsPlan([event, event], seat, 5)).toEqual(newsPlan([event], seat, 5))
  expect(newsPlan([{ ...event, id: 'another_headline', name: 'Other name', text: 'Other text' }], seat, 5))
    .toEqual(newsPlan([event], seat, 5))
  expect(newsPlan([event, { ...event, demandDirection: 'DOWN' }], seat, 5)).toEqual(baseline)
})

it('ERROR G4-expiry seed=1 week=3: current expiry and aged report restore price and baseline orders', () => {
  const state = { ...match.states[2], round: 3 }
  const player = state.companies.find(company => company.profile === 'PLAYER')!
  state.companies = state.companies.map(company => company.id === player.id
    ? { ...company, policies: { ...company.policies, priceIndexBps: 10_500 } } : company)
  const event: MarketNews = { ...warning, kind: 'EVENT', weeksLeft: 1 }
  const previous = { ...match.reports[1], marketNews: [event] }
  const expected = [{ type: 'SET_PRICE_INDEX', indexBps: 10_000 }, ...playerCommands(state, content, previous, 14)]
  expect(informationPlayer(true).policy!(state, content, previous)).toEqual(expected)
  expect(informationPlayer(true, () => [{ ...event, weeksLeft: 0 }]).policy!(state, content, previous)).toEqual(expected)
  const season: MarketNews = { ...event, kind: 'SEASON', weeksLeft: 3 }
  expect(informationPlayer(true).policy!(state, content, { ...previous, marketNews: [season] })).toEqual(expected)
  const current = informationPlayer(true, () => [event]).policy!(state, content, previous)
  expect(current).not.toContainEqual({ type: 'SET_PRICE_INDEX', indexBps: 10_000 })
  // The selected supplier's slowest own SKU takes five days: only two surge days remain.
  expect(current).toEqual(playerCommands(state, content, previous, 16))
  const otherSeat = { ...state, companies: [{ ...player, regionId: 'residential' }] }
  expect(informationPlayer(true, () => [event]).policy!(otherSeat, content, previous))
    .toEqual(playerCommands(otherSeat, content, previous, 14))
})

it('ERROR G4-variants seed=static week=1..4: clone, scale effective beta overrides and demand only', () => {
  const original = structuredClone(content)
  for (const parameter of ['beta', 'demand'] as const) for (const factor of [0.8, 1.2]) {
    const variant = sensitivityContent(content, parameter, factor)
    expect(ContentSchema.safeParse(variant).success).toBe(true)
    for (const [index, cohort] of variant.cohorts.entries()) {
      const base = content.cohorts[index]
      for (const category of content.categories) {
        expect(cohort.count * cohort.weeklyEnvelopeVnd[category.id]).toBe(base.count * base.weeklyEnvelopeVnd[category.id])
        expect(cohort.count * cohort.weeklyDemandUnits[category.id]).toBe(
          base.count * base.weeklyDemandUnits[category.id] * (parameter === 'demand' ? factor : 1))
        const beta = cohort.priceSensitivityByCategoryBps?.[category.id] ?? cohort.priceSensitivityBps
        const reference = base.priceSensitivityByCategoryBps?.[category.id] ?? base.priceSensitivityBps
        expect(beta).toBe(parameter === 'beta' ? Math.round(reference * factor) : reference)
      }
    }
    expect(variant.regions.map(region => region.households)).toEqual(content.regions.map(region =>
      parameter === 'demand' ? region.households / 5 : region.households))
    expect({ ...variant, cohorts: content.cohorts, regions: content.regions }).toEqual(content)
  }
  expect(content).toEqual(original)
})

it('ERROR G4-scoring seed=1..20 week=1: strict wins, ties, fold decreases, zero shares and boundaries', () => {
  const rows = (wins: number, variantShare = 1000) => informationArms.flatMap(arm => Array.from({ length: 20 }, (_, index) => ({
    arm: arm.id, seed: index + 1, week: 1, companyId: 'player', profile: 'PLAYER', packsSold: 1,
    shelfValueVnd: 0, marketShareBps: arm.id === 'ignore' || arm.id === 'reads-news' ? 2000 : variantShare,
    revenueVnd: 0, profitVnd: arm.id === 'reads-news' && index < wins ? 1 : 0,
    cashVnd: 0, delivered: 0, stockoutDays: 0,
  })))
  expect(evaluate(rows(11), 1)).toMatchObject({ checks: [true, true], wins: 11, ties: 9 })
  expect(evaluate(rows(14), 1).checks[0]).toBe(true)
  expect(evaluate(rows(10), 1).checks[0]).toBe(false)
  expect(evaluate(rows(15), 1).checks[0]).toBe(false)
  expect(evaluate(rows(11, 999), 1).checks[1]).toBe(false)
  expect(evaluate(rows(11, 4000), 1).checks[1]).toBe(true)
  expect(evaluate(rows(11, 4001), 1).checks[1]).toBe(false)
  expect(evaluate(rows(11, 0), 1).checks[1]).toBe(false)
  expect(evaluate(rows(0, 0).map(row => ({ ...row, marketShareBps: 0 })), 1).checks[1]).toBe(true)
  expect(() => evaluate([], 1)).toThrow('ERROR G4-empty')
  expect(() => evaluate(rows(11).slice(1), 1)).toThrow('ERROR G4-missing-ignore seed=1 week=1..1')
})
