import { describe, expect, it } from 'vitest'
import { ContentSchema, MatchStateSchema, fixtureBetaContent, fixtureContentMini, fixtureMatchConfig, isBalanced,
  type MatchState, type TechOwnedProduct } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { marketModels } from '../src/market/index.ts'
import { makeResolveWeek, resolveWeek } from '../src/round.ts'
import { createInitialState, startMatch } from '../src/setup.ts'

const config = { ...fixtureMatchConfig, seed: 11, stateRules: 'v2' as const, marketModel: 'logit-v3' }
const bases = anPhuBeta.techOperatingBases!
const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, techOperatingBases: bases,
  startingInventory: [{ ...fixtureContentMini.startingInventory[0], qty: 10_000 }],
  cohorts: fixtureContentMini.cohorts.map(row => ({ ...row, weeklyDemandUnits: { C07: 7 }, weeklyEnvelopeVnd: { C07: 120_000 } })),
})
const quiet = makeResolveWeek({ 'logit-v3': { ...marketModels['logit-v3'],
  sellOutDay: input => ({ sales: [], unmet: [], carry: input.carry }), outletReorderDay: () => [],
} })

const oneOrder = makeResolveWeek({ 'logit-v3': { ...marketModels['logit-v3'],
  sellOutDay: input => ({ sales: [], unmet: [], carry: input.carry }),
  outletReorderDay: ({ day }) => day === 78 ? [{ companyId: 'player', outletId: 'gt_factory_01',
    clusterId: content.outlets.find(row => row.id === 'gt_factory_01')!.clusterId, skuId: 'noodle_cup',
    qty: 100, wholesalePriceVnd: 10_000, shelfPriceVnd: 10_900 }] : [],
} })

function opening(data = content): MatchState {
  const state = startMatch(createInitialState(config, data, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], data, 30_000)
  state.round = 12; state.phase = 'LOCKED'; state.phaseDeadline = null
  if (state.techState) state.techState.companies[0].shop.week = 12
  state.gtOrders = []
  return state
}
function equip(state: MatchState, productId: string, stars: TechOwnedProduct['stars'] = 1) {
  const product = betaTech.products.find(row => row.id === productId)!
  const price = betaTech.families.find(row => row.id === product.familyId)!.basePriceVnd
  const payments = [price, price * 2, price * 3].slice(0, stars)
  state.techState!.companies[0].products.push({ productId, familyId: product.familyId, vendorId: product.vendorId,
    stars, purchasePaymentsVnd: payments, equipped: true, lastUpkeepWeek: 11, suspendedFromWeek: null, arrears: [] })
  const cost = payments.reduce((sum, value) => sum + value, 0)
  state.companies[0].cash -= cost
  state.ledgerBalances[0].balances.cash -= cost
  state.ledgerBalances[0].balances.tech_asset = (state.ledgerBalances[0].balances.tech_asset ?? 0) + cost
}
function receipt(state: MatchState, qty = 2000) {
  state.purchaseOrders.push({ id: 'receiving', companyId: 'player', supplierId: 'noodle_supplier', skuId: 'noodle_cup',
    qty, unitCostVnd: 7000, placedDay: 75, etaDay: 78, payableId: null })
}
const cost = (result: ReturnType<typeof resolveWeek>, cause: string) => result.ledger.filter(row => row.cause === cause)
  .flatMap(row => row.lines).reduce((sum, line) => sum + line.debit, 0)
