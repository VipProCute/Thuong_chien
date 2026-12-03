import { expect, it } from 'vitest'
import { ContentSchema, WeeklyReportSchema, fixtureContentMini, fixtureMatchConfig } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import type { MarketModel } from '../src/market/types.ts'

const seats = [{ id: 'a', name: 'A', profile: 'PLAYER' as const }, { id: 'b', name: 'B', profile: 'PLAYER' as const }]
const smallBeta = () => ContentSchema.parse({ ...fixtureContentMini, scoringTargets: anPhuBeta.scoringTargets })
function setup(content = smallBeta()) {
  const config = { ...fixtureMatchConfig, contentVersion: content.contentVersion, seed: 1,
    marketModel: 'test-owner', npcModel: 'utility-v3', stateRules: 'v2' as const }
  const state = startMatch(createInitialState(config, content, seats), seats.map(company => ({ companyId: company.id,
    regionId: 'industrial', categoryId: 'C07' })), content, 30_000)
  return { config, state }
}
const silent: MarketModel = { ...marketModels['logit-v3'], id: 'test-owner',
  sellOutDay: input => ({ sales: [], unmet: [], carry: input.carry }), outletReorderDay: () => [] }

it('ERROR fairness own shelf empties while rival meets demand and inverse matches real owner report seed=1 week=1', () => {
  const content = smallBeta()
  const { config, state } = setup(content)
  state.gtOrders = []
  // Two scopes exhaust on the same day: the statistic is a union of days, not a shelf count.
  for (const company of state.companies) for (const [index, outletId] of company.partnerOutletIds.slice(0, 2).entries()) {
    const warehouse = state.inventoryLots.find(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id)!
    warehouse.qty -= 10
    state.inventoryLots.push({ ...warehouse, id: `shelf_${company.id}_${index}`, qty: 10,
      owner: { kind: 'OUTLET', outletId }, location: { kind: 'SHELF', outletId }, supplierCompanyId: company.id })
  }
  const model: MarketModel = { ...silent, sellOutDay: input => ({ carry: input.carry,
    sales: input.shelves.filter(shelf => shelf.supplierCompanyId === 'a' && shelf.qty > 0
      || shelf.supplierCompanyId === 'b' && input.day === 1).map(shelf => {
      const qty = shelf.supplierCompanyId === 'a' ? shelf.qty : 1
      return { outletId: shelf.outletId, clusterId: 'factory_gate', skuId: shelf.skuId,
        supplierCompanyId: shelf.supplierCompanyId, qty, shelfValueVnd: qty * shelf.shelfPriceVnd }
    }),
    // Day 1 demand is fully served (including by the rival); thereafter demand is unmet despite B's full shelves.
    unmet: input.day > 1 ? [{ clusterId: 'factory_gate', skuId: 'noodle_cup', qty: 1, branch: 'LOST' }] : [],
  }) }
  const resolve = makeResolveWeek({ [model.id]: model })
  const result = resolve(state, [], config, content)
  const [a, b] = result.reports!.map(report => WeeklyReportSchema.parse(JSON.parse(JSON.stringify(report))))
  expect(a.ownStockoutDays).toBe(7)
  expect(b.ownStockoutDays).toBe(0)
  expect(a.clusterSku[0].stockoutDays).toBe(6)
  expect(b.clusterSku[0].stockoutDays).toBe(6)
  expect(b.clusterSku[0].shelfStock).toBe(18)
  for (const report of [a, b]) {
    expect(report.ownStockoutDays).toBe(result.state.companyHistory![report.companyId][0].stockoutDays)
    expect(report.competitors).toEqual(result.state.publicSignals.filter(row => row.companyId !== report.companyId))
    for (const rival of report.competitors) {
      expect(rival).not.toHaveProperty('ownStockoutDays')
      expect(rival).not.toHaveProperty('openingGtDay1')
    }
  }
  expect(a.openingGtDay1).toMatchObject({ deliveredPacks: 0, shelfBeforeSalesPacks: 20, shelfAfterSalesPacks: 0, demandFulfilledPacks: 20, marketLostDemand: [] })
  expect(b.openingGtDay1).toMatchObject({ shelfBeforeSalesPacks: 20, shelfAfterSalesPacks: 18, demandFulfilledPacks: 2 })
  const npc = structuredClone(state)
  npc.companies[0].profile = 'COST_LEADER'
  const npcResult = resolve(npc, [], config, content)
  expect(npcResult.state.companyHistory!.a[0].stockoutDays).toBe(a.ownStockoutDays)
  expect(npcResult.reports).toHaveLength(1)
  expect(npcResult.report).toEqual(b)
})

