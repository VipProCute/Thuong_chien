import { expect, it, vi } from 'vitest'
import { ContentSchema, MatchStateSchema, WeeklyReportSchema, fixtureContentMini, fixtureMatchConfig } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek } from '../src/round.ts'
import type { MarketModel } from '../src/market/types.ts'
import { seedFor } from '../src/rng/index.ts'

vi.mock('../src/rng/index.ts', { spy: true })

function setup(npcModel?: string) {
  const content = ContentSchema.parse({ ...fixtureContentMini, scoringTargets: anPhuBeta.scoringTargets,
    channels: { ...anPhuBeta.channels, onlineSkuEligibility: [], retailSites: [
      { id: 'site', name: 'Shop', regionId: 'industrial', clusterId: 'factory_gate', position: { x: 100, y: 200 },
        shelfCapacityPacks: 100, dailyServiceCapacityPacks: 100, permittedHandling: ['ambient'],
        openingCostVnd: 0, weeklyRentVnd: 0, weeklyFixedCashCostVnd: 0, buildDays: 7 },
    ] } })
  const config = { ...fixtureMatchConfig, marketModel: 'test-stockout', stateRules: 'v2' as const,
    ...(npcModel === undefined ? {} : { npcModel }) }
  const initial = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  initial.gtOrders = []
  const quiet: MarketModel = { id: config.marketModel, claims: { priceMonotone: false }, outletReorderDay: () => [],
    sellOutDay: input => ({ carry: input.carry, unmet: [], sales: [] }) }
  const state = makeResolveWeek({ [quiet.id]: quiet })(initial, [], config, content).state
  state.round = 2; state.phase = 'PREPARE'; state.phaseDeadline = 60_000
  return { content, config, state }
}

for (const npcModel of [undefined, 'utility-v3']) it.each([
  { name: 'unsold', sold: 0, saleDay: 8, capacity: 100, days: 0 },
  { name: 'partially sold', sold: 3, saleDay: 8, capacity: 100, days: 0 },
  { name: 'service-limited offer sold out but stock remains', sold: 3, saleDay: 8, capacity: 3, days: 0 },
  { name: 'exhausted on last day despite future stock', sold: 10, saleDay: 14, capacity: 100, days: 1 },
])(`ERROR owned-stockout $name npc=${npcModel} seed=1 week=2`, ({ sold, saleDay, capacity, days }) => {
  const { content, config, state } = setup(npcModel)
  content.channels!.retailSites[0].dailyServiceCapacityPacks = capacity
  const channels = state.channelsState!.companies[0]
  channels.retailSites = [{ siteId: 'site', companyId: 'player', status: 'OPEN', signedWeek: 1, activationWeek: 2,
    closedWeek: null, openingCostVnd: 0, weeklyRentVnd: 0, weeklyFixedCashCostVnd: 0 }]
  const warehouse = state.inventoryLots[0]
  warehouse.qty -= 15
  channels.ownedShelfLots = [
    { ...warehouse, id: 'owned-stock', qty: 10, owner: { kind: 'COMPANY', companyId: 'player' },
      location: { kind: 'OWNED_SHELF', companyId: 'player', siteId: 'site' }, supplierCompanyId: null },
    { ...warehouse, id: 'future-stock', qty: 5, receivedDay: 15, owner: { kind: 'COMPANY', companyId: 'player' },
      location: { kind: 'OWNED_SHELF', companyId: 'player', siteId: 'site' }, supplierCompanyId: null },
  ]
  const offers: number[] = []
  const model: MarketModel = { id: config.marketModel, claims: { priceMonotone: false }, outletReorderDay: () => [],
    sellOutDay: input => {
      const shelf = input.shelves.find(row => row.outletId === 'owned_site')!
      offers.push(shelf.qty)
      return { carry: input.carry, unmet: [], sales: input.day === saleDay && sold > 0 ? [{
        outletId: shelf.outletId, clusterId: 'factory_gate', skuId: shelf.skuId, supplierCompanyId: shelf.supplierCompanyId,
        qty: sold, shelfValueVnd: sold * shelf.shelfPriceVnd,
      }] : [] }
    } }
  const resolve = makeResolveWeek({ [model.id]: model })
  const result = resolve(state, [], config, content)
  expect(offers).toHaveLength(7)
  expect(offers[0]).toBe(Math.min(10, capacity))
  expect(WeeklyReportSchema.parse(result.report).ownStockoutDays).toBe(days)
  if (npcModel) expect(result.state.companyHistory!.player.at(-1)).toMatchObject({ stockoutDays: days, packsSold: sold })
  else expect(result.state).not.toHaveProperty('companyHistory')
  const remaining = result.state.channelsState!.companies[0].ownedShelfLots
  expect(remaining.find(lot => lot.id === 'owned-stock')?.qty ?? 0).toBe(10 - sold)
  expect(remaining.find(lot => lot.id === 'future-stock')?.qty).toBe(5)
  expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state)
  expect(resolve(state, [], config, content).stateHash).toBe(result.stateHash)
  vi.mocked(seedFor).mockClear()
  expect(resolve(state, [], { ...config, rngSalt: 'j1' }, content)).toEqual(result)
  expect(vi.mocked(seedFor).mock.calls, 'ERROR rng-salt-owned-service seed=1 week=2').toEqual([
    [1, 'market:j1', 2], ...Array.from({ length: 7 }, (_, i) => [1, 'owned-service:site', i + 8]),
  ])
})

it.each([
  { name: 'unsold', sold: 0, saleDay: 8, days: 0 },
  { name: 'partially sold', sold: 3, saleDay: 8, days: 0 },
  { name: 'exhausted', sold: 10, saleDay: 8, days: 7 },
  { name: 'exhausted on last day', sold: 10, saleDay: 14, days: 1 },
])('ERROR owned-stockout GT-only $name retains residual-lot counting seed=1 week=2', ({ sold, saleDay, days }) => {
  const { content, config, state } = setup('utility-v3')
  const warehouse = state.inventoryLots[0]
  warehouse.qty -= 10
  state.inventoryLots.push({ ...warehouse, id: 'gt-stock', qty: 10,
    owner: { kind: 'OUTLET', outletId: 'gt_factory_01' }, location: { kind: 'SHELF', outletId: 'gt_factory_01' },
    supplierCompanyId: 'player' })
  const model: MarketModel = { id: config.marketModel, claims: { priceMonotone: false }, outletReorderDay: () => [],
    sellOutDay: input => ({ carry: input.carry, unmet: [], sales: input.day === saleDay && sold > 0
      ? input.shelves.map(shelf => ({ ...shelf, clusterId: 'factory_gate', qty: sold, shelfValueVnd: sold * shelf.shelfPriceVnd })) : [] }) }
  const result = makeResolveWeek({ [model.id]: model })(state, [], config, content)
  expect(result.report.ownStockoutDays).toBe(days)
  expect(result.state.companyHistory!.player.at(-1)).toMatchObject({ stockoutDays: days, packsSold: sold })
  expect(result.state.inventoryLots.find(lot => lot.id === 'gt-stock')?.qty ?? 0).toBe(10 - sold)
  expect(result.state.channelsState!.companies[0].retailSites).toEqual([])
})
