import { describe, expect, it, vi } from 'vitest'
import {
  ContentSchema, OwnerMatchStateSchema, PublicContentSchema, fixtureBetaContent, fixtureBetaMatchState, fixtureMatchConfig,
  type Command, type Content, type MatchConfig, type MatchState,
} from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { npcModels } from '../src/npc/index.ts'
import { composeV3 } from '../src/npc/utility-v3-compose.ts'
import { freezeSnapshot } from '../src/immutable-validation.ts'
import { utilityV2, npcParams } from '../src/npc/utility-v2.ts'
import { createRng } from '../src/rng/index.ts'
import { roundCommands } from '../src/run-round.ts'
import { applyTechCommand, type TechContext } from '../src/tech/lifecycle.ts'
import { availableCash, validateCommands } from '../src/validate.ts'

const id = 'company_player'
const price: Command = { type: 'SET_PRICE_INDEX', indexBps: 10000 }
const po = (qty: number): Command => ({ type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty })
function fixture() {
  const state = structuredClone(fixtureBetaMatchState)
  const content = structuredClone(fixtureBetaContent)
  const config: MatchConfig = { ...fixtureMatchConfig, contentVersion: content.contentVersion,
    weeks: 52, npcModel: 'utility-v3-compose-fixture', stateRules: 'v2', events: 'off' }
  state.round = 2
  state.companies[0]!.profile = 'BALANCED'
  state.companies[0]!.cash = 100_000_000
  content.tech = structuredClone(betaTech)
  content.logisticsPerPackVnd = 100_000 // Synthetic observed freight makes the real TMS catalogue investment repay.
  content.skus[0]!.shelfPriceVnd = 400_000 // Channel margin must also cover that freight and its weekly fee.
  state.recentSales = [{ day: 7, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: id, qty: 1000 }]
  state.techState!.companies[0]!.shop = {
    week: 2, rerollsUsed: 3, lockedForWeek: null, focusProductId: null, focusMisses: 0,
    offers: [1, 2, 3, 4, 5].map(slot => slot === 2
      ? { offerId: 'tms_offer', slot, generatedWeek: 2, refreshIndex: 3, status: 'AVAILABLE' as const,
        productId: 'viettel_tms', targetStars: 1 as const, priceVnd: 20_000_000 }
      : { offerId: `empty_${slot}`, slot, generatedWeek: 2, refreshIndex: 3,
        status: 'EMPTY' as const, reason: 'NO_ELIGIBLE_PRODUCT' as const }),
  }
  state.channelsState!.companies[0] = { companyId: id, retailSites: [], onlineChannels: [],
    ownedShelfLots: [], onlineOrders: [], onlinePrices: [], channelMix: [] }
  for (const row of content.channels!.onlineChannels) {
    row.weeklyFixedVnd = 1_000_000
    if (row.kind === 'D2C') row.setupVnd = 20_000_000
    row.fulfilment = { packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnHandlingPerOrderVnd: 0,
      returnRateBps: 0, returnDelayDays: 1, newCustomerMarketingPerOrderVnd: 0, deliveryDays: 1 }
  }
  return { state, content, config }
}
const decide = ({ state, content, config }: ReturnType<typeof fixture>, commands: Command[] = [price]) =>
  composeV3(state, id, content, createRng(11), commands, config)
function registered(view: ReturnType<typeof fixture>, base: Command[]) {
  npcModels[view.config.npcModel!] = { ...utilityV2, id: view.config.npcModel!,
    decide: (state, companyId, content, rng, config, profile) => composeV3(state, companyId, content, rng, base, config, profile) }
  try { return roundCommands(view.state, view.config, view.content, []).map(row => row.command) }
  finally { delete npcModels[view.config.npcModel!] }
}
const hasBuy = (commands: Command[]) => commands.some(row => row.type === 'BUY_OFFER')
const hasOpen = (commands: Command[]) => commands.some(row => row.type === 'OPEN_ONLINE_CHANNEL')
function noSlices(view: ReturnType<typeof fixture>) {
  delete view.state.techState; delete view.state.channelsState; delete view.state.riskState; delete view.state.sectorState
}