it('ERROR fairness Beta telemetry works without enabling engine NPC history seed=1 week=1', () => {
  const content = smallBeta()
  const { config, state } = setup(content)
  const { npcModel: _npcModel, ...withoutNpc } = config
  const result = makeResolveWeek({ [silent.id]: silent })(state, [], withoutNpc, content)
  expect(result.report.ownStockoutDays).toBe(0)
  expect(result.state).not.toHaveProperty('companyHistory')
})

it('ERROR fairness legacy reports omit owner telemetry even with NPC history seed=1 week=1', () => {
  const { config, state } = setup(fixtureContentMini)
  const result = makeResolveWeek({ [silent.id]: silent })(state, [], config, fixtureContentMini)
  expect(result.state.companyHistory!.a).toHaveLength(1)
  for (const report of result.reports!) {
    expect(report).not.toHaveProperty('ownStockoutDays')
    expect(report).not.toHaveProperty('openingGtDay1')
  }
})

it.each([undefined, 14])('ERROR opening GT owner snapshot with cover=%s uses real day-1 deliveries and sales seed=1 week=1', cover => {
  const content = smallBeta()
  if (cover !== undefined) content.openingGtCoverDays = cover
  content.roles = content.roles.map(role => role.role === 'warehouse' ? { ...role, dailyCapacity: 2 } : role)
  const { config, state } = setup(content)
  const observed = new Map<string, { before: number; sold: number }>()
  const model: MarketModel = { ...silent, sellOutDay: input => {
    const sales = input.shelves.filter(shelf => shelf.qty > 0).map(shelf => ({
      outletId: shelf.outletId, clusterId: 'factory_gate', skuId: shelf.skuId, supplierCompanyId: shelf.supplierCompanyId,
      qty: 1, shelfValueVnd: shelf.shelfPriceVnd,
    }))
    if (input.day === 1) for (const seat of seats) observed.set(seat.id, {
      before: input.shelves.filter(row => row.supplierCompanyId === seat.id).reduce((sum, row) => sum + row.qty, 0),
      sold: sales.filter(row => row.supplierCompanyId === seat.id).length,
    })
    return { sales, carry: input.carry, unmet: [
      { clusterId: 'factory_gate', skuId: 'noodle_cup', qty: 2, branch: 'LOST' },
      { clusterId: 'factory_gate', skuId: 'noodle_cup', qty: 3, branch: 'LOST' },
      { clusterId: 'factory_gate', skuId: 'noodle_cup', qty: 4, branch: 'DEFERRED' },
      { clusterId: 'elsewhere', skuId: 'noodle_cup', qty: 100, branch: 'LOST' },
    ] }
  } }
  const resolve = makeResolveWeek({ [model.id]: model })
  const result = resolve(state, [], config, content)
  for (const report of result.reports!) {
    const actual = observed.get(report.companyId)!
    expect(actual.before).toBe(cover === undefined ? 3 : 4)
    expect(WeeklyReportSchema.parse(report).openingGtDay1).toEqual({ deliveredPacks: actual.before,
      shelfBeforeSalesPacks: actual.before, shelfAfterSalesPacks: actual.before - actual.sold,
      demandFulfilledPacks: actual.sold, marketLostDemand: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', lostPacks: 5 }] })
  }
  expect(resolve(JSON.parse(JSON.stringify(state)), [], config, content)).toEqual(result)
  const week2 = resolve({ ...result.state, round: 2, phase: 'PREPARE', phaseDeadline: 30_000 }, [], config, content)
  expect(week2.report).not.toHaveProperty('openingGtDay1')
  expect(week2.report.ownStockoutDays).toBe(week2.state.companyHistory!.a[1].stockoutDays)
})