function verify(state: MatchState, data = content, resolve = quiet) {
  const before = JSON.stringify(state)
  const result = resolve(state, [], config, data)
  expect(resolve(MatchStateSchema.parse(JSON.parse(before)), [], config, data)).toEqual(result)
  expect(JSON.stringify(state)).toBe(before)
  expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state)
  expect(result.ledger.every(isBalanced)).toBe(true)
  const balances = result.state.ledgerBalances[0].balances
  expect(balances.cash).toBe(result.state.companies[0].cash)
  expect(Math.abs(balances.payable)).toBe(result.state.payables.reduce((sum, row) => sum + row.outstandingVnd, 0))
  expect(balances.inventory).toBe(result.state.inventoryLots.filter(row => row.owner.kind === 'COMPANY')
    .reduce((sum, row) => sum + row.qty * row.unitCostVnd + row.costRemainderVnd, 0))
  return result
}
function paired(productId: string, stars: TechOwnedProduct['stars'] = 1) {
  const equipped = opening()
  equip(equipped, productId, stars)
  const unequipped = structuredClone(equipped)
  unequipped.techState!.companies[0].products[0].equipped = false
  return { equipped, unequipped }
}

describe('T352 real tech consumers', () => {
  it.each([[1, 8], [2, 6], [3, 3]] as const)('ERROR WMS receiving loss stars=%i seed=11 week=12', (stars, lostPacks) => {
    const { equipped, unequipped } = paired('viettel_wms', stars)
    receipt(equipped); receipt(unequipped)
    const active = verify(equipped), baseline = verify(unequipped)
    expect(cost(baseline, 'tech.process.loss')).toBe(10 * 7000)
    expect(cost(active, 'tech.process.loss')).toBe(lostPacks * 7000)
    expect(active.state.ledgerBalances[0].balances.inventory).toBeGreaterThan(baseline.state.ledgerBalances[0].balances.inventory)
    expect(active.report.kpi.profitLastWeek).toBeGreaterThan(baseline.report.kpi.profitLastWeek)
  })

  it.each([[1, 16], [2, 11], [3, 4]] as const)('ERROR Camera theft stars=%i seed=11 week=12', (stars, lostPacks) => {
    const { equipped, unequipped } = paired('viettel_camera_ai', stars)
    const active = verify(equipped), baseline = verify(unequipped)
    expect(cost(baseline, 'tech.theft.loss')).toBe(20 * 7000)
    expect(cost(active, 'tech.theft.loss')).toBe(lostPacks * 7000)
    expect(active.report.kpi.profitLastWeek).toBeGreaterThan(baseline.report.kpi.profitLastWeek)
    expect(cost(active, 'tech.process.loss')).toBe(0)
  })

  it.each([[1, 4500], [2, 3750], [3, 2500]] as const)('ERROR RPA variable admin stars=%i seed=11 week=12', (stars, charge) => {
    const { equipped, unequipped } = paired('viettel_rpa', stars)
    receipt(equipped); receipt(unequipped)
    const active = verify(equipped), baseline = verify(unequipped)
    expect(cost(baseline, 'tech.admin.variable')).toBe(5000)
    expect(cost(active, 'tech.admin.variable')).toBe(charge)
    expect(active.state.companies[0].cash - baseline.state.companies[0].cash).toBe(5000 - charge)
    expect(active.state.ledgerBalances[0].balances.wages).toBe(baseline.state.ledgerBalances[0].balances.wages)
    expect(active.report.kpi.profitLastWeek).toBeGreaterThan(baseline.report.kpi.profitLastWeek)
  })

  it.each([1, 2, 3] as const)('ERROR CRM real repeat reorders move wholesale money stars=%i seed=11 week=12', stars => {
    const { equipped, unequipped } = paired('vnpt_crm', stars)
    for (const state of [equipped, unequipped]) state.recentSales = [{ day: 77, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'player', qty: 100 }]
    const active = verify(equipped, content, resolveWeek), baseline = verify(unequipped, content, resolveWeek)
    const revenue = (result: typeof active) => -result.state.ledgerBalances[0].balances.revenue
    expect(revenue(active)).toBeGreaterThan(revenue(baseline))
    expect(active.report.kpi.profitLastWeek).toBeGreaterThan(baseline.report.kpi.profitLastWeek)
  })

  it.each([[1, 92], [2, 95], [3, 95]] as const)('ERROR CRM retention cap on allocated repeat packs stars=%i seed=11 week=12', (stars, retained) => {
    const { equipped, unequipped } = paired('vnpt_crm', stars)
    for (const state of [equipped, unequipped]) state.recentSales = [{ day: 77, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'player', qty: 100 }]
    const active = verify(equipped, content, oneOrder), baseline = verify(unequipped, content, oneOrder)
    expect(active.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBe(retained)
    expect(baseline.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBe(90)
    expect(cost(active, 'Giao hàng GT') - cost(baseline, 'Giao hàng GT')).toBe((retained - 90) * 10_000)
  })

  it('ERROR CRM never changes first trials seed=11 week=12', () => {
    const { equipped, unequipped } = paired('vnpt_crm', 3)
    const active = verify(equipped, content, oneOrder), baseline = verify(unequipped, content, oneOrder)
    expect(cost(active, 'Giao hàng GT')).toBe(1_000_000)
    expect(cost(active, 'Giao hàng GT')).toBe(cost(baseline, 'Giao hàng GT'))
    expect(cost(active, 'tech.admin.variable')).toBe(5000)
  })

  it('ERROR CRM cannot reduce an already signed repeat order seed=11 week=12', () => {
    const { equipped, unequipped } = paired('vnpt_crm', 3)
    for (const state of [equipped, unequipped]) {
      state.recentSales = [{ day: 77, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'player', qty: 100 }]
      state.gtOrders = [{ id: 'signed', companyId: 'player', outletId: 'gt_factory_01', clusterId: 'factory_gate',
        skuId: 'noodle_cup', qty: 100, remainingQty: 100, wholesalePriceVnd: 10_000, shelfPriceVnd: 10_900,
        orderedDay: 77, deliveryDay: 78, receivableDays: 14 }]
    }
    const active = verify(equipped), baseline = verify(unequipped)
    expect(cost(active, 'Giao hàng GT')).toBe(1_000_000)
    expect(cost(active, 'Giao hàng GT')).toBe(cost(baseline, 'Giao hàng GT'))
  })

  it('ERROR VNG stacks add to CRM retention only within the existing cap seed=11 week=12', () => {
    const { equipped, unequipped } = paired('vng_crm')
    for (const state of [equipped, unequipped]) {
      equip(state, 'vng_dwh')
      state.recentSales = [{ day: 77, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'player', qty: 100 }]
    }
    const active = verify(equipped, content, oneOrder), baseline = verify(unequipped, content, oneOrder)
    expect(active.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBe(94)
    expect(baseline.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBe(90)
  })

  it.each([
    { productId: 'fpt_rpa', companions: ['fpt_wms', 'fpt_crm', 'fpt_scm'] },
    { productId: 'misa_rpa', companions: ['misa_crm'] },
  ])('ERROR vendor workload and variable-admin discounts reach money $productId seed=11 week=12', ({ productId, companions }) => {
    const { equipped, unequipped } = paired(productId)
    for (const state of [equipped, unequipped]) {
      for (const companion of companions) equip(state, companion)
      receipt(state)
    }
    unequipped.techState!.companies[0].products[0].equipped = true
    unequipped.techState!.companies[0].products.at(-1)!.equipped = false
    const active = verify(equipped), baseline = verify(unequipped)
    expect(cost(active, 'tech.admin.variable')).toBe(4275)
    expect(cost(baseline, 'tech.admin.variable')).toBe(4500)
    expect(active.state.companies[0].cash - baseline.state.companies[0].cash).toBe(225)
    expect(active.state.ledgerBalances[0].balances.wages).toBe(baseline.state.ledgerBalances[0].balances.wages)
  })

  it('ERROR GT partial deliveries incur paperwork once per order seed=11 week=12', () => {
    const state = opening()
    state.companies[0].policies.deliveryLimits = [{ clusterId: content.outlets.find(row => row.id === 'gt_factory_01')!.clusterId,
      skuId: 'noodle_cup', maxPacksPerDay: 20 }]
    const result = verify(state, content, oneOrder)
    expect(result.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBe(60)
    expect(result.ledger.filter(row => row.cause === 'Giao hàng GT')).toHaveLength(3)
    expect(cost(result, 'tech.admin.variable')).toBe(5000)
  })

  it('ERROR online paperwork charges successful dispatches only and RPA reduces it seed=11 week=12', () => {
    const channels = structuredClone(fixtureBetaContent.channels!)
    for (const terms of channels.onlineChannels) {
      terms.weeklyFixedVnd = 200
      if (terms.kind === 'MARKETPLACE') terms.settlementDays = 1
      terms.fulfilment = { packingPerOrderVnd: 3000, sellerShippingPerOrderVnd: 9000, returnHandlingPerOrderVnd: 4000,
        returnRateBps: 0, returnDelayDays: 1, newCustomerMarketingPerOrderVnd: 0, deliveryDays: 1 }
    }
    const data = ContentSchema.parse({ ...content, channels })
    const equipped = opening(data)
    equip(equipped, 'viettel_rpa', 2)
    const online = equipped.channelsState!.companies[0]
    online.onlineChannels = [{ companyId: 'player', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
    online.onlinePrices = [{ kind: 'MARKETPLACE', skuId: 'noodle_cup', priceVnd: 12_000 }]
    online.channelMix = [{ skuId: 'noodle_cup', gtBps: 0, ownedStoreBps: 0, marketplaceBps: 10_000, d2cBps: 0 }]
    const unequipped = structuredClone(equipped)
    unequipped.techState!.companies[0].products[0].equipped = false
    const dispatch = makeResolveWeek({ 'logit-v3': { ...marketModels['logit-v3'], outletReorderDay: () => [], sellOutDay(input) {
      if (input.day === 78) {
        const checkout = { offer: input.online!.offers[0], cohortId: 'factory_households', demandOriginId: 'one-order', qty: 10 }
        expect(input.online!.admit(checkout)).toBe(true)
        expect(input.online!.admit(checkout)).toBe(false)
      }
      return { sales: [], unmet: [], carry: input.carry }
    } } })
    const active = verify(equipped, data, dispatch), baseline = verify(unequipped, data, dispatch)
    expect(active.state.channelsState!.companies[0].onlineOrders).toHaveLength(1)
    expect(cost(active, 'tech.admin.variable')).toBe(3750)
    expect(cost(baseline, 'tech.admin.variable')).toBe(5000)
    expect(active.state.companies[0].cash - baseline.state.companies[0].cash).toBe(1250)
  })

  it('ERROR unpaid admin expense remains owed without negative cash seed=11 week=12', () => {
    const state = opening()
    state.companies[0].cash = 0
    state.ledgerBalances[0].balances.cash = 0
    receipt(state)
    const result = verify(state)
    expect(cost(result, 'tech.admin.variable')).toBe(5000)
    expect(result.state.companies[0].cash).toBe(0)
    expect(result.state.payables.some(row => row.supplierId === 'logistics' && row.outstandingVnd === 5000)).toBe(true)
  })

  it('ERROR operating assumptions charge companies even without a tech catalogue seed=11 week=12', () => {
    const data = { ...content }
    delete data.tech
    const state = opening(data)
    receipt(state)
    const result = verify(state, data)
    expect(cost(result, 'tech.process.loss')).toBe(70_000)
    expect(cost(result, 'tech.admin.variable')).toBe(5000)
    expect(cost(result, 'tech.theft.loss')).toBeGreaterThan(0)
  })

  it('ERROR unequipping at lock cannot remove this week\'s frozen WMS effects seed=11 week=12', () => {
    const { equipped } = paired('viettel_wms')
    receipt(equipped)
    const result = quiet(equipped, [{ companyId: 'player', command: { type: 'UNEQUIP_TECH', productId: 'viettel_wms' } }], config, content)
    expect(cost(result, 'tech.process.loss')).toBe(8 * 7000)
    expect(result.state.techState!.companies[0].products[0].equipped).toBe(false)
  })

  it('ERROR suspended and benched gear cannot reduce operating loss seed=11 week=12', () => {
    const { equipped, unequipped } = paired('viettel_wms')
    equipped.techState!.companies[0].products[0].suspendedFromWeek = 12
    receipt(equipped); receipt(unequipped)
    expect(cost(verify(equipped), 'tech.process.loss')).toBe(cost(verify(unequipped), 'tech.process.loss'))
  })

  it('ERROR receiving loss cannot touch GT-owned stock or erase the supplier invoice seed=11 week=12', () => {
    const state = opening()
    receipt(state)
    const data = { ...content, techOperatingBases: { ...bases, receivingProcessLossBps: 10_000, weeklyWarehouseTheftBps: 0 } }
    const result = verify(state, data)
    expect(result.state.inventoryLots.filter(row => row.owner.kind === 'COMPANY').reduce((sum, row) => sum + row.qty, 0)).toBe(10_000)
    expect(cost(result, 'tech.process.loss')).toBe(14_000_000)
    expect(cost(result, 'Nhận hàng nhà cung cấp')).toBe(14_000_000)
    expect(cost(result, 'Trả nhà cung cấp')).toBe(14_000_000)
  })

  it('ERROR theft budget cannot consume GT stock or future receipts seed=11 week=12', () => {
    const state = opening()
    const original = state.inventoryLots[0]
    const excluded = [
      { ...original, id: 'future', receivedDay: 85, expiryDay: 90 },
      { ...original, id: 'sold', owner: { kind: 'OUTLET' as const, outletId: 'gt_factory_01' },
        location: { kind: 'SHELF' as const, outletId: 'gt_factory_01' }, supplierCompanyId: 'player' },
    ]
    state.inventoryLots.push(...excluded)
    state.ledgerBalances[0].balances.inventory += 70_000_000
    state.ledgerBalances[0].balances.equity -= 70_000_000
    const data = { ...content, techOperatingBases: { ...bases, weeklyWarehouseTheftBps: 10_000 } }
    const result = verify(state, data)
    expect(cost(result, 'tech.theft.loss')).toBe(70_000_000)
    for (const lot of excluded) expect(result.state.inventoryLots.find(row => row.id === lot.id)).toEqual(lot)
  })

  it('ERROR theft whole-pack budget preserves lot cost remainders seed=11 week=12', () => {
    const { equipped } = paired('viettel_camera_ai')
    equipped.inventoryLots[0].costRemainderVnd = 7
    equipped.ledgerBalances[0].balances.inventory += 7
    const data = { ...content, techOperatingBases: { ...bases, weeklyWarehouseTheftBps: 10_000 } }
    const result = verify(equipped, data)
    expect(cost(result, 'tech.theft.loss')).toBeLessThanOrEqual(Math.floor((70_000_000 + 7) * 0.8))
    expect(result.state.inventoryLots[0].costRemainderVnd).toBe(7)
  })

  it('ERROR absent bases preserve parsed replay and zero bases create no loss postings seed=11 week=12', () => {
    const data = { ...content }
    delete data.techOperatingBases
    const state = opening(data)
    receipt(state)
    const legacy = verify(state, data, resolveWeek)
    const disabled = verify(state, { ...data, techOperatingBases: { ...bases, repeatOrderRetentionBps: 9500,
      receivingProcessLossBps: 0, weeklyWarehouseTheftBps: 0, adminMinutesPerOrder: 0 } }, quiet)
    expect(cost(disabled, 'tech.process.loss') + cost(disabled, 'tech.theft.loss') + cost(disabled, 'tech.admin.variable')).toBe(0)
    expect(JSON.stringify(resolveWeek(state, [], config, ContentSchema.parse(data)))).toBe(JSON.stringify(legacy))
    const noOrders = structuredClone(state)
    noOrders.purchaseOrders = []
    expect(JSON.stringify(quiet(noOrders, [], config, data))).toBe(JSON.stringify(quiet(noOrders, [], config,
      { ...data, techOperatingBases: { ...bases, receivingProcessLossBps: 0, weeklyWarehouseTheftBps: 0, adminMinutesPerOrder: 0 } })))
  })
})
