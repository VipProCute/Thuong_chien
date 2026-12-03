import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, fixtureMatchConfig, type Command, type Content, type MatchState } from '@tc/contracts'
import { decideNpcCommands } from '../src/npc/index.ts'
import { estimateDemand, type NpcProfile } from '../src/npc/utility-v1.ts'
import { npcParams } from '../src/npc/utility-v2.ts'
import { createRng } from '../src/rng/index.ts'
import { validateCommands } from '../src/validate.ts'

const companyId = fixtureInventoryCase.companyId
const profiles: NpcProfile[] = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'SERVICE_CHAMPION', 'BRAND_BUILDER', 'LEAN_OPERATOR', 'BALANCED']
const config = { ...fixtureMatchConfig, npcModel: 'utility-v3', stateRules: 'v2' as const }
function fixture(life = 3, profile: NpcProfile = 'LEAN_OPERATOR') {
  const state = structuredClone(fixtureInventoryCase.state), content = structuredClone(fixtureContentMini)
  state.round = 2
  state.companies[0]!.profile = profile
  state.inventoryLots = []
  state.gtOrders = []
  state.recentSales = [{ day: 7, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: companyId, qty: 700 }]
  state.companyHistory = { [companyId]: [{ round: 1, priceIndexBps: 10000, packsSold: 700, revenueVnd: 7000000, stockoutDays: 0 }] }
  content.skus[0]!.expiryDays = life
  content.suppliers = [
    { id: 'cheap', name: 'Cheap', offers: [{ skuId: 'noodle_cup', leadTimeDays: 5, unitCostVnd: 7000, moq: 10 }] },
    { id: 'fast', name: 'Fast', offers: [{ skuId: 'noodle_cup', leadTimeDays: 0, unitCostVnd: 8000, moq: 10 }] },
  ]
  return { state, content }
}
function decide(state: MatchState, content: Content, seed = 7) {
  return decideNpcCommands(state, companyId, content, createRng(seed), config.npcModel, config)
}
const purchases = (commands: Command[]) => commands.filter(row => row.type === 'PLACE_PO')
function stock(state: MatchState, qty: number, expiryDay: number) {
  state.inventoryLots.push({ ...structuredClone(fixtureInventoryCase.state.inventoryLots[0]!), id: `stock_${state.inventoryLots.length}`, qty, expiryDay })
}
function pending(state: MatchState, qty: number, etaDay: number) {
  state.purchaseOrders.push({ id: 'pending', companyId, supplierId: 'cheap', skuId: 'noodle_cup', qty,
    unitCostVnd: 7000, placedDay: 0, etaDay, payableId: null })
}

function pinPrice(state: MatchState) {
  state.inventoryLots.push({ ...structuredClone(fixtureInventoryCase.state.inventoryLots[0]!), id: 'own_shelf', qty: 700000,
    owner: { kind: 'OUTLET', outletId: 'gt_factory_01' }, location: { kind: 'SHELF', outletId: 'gt_factory_01' }, supplierCompanyId: companyId })
}
function dailyForecast(state: MatchState, commands: Command[]) {
  const profile = state.companies[0]!.profile as NpcProfile
  const belief = estimateDemand(state.companyHistory![companyId]!, npcParams(profile).priorElasticity, 700)
  return belief.q0 * (commands.find(row => row.type === 'SET_PRICE_INDEX')!.indexBps / 10000) ** belief.elasticity / 7
}