describe('utility-v3 shared policy composition', () => {
  it('ERROR certified content parses once, owner parses per decision, mutable content never caches seed=11 week=2', () => {
    const view = fixture()
    delete view.state.techState
    const snapshot = freezeSnapshot(ContentSchema.parse(view.content))
    const contentRun = vi.spyOn(PublicContentSchema._zod, 'run')
    const ownerRun = vi.spyOn(OwnerMatchStateSchema._zod, 'run')
    try {
      const rng = createRng(11)
      const expected = composeV3(view.state, id, view.content, rng, [price], view.config)
      const nextDraw = rng.nextU32()
      contentRun.mockClear(); ownerRun.mockClear()
      for (let seat = 0; seat < 2; seat++) {
        const replayRng = createRng(11)
        expect(composeV3(view.state, id, snapshot, replayRng, [price], view.config)).toEqual(expected)
        expect(replayRng.nextU32()).toBe(nextDraw)
      }
      expect(contentRun).toHaveBeenCalledTimes(1)
      expect(ownerRun).toHaveBeenCalledTimes(2)
      composeV3(view.state, id, freezeSnapshot(ContentSchema.parse(view.content)), createRng(11), [price], view.config)
      expect(contentRun).toHaveBeenCalledTimes(2)
      contentRun.mockClear()
      expect(decide(view)).toEqual(expected)
      expect(decide(view)).toEqual(expected)
      expect(contentRun).toHaveBeenCalledTimes(2)
      Object.freeze(view.content)
      view.content.regions[0]!.weeklyRentVnd = -1
      expect(() => decide(view)).toThrow()
      view.state.phaseDeadline = null
      expect(() => composeV3(view.state, id, snapshot, createRng(11), [price], view.config))
        .toThrow('Only PREPARE has a server deadline')
    } finally { vi.restoreAllMocks() }
  })

  it('ERROR immutable public projection retains profitable tech composition and RNG seed=11 week=2', () => {
    const view = fixture()
    const rng = createRng(11), cachedRng = createRng(11)
    const expected = composeV3(view.state, id, view.content, rng, [price], view.config)
    expect(hasBuy(expected)).toBe(true)
    const snapshot = freezeSnapshot(ContentSchema.parse(view.content))
    expect(composeV3(view.state, id, snapshot, cachedRng, [price], view.config)).toEqual(expected)
    expect(cachedRng.nextU32()).toBe(rng.nextU32())
    expect(composeV3(view.state, id, snapshot, createRng(11), [price], view.config)).toEqual(expected)
  })

  it('ERROR public composer rejects mutated content and owner projections seed=11 week=2', () => {
    const view = fixture()
    delete view.state.techState
    decide(view)
    view.content.regions[0]!.weeklyRentVnd = -1
    expect(() => decide(view)).toThrow()
    view.content.regions[0]!.weeklyRentVnd = 0
    view.state.phaseDeadline = null
    expect(() => decide(view)).toThrow('Only PREPARE has a server deadline')
  })

  it('ERROR registered composition buys/equips profitable real TMS and opens a legal channel seed=11 week=2', () => {
    const view = fixture()
    const before = structuredClone(view)
    const commands = registered(view, [price, po(10)])
    expect(commands.slice(0, 2)).toEqual([price, po(10)])
    expect(commands).toContainEqual({ type: 'BUY_OFFER', offerId: 'tms_offer', equip: true })
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands.some(row => row.type === 'SET_CHANNEL_MIX' && row.marketplaceBps > 0)).toBe(true)
    expect(validateCommands(view.state, id, commands, view.content, view.config).rejected).toEqual([])
    const context: TechContext = { seed: view.config.seed, content: view.content.tech!, durationWeeks: 52,
      business: { company: view.state.companies[0]!, content: view.content } }
    const bought = applyTechCommand(context, view.state.techState!.companies[0]!,
      { type: 'BUY_OFFER', offerId: 'tms_offer', equip: true }, 100_000_000)
    expect(bought.cashVnd).toBe(80_000_000)
    expect(bought.company.products[0]).toMatchObject({ familyId: 'tms', equipped: true })
    expect(view).toEqual(before)
    expect(registered(view, [price, po(10)])).toEqual(commands)
  })

  it('ERROR production utility-v3 registry emits a profitable buy and channel through roundCommands seed=11 week=2', () => {
    const view = fixture()
    view.config.npcModel = 'utility-v3'
    view.content.skus[0]!.wholesalePriceVnd = 1_000_000
    view.content.skus[0]!.shelfPriceVnd = 1_200_000
    view.state.gtOrders[0]!.wholesalePriceVnd = 1_000_000
    const commands = roundCommands(view.state, view.config, view.content, []).map(row => row.command)
    expect(hasBuy(commands)).toBe(true)
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands.some(row => row.type === 'SET_PRICE_INDEX')).toBe(true)
    expect(commands.some(row => row.type === 'PLACE_PO')).toBe(true)
    expect(validateCommands(view.state, id, commands, view.content, view.config).rejected).toEqual([])
    expect(commands.length).toBeLessThanOrEqual(50)
  })

  it('ERROR exact star upgrade payments and fees share the base PO reservation seed=11 week=2', () => {
    const view = fixture()
    const context: TechContext = { seed: view.config.seed, content: view.content.tech!, durationWeeks: 52,
      business: { company: view.state.companies[0]!, content: view.content } }
    const bought = applyTechCommand(context, view.state.techState!.companies[0]!,
      { type: 'BUY_OFFER', offerId: 'tms_offer', equip: true }, 100_000_000)
    view.state.techState!.companies[0] = bought.company
    const slot = view.state.techState!.companies[0]!.shop.offers[1]!
    view.state.techState!.companies[0]!.shop.offers[1] = { ...slot, status: 'AVAILABLE',
      productId: 'viettel_tms', targetStars: 2, priceVnd: 40_000_000 }
    view.state.companies[0]!.cash = 60_000_000
    expect(hasBuy(decide(view, [price, po(2000)]))).toBe(false)
    expect(hasBuy(decide(view, [price]))).toBe(true)
  })

  it('ERROR tech arrears release only matching already-reserved AP and never charge twice seed=11 week=2', () => {
    const view = fixture()
    const context: TechContext = { seed: view.config.seed, content: view.content.tech!, durationWeeks: 52,
      business: { company: view.state.companies[0]!, content: view.content } }
    const bought = applyTechCommand(context, view.state.techState!.companies[0]!,
      { type: 'BUY_OFFER', offerId: 'tms_offer', equip: true }, 100_000_000)
    bought.company.products[0]!.arrears = [{ payableId: 'arrear', week: 1, outstandingVnd: 500_000 }]
    bought.company.products[0]!.suspendedFromWeek = 2
    bought.company.products[0]!.lastUpkeepWeek = 1
    view.state.techState!.companies[0] = bought.company
    view.state.companies[0]!.cash = 8_400_000
    view.state.payables = [{ id: 'arrear', companyId: id, supplierId: 'tech_upkeep', purchaseOrderId: 'arrear',
      amountVnd: 500_000, outstandingVnd: 500_000, dueDay: 14 }]
    const pay: Command = { type: 'PAY_TECH_ARREARS', productId: 'viettel_tms' }
    expect(decide(view, [pay])).toContainEqual(pay)
    view.state.payables = []
    view.state.companies[0]!.cash = 7_900_000
    expect(decide(view, [pay])).not.toContainEqual(pay)
  })

  it('ERROR due loan principal and accrued interest reserve cash before any PO seed=11 week=2', () => {
    const view = fixture(); noSlices(view)
    view.state.companies[0]!.cash = 30_000_000
    view.state.financeState!.companies[0]!.loans[0] = { id: 'due_loan', companyId: id, lenderId: 'bank',
      principalVnd: 10_000_000, outstandingPrincipalVnd: 10_000_000, outstandingInterestVnd: 0,
      rateBpsPerPeriod: 100, periodDays: 7, openedDay: 0, dueDay: 14, lastAccruedDay: 0, interestRemainder: 0 }
    expect(decide(view, [po(2000)])).toEqual([])
    expect(decide(view, [po(1000)])).toEqual([po(1000)])
  })

  it('ERROR T372 internal customer memory does not leak into owner policy input seed=11 week=2', () => {
    const view = fixture()
    const expected = decide(view)
    view.state.channelsState!.companies[0]!.onlineCustomerKeys = ['D2C:factory_households']
    expect(decide(view)).toEqual(expected)
  })

  it('ERROR channel pricing follows the current operational index seed=11 week=2', () => {
    const view = fixture()
    const commands = decide(view, [{ type: 'SET_PRICE_INDEX', indexBps: 11000 }])
    expect(commands).toContainEqual({ type: 'SET_ONLINE_PRICE', skuId: 'noodle_cup', kind: 'MARKETPLACE', priceVnd: 440_000 })
  })

  it('ERROR money overflow in owner ROI is rejected, never rounded into a legal estimate seed=11 week=2', () => {
    const view = fixture()
    view.state.recentSales[0]!.qty = Number.MAX_SAFE_INTEGER
    expect(() => decide(view)).toThrow()
  })

  it('ERROR registered cash contention keeps operations and tech ahead of a channel seed=11 week=2', () => {
    const view = fixture()
    view.state.companies[0]!.cash = 60_000_000
    const commands = registered(view, [price, po(4000)])
    expect(commands).toContainEqual(po(4000))
    expect(hasBuy(commands)).toBe(true)
    expect(hasOpen(commands)).toBe(false)
    const remaining = availableCash(view.state, view.state.companies[0]!) - 1_000_000n - 28_000_000n - 20_000_000n - 500_000n
    expect(remaining).toBeGreaterThanOrEqual(0n)
    expect(validateCommands(view.state, id, commands, view.content, view.config).rejected).toEqual([])
  })

  it('ERROR base POs reserve due AP, due/future POs, wages and rent cumulatively seed=11 week=2', () => {
    const view = fixture(); noSlices(view)
    view.content.logisticsPerPackVnd = 300
    view.state.companies[0]!.cash = 50_000_000
    view.state.payables = [{ id: 'ap', companyId: id, supplierId: 'noodle_supplier', purchaseOrderId: 'settled_po',
      amountVnd: 5_000_000, outstandingVnd: 5_000_000, dueDay: 14 }]
    view.state.purchaseOrders = [14, 20].map((etaDay, index) => ({ id: `pending_${index}`, companyId: id,
      supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 1000, unitCostVnd: 7000,
      placedDay: 7, etaDay, payableId: null }))
    const commands = decide(view, [price, po(2000), po(2000)])
    expect(commands).toEqual([price, po(2000)])
    expect(availableCash(view.state, view.state.companies[0]!) - 1_000_000n - 7_000_000n - 14_000_000n).toBe(9_600_000n)
    // The human validator alone would accept both: the extra future-PO/rent reservation is essential.
    expect(validateCommands(view.state, id, [po(2000), po(2000)], view.content, view.config).rejected).toEqual([])
  })

  it('ERROR current/future credit terms cannot release the operational PO reserve seed=11 week=2', () => {
    const view = fixture(); noSlices(view)
    view.state.companies[0]!.cash = 20_000_000
    view.state.purchaseOrders = [{ id: 'credit_pending', companyId: id, supplierId: 'noodle_supplier', skuId: 'noodle_cup',
      qty: 1500, unitCostVnd: 7000, placedDay: 7, etaDay: 14, payableId: null }]
    view.state.financeState!.companies[0]!.supplierCredits = [{ purchaseOrderId: 'credit_pending', paymentTermDays: 14 }]
    expect(decide(view, [po(1000)])).toEqual([])
  })

  it('ERROR late PO and rent obligations exclude otherwise affordable technology seed=11 week=2', () => {
    const view = fixture()
    view.state.companies[0]!.cash = 40_000_000
    view.state.purchaseOrders = [{ id: 'late', companyId: id, supplierId: 'noodle_supplier', skuId: 'noodle_cup',
      qty: 2000, unitCostVnd: 7000, placedDay: 7, etaDay: 28, payableId: null }]
    expect(hasBuy(decide(view))).toBe(false)
  })

  it('ERROR hires reserve the existing profile payback wage window seed=11 week=2', () => {
    const view = fixture(); noSlices(view)
    view.state.companies[0]!.cash = 20_000_000
    const hire: Command = { type: 'HIRE', role: 'warehouse', count: 1 }
    expect(decide(view, [hire, po(1000)])).toEqual([hire])
    expect(npcParams('BALANCED').paybackWeeks).toBe(5)
  })

  it('ERROR opening channel fixed costs share the budget with base POs seed=11 week=2', () => {
    const view = fixture()
    delete view.state.techState
    view.state.companies[0]!.cash = 12_000_000
    view.state.channelsState!.companies[0]!.onlineChannels = [{ companyId: id, kind: 'MARKETPLACE', status: 'OPEN',
      openedWeek: 1, activationWeek: 1, closedWeek: null }]
    expect(decide(view, [po(600)])).not.toContainEqual(po(600))
  })

  it('ERROR insufficient shared reservation drops unsupported spenders without poisoning later base commands seed=11 week=2', () => {
    const view = fixture(); noSlices(view)
    expect(decide(view, [{ type: 'BORROW_LOAN', offerId: 'bank_loan', principalVnd: 1_000_000 },
      { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 1000 }, price])).toEqual([price])
  })

  it('ERROR 50-command draft cap applies before and across all composed policies seed=11 week=2', () => {
    const view = fixture()
    const base = Array.from({ length: 55 }, () => ({ ...price }))
    const commands = decide(view, base)
    expect(commands).toHaveLength(50)
    expect(commands).toEqual(base.slice(0, 50))
    expect(validateCommands(view.state, id, commands, view.content, view.config).rejected).toEqual([])
  })

  it.each(['content', 'state'] as const)('ERROR missing %s slices preserve legal operations seed=11 week=2', missing => {
    const view = fixture()
    if (missing === 'state') noSlices(view)
    else { delete view.content.tech; delete view.content.channels; delete view.content.risk; delete view.content.sector }
    expect(decide(view, [price, po(10)])).toEqual([price, po(10)])
  })

  it('ERROR missing config skips seeded tech but retains ordinary legal composition seed=11 week=2', () => {
    const view = fixture()
    const commands = composeV3(view.state, id, view.content, createRng(11), [price])
    expect(hasBuy(commands)).toBe(false)
    expect(hasOpen(commands)).toBe(true)
  })

  it('ERROR tech ROI never prices nonexistent process losses or admin savings seed=11 week=2', () => {
    const view = fixture()
    view.content.logisticsPerPackVnd = 300
    view.state.recentSales = []
    expect(hasBuy(decide(view))).toBe(false)
    const offer = view.state.techState!.companies[0]!.shop.offers[1]!
    if (offer.status === 'AVAILABLE') offer.productId = 'viettel_wms'
    expect(hasBuy(decide(view))).toBe(false)
  })

  it('ERROR owner stocked bottleneck gives WMS a real picking contribution estimate seed=11 week=2', () => {
    const view = fixture()
    view.content.logisticsPerPackVnd = 300
    view.state.recentSales = []
    view.content.skus[0]!.wholesalePriceVnd = 1_000_000
    view.state.gtOrders[0]!.qty = 30_000
    view.state.gtOrders[0]!.remainingQty = 30_000
    view.state.gtOrders[0]!.wholesalePriceVnd = 1_000_000
    view.state.inventoryLots[0]!.qty = 30_000
    view.state.companies[0]!.warehouseCapacityUnits = 30_000
    const offer = view.state.techState!.companies[0]!.shop.offers[1]!
    if (offer.status === 'AVAILABLE') offer.productId = 'viettel_wms'
    expect(hasBuy(decide(view))).toBe(true)
    view.state.companies[0]!.workforce = view.state.companies[0]!.workforce.filter(row => row.role !== 'sales')
    expect(hasBuy(decide(view))).toBe(false)
    view.state.companies[0]!.workforce.push({ role: 'sales', headcount: 2, weeklyWageVnd: 1_500_000, effectiveDay: 0 })
    view.state.inventoryLots[0]!.expiryDay = 7
    expect(hasBuy(decide(view))).toBe(false)
  })

  it('ERROR risk/sector remain fail-closed at the actual shared human validator seed=11 week=2', () => {
    const view = fixture()
    const blocked: Command[] = [{ type: 'SET_INVENTORY_INSURANCE', enabled: true },
      { type: 'SWITCH_SECTOR', targetCategoryId: 'C01' }]
    expect(validateCommands(view.state, id, blocked, view.content, view.config).rejected).toHaveLength(2)
    expect(decide(view, [price, ...blocked]).some(row => row.type === 'SET_INVENTORY_INSURANCE'
      || row.type === 'PLAY_DISRUPTION_CARD' || row.type === 'SWITCH_SECTOR')).toBe(false)
  })

  it('ERROR public facts and owner records only; no hidden demand, rival accounts or future draws seed=11 week=2', () => {
    const view = fixture()
    const expected = decide(view)
    const deny = (object: object, keys: string[]) => keys.forEach(key => Object.defineProperty(object, key,
      { configurable: true, get: () => { throw new Error(`ERROR private-read ${key} seed=11 week=2`) } }))
    deny(view.content, ['cohorts', 'market', 'events', 'eventRules', 'onlineReach'])
    deny(view.state, ['marketMemory', 'marketCarry', 'scoring', 'companyHistory'])
    const rival = { ...view.state.companies[0]!, id: 'rival' }
    deny(rival, ['cash', 'policies', 'workforce', 'partnerOutletIds'])
    view.state.companies.push(rival)
    const rng = { nextU32: () => { throw new Error('ERROR future-draw seed=11 week=2') },
      nextInt: () => { throw new Error('ERROR future-draw seed=11 week=2') } }
    expect(composeV3(view.state, id, view.content, rng, [price], view.config)).toEqual(expected)
  })

  it('ERROR events-on purchasing reserves a public upper bound without reading event definitions seed=11 week=2', () => {
    const view = fixture(); noSlices(view)
    view.config.events = 'on'
    view.state.companies[0]!.cash = 30_000_000
    expect(decide(view, [po(2000)])).toEqual([])
  })

  it('ERROR player takeover uses an explicit profile; absent company/phase/seat never acts seed=11 week=2', () => {
    const view = fixture(); noSlices(view)
    view.state.companies[0]!.profile = 'PLAYER'
    expect(decide(view)).toEqual([])
    expect(composeV3(view.state, id, view.content, createRng(11), [price], view.config, 'COVERAGE_BUILDER')).toEqual([price])
    expect(composeV3(view.state, 'missing', view.content, createRng(11), [price], view.config)).toEqual([])
    view.state.companies[0]!.profile = 'BALANCED'
    view.state.companies[0]!.regionId = null
    expect(decide(view)).toEqual([])
    view.state.companies[0]!.regionId = 'industrial'
    view.state.phase = 'LOCKED'
    expect(decide(view)).toEqual([])
  })
})
