import { expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, fixtureMatchConfig } from '@tc/contracts'
import { decideNpcCommands, pickNpcSetup } from '../src/npc/index.ts'
import { createRng } from '../src/rng/index.ts'

// Captured before utility-v3 was registered; includes RNG continuation, not just equivalent command semantics.
it('ERROR utility-v2 bytes remain unchanged after v3 registration seed=7 week=2', () => {
  const state = structuredClone(fixtureInventoryCase.state)
  const companyId = fixtureInventoryCase.companyId
  state.round = 2
  state.companies[0]!.profile = 'DIGITAL_OPTIMIZER'
  state.inventoryLots = []
  state.companyHistory = { [companyId]: [{ round: 1, priceIndexBps: 10000, packsSold: 1000, revenueVnd: 10_000_000, stockoutDays: 0 }] }
  state.recentSales = [{ day: 7, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: companyId, qty: 1000 }]
  const rng = createRng(7)
  const commands = decideNpcCommands(state, companyId, fixtureContentMini, rng, 'utility-v2', fixtureMatchConfig)
  const setup = pickNpcSetup(state, companyId, fixtureContentMini, rng, 'utility-v2', new Map([['industrial|C07', 2]]))
  expect(JSON.stringify({ commands, setup, nextDraw: rng.nextU32() })).toMatchInlineSnapshot(`"{"commands":[{"type":"SET_PRICE_INDEX","indexBps":9500},{"type":"SET_GT_DELIVERY_LIMIT","clusterId":"factory_gate","skuId":"noodle_cup","maxPacksPerDay":60},{"type":"PLACE_PO","supplierId":"noodle_supplier","skuId":"noodle_cup","qty":1060}],"setup":{"regionId":"industrial","categoryId":"C07"},"nextDraw":4195786334}"`)
})