describe('utility-v3 perishable supply', () => {
  it.each(profiles)('ERROR %s buys at most the remaining SKU life of forecast, without MOQ overshoot seed=7 week=2', profile => {
    for (const seed of [1, 7, 23]) {
      const { state, content } = fixture(3, profile)
      const before = structuredClone({ state, content })
      const commands = decide(state, content, seed), po = purchases(commands)[0]!
      expect(po.supplierId).toBe('fast')
      const daily = dailyForecast(state, commands)
      expect(po.qty).toBeGreaterThan(0)
      expect(po.qty).toBeLessThanOrEqual(Math.ceil(daily * 3))
      expect(po.qty % 10).toBe(0)
      expect(validateCommands(state, companyId, commands, content, config).rejected).toEqual([])
      expect(decide(state, content, seed)).toEqual(commands)
      expect({ state, content }).toEqual(before)
    }
  })

  it('ERROR fastest safe supply wins when the cheap lead exceeds life even if a middle offer is timely seed=7 week=2', () => {
    const { state, content } = fixture(3, 'BRAND_BUILDER')
    pinPrice(state)
    stock(state, 200, 20)
    content.suppliers.push({ id: 'middle', name: 'Middle', offers: [{ skuId: 'noodle_cup', leadTimeDays: 1, unitCostVnd: 7500, moq: 10 }] })
    expect(purchases(decide(state, content))[0]!.supplierId).toBe('fast')
    content.suppliers[0]!.offers[0]!.leadTimeDays = 1
    expect(purchases(decide(state, content))[0]!.supplierId).toBe('cheap')
  })

  it('ERROR a cheap MOQ that cannot sell within life yields to the fast offer seed=7 week=2', () => {
    const { state, content } = fixture(3, 'BRAND_BUILDER')
    pinPrice(state)
    stock(state, 200, 20)
    content.suppliers[0]!.offers[0]!.leadTimeDays = 0
    content.suppliers[0]!.offers[0]!.moq = 1000
    content.suppliers[1]!.offers[0]!.leadTimeDays = 1
    content.suppliers.push({ id: 'middle', name: 'Middle', offers: [{ skuId: 'noodle_cup', leadTimeDays: 2, unitCostVnd: 7500, moq: 10 }] })
    const commands = decide(state, content), po = purchases(commands)[0]!
    expect(po.supplierId).toBe('fast')
    expect(po.qty).toBeLessThanOrEqual(Math.ceil(dailyForecast(state, commands) * 2))
    expect(validateCommands(state, companyId, commands, content, config).rejected).toEqual([])
  })

  it('ERROR life equal to the original horizon stays on the unchanged policy seed=7 week=2', () => {
    const { state, content } = fixture(14)
    content.suppliers = [content.suppliers[1]!]
    const before = JSON.stringify(decide(state, content))
    content.skus[0]!.expiryDays = 365
    expect(JSON.stringify(decide(state, content))).toBe(before)
  })

  it('ERROR per-SKU caps share incoming space and cash across different shelf lives seed=7 week=2', () => {
    const { state, content } = fixture()
    content.skus.push({ ...content.skus[0]!, id: 'second', expiryDays: 7, pack: { label: 'two', standardUnits: 1, capacityUnits: 2 } })
    content.suppliers.forEach(row => row.offers.push({ ...row.offers[0]!, skuId: 'second' }))
    state.recentSales.push({ ...state.recentSales[0]!, skuId: 'second' })
    state.companyHistory![companyId]![0]!.packsSold = 1400
    state.companies[0]!.warehouseCapacityUnits = 800
    pending(state, 100, 30)
    const commands = decide(state, content), pos = purchases(commands)
    expect(pos).toHaveLength(2)
    expect(pos.reduce((sum, po) => sum + po.qty * content.skus.find(sku => sku.id === po.skuId)!.pack.capacityUnits, 0)).toBeLessThanOrEqual(700)
    for (const po of pos) {
      const sku = content.skus.find(row => row.id === po.skuId)!
      const lead = content.suppliers.find(row => row.id === po.supplierId)!.offers.find(row => row.skuId === po.skuId)!.leadTimeDays
      expect(po.qty).toBeLessThanOrEqual(Math.ceil(dailyForecast(state, commands) / 2 * Math.max(1, sku.expiryDays - lead)))
    }
    expect(validateCommands(state, companyId, commands, content, config).rejected).toEqual([])
  })

  it('ERROR lead deduction retains a one-day floor even when every offer is slower than life seed=7 week=2', () => {
    const { state, content } = fixture()
    content.suppliers = [content.suppliers[0]!]
    const commands = decide(state, content), po = purchases(commands)[0]!
    expect(po.supplierId).toBe('cheap')
    expect(po.qty).toBeLessThanOrEqual(Math.ceil(dailyForecast(state, commands)))
    expect(po.qty).toBeGreaterThan(0)
    content.suppliers[0]!.offers[0]!.leadTimeDays = 1
    const quicker = decide(state, content)
    expect(purchases(quicker)[0]!.qty).toBeLessThanOrEqual(Math.ceil(dailyForecast(state, quicker) * 2))
    expect(purchases(quicker)[0]!.qty).toBeGreaterThan(po.qty)
  })

  it('ERROR expired stock is ignored, expiry is inclusive and soon-expiring surplus cannot hide a shortage seed=7 week=2', () => {
    const { state, content } = fixture()
    pinPrice(state)
    const empty = purchases(decide(state, content))[0]!.qty
    stock(state, 10000, 7)
    expect(purchases(decide(state, content))[0]!.qty).toBe(empty)
    state.inventoryLots.at(-1)!.expiryDay = 8
    const firstDay = purchases(decide(state, content))[0]!.qty
    expect(firstDay).toBeLessThan(empty)
    expect(firstDay).toBeGreaterThanOrEqual(empty - Math.ceil(dailyForecast(state, decide(state, content))) - 10)
    state.inventoryLots.at(-1)!.expiryDay = 9
    expect(purchases(decide(state, content))[0]!.qty).toBeLessThan(firstDay)
    state.inventoryLots.at(-1)!.expiryDay = 20
    expect(purchases(decide(state, content))).toEqual([])
  })

  it('ERROR only fresh scheduled POs count and late arrivals do not erase bridge purchases seed=7 week=2', () => {
    const { state, content } = fixture()
    pinPrice(state)
    const empty = purchases(decide(state, content))[0]!.qty
    pending(state, 10000, 1)
    expect(purchases(decide(state, content))[0]!.qty).toBe(empty)
    state.purchaseOrders[0]!.etaDay = 8
    expect(purchases(decide(state, content))).toEqual([])
    state.purchaseOrders[0]!.etaDay = 9
    const bridge = purchases(decide(state, content))[0]!
    expect(bridge.supplierId).toBe('fast')
    expect(bridge.qty).toBeGreaterThan(0)
    expect(bridge.qty).toBeLessThan(empty)
    state.purchaseOrders[0]!.etaDay = 20
    expect(purchases(decide(state, content))[0]!.qty).toBe(empty)
  })

  it('ERROR lots sell first-expiring-first, regardless of storage order seed=7 week=2', () => {
    const { state, content } = fixture(3, 'BRAND_BUILDER')
    pinPrice(state)
    stock(state, 100, 20)
    stock(state, 200, 8)
    expect(purchases(decide(state, content))[0]!.qty).toBe(100)
    state.inventoryLots.reverse()
    expect(purchases(decide(state, content))[0]!.qty).toBe(100)
  })

  it('ERROR MOQ larger than the life cap skips the PO instead of rounding upward seed=7 week=2', () => {
    const { state, content } = fixture()
    content.suppliers.forEach(row => { row.offers[0]!.moq = 10000 })
    expect(purchases(decide(state, content))).toEqual([])
    content.suppliers.forEach(row => { row.offers[0]!.moq = 10 })
    state.companies[0]!.warehouseCapacityUnits = 25
    expect(purchases(decide(state, content))[0]!.qty).toBe(20)
    state.companies[0]!.warehouseCapacityUnits = 9
    expect(purchases(decide(state, content))).toEqual([])
    state.companies[0]!.warehouseCapacityUnits = 12000
    state.companies[0]!.cash = 0
    expect(purchases(decide(state, content))).toEqual([])
  })

  it('ERROR perishable commands use only public content and own stock/orders/history seed=7 week=2', () => {
    const { state, content } = fixture()
    const commands = decide(state, content)
    function forbid(object: object, keys: string[]) {
      for (const key of keys) Object.defineProperty(object, key, { enumerable: true, get: () => { throw new Error(`ERROR hidden ${key} seed=7 week=2`) } })
    }
    const rival = { ...state.companies[0]!, id: 'rival' }
    forbid(rival, ['cash', 'regionId', 'categoryId', 'partnerOutletIds', 'workforce', 'policies'])
    state.companies.push(rival)
    const lot = { ...fixtureInventoryCase.state.inventoryLots[0]!, owner: { kind: 'COMPANY' as const, companyId: 'rival' } }
    forbid(lot, ['qty', 'skuId', 'expiryDay', 'receivedDay'])
    state.inventoryLots.push(lot)
    const po = { id: 'rival_po', companyId: 'rival', supplierId: 'cheap', skuId: 'noodle_cup', qty: 100,
      unitCostVnd: 7000, placedDay: 0, etaDay: 20, payableId: null }
    forbid(po, ['qty', 'skuId', 'etaDay'])
    state.purchaseOrders.push(po)
    forbid(state.companyHistory!, ['rival'])
    forbid(state, ['marketCarry', 'marketMemory', 'scoring'])
    forbid(content, ['cohorts', 'market', 'onlineReach', 'events', 'eventRules'])
    expect(decide(state, content)).toEqual(commands)
  })

  it('ERROR 365-day command bytes match the pre-T312 policy for all profiles seed=7 week=2', () => {
    const bytes = profiles.flatMap(profile => [1, 7, 23].flatMap(seed => [0, 1, 2].map(scenario => {
      const { state, content } = fixture(365, profile)
      if (scenario) stock(state, scenario === 1 ? 600 : 300, 365)
      if (scenario === 2) pending(state, 2000, 20)
      return JSON.stringify(decide(state, content, seed))
    })))
    expect(createHash('sha256').update(bytes.join('\n')).digest('hex')).toBe('beb17f5403cf34f03a24bc858d171a9680e307ce4f91220b65db5b52c70b707c')
  })
})
