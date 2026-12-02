import { describe, expect, test } from 'vitest'
import {
  ContentSchema, MatchStateSchema, SectorOwnerViewSchema, WeeklyReportSchema, fixtureBetaContent, fixtureContentMini,
  fixtureMatchConfig, isBalanced, type Command, type Content, type MatchState,
} from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { dispatchOnlineOrder } from '../src/channels/online.ts'
import { applyEntries } from '../src/ledger/index.ts'
import { roundCommands } from '../src/run-round.ts'
import { getSectorOwnerView, sectorReadiness, sectorStorageAvailable } from '../src/sector.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { availableCash, validateCommands, type RoundOperations } from '../src/validate.ts'

const config = { ...fixtureMatchConfig, seed: 23, stateRules: 'v2' as const }
const seats = [{ id: 'a', name: 'A', profile: 'PLAYER' as const }, { id: 'b', name: 'B', profile: 'PLAYER' as const }]
const source = fixtureContentMini.skus[0]
const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, channels: fixtureBetaContent.channels,
  finance: fixtureBetaContent.finance, research: fixtureBetaContent.research,
  categories: [...fixtureContentMini.categories, { ...fixtureContentMini.categories[0], id: 'C01' },
    { ...fixtureContentMini.categories[0], id: 'C06', storage: 'frozen' }],
  skus: [source, { ...source, id: 'target', categoryId: 'C01' }, { ...source, id: 'cold', categoryId: 'C06' }],
  suppliers: [{ ...fixtureContentMini.suppliers[0], offers: ['noodle_cup', 'target', 'cold'].map(skuId =>
    ({ ...fixtureContentMini.suppliers[0].offers[0], skuId })) }],
  cohorts: fixtureContentMini.cohorts.map(row => ({ ...row, weeklyEnvelopeVnd: { C07: 12000, C01: 12000, C06: 0 }, weeklyDemandUnits: { C07: 1, C01: 1, C06: 0 } })),
  sector: { profiles: ['C07', 'C01', 'C06'].map(categoryId => ({ categoryId, storageGroupId: categoryId === 'C06' ? 'frozen' : 'ambient',
    outletNetworkId: 'gt', primaryBuyerGroupId: 'households' })), cooldownDays: 14,
    rules: [{ kind: 'NEAR', feeVnd: 12000000, preparationDays: 7, recognitionTransferCapBps: 5000 },
      { kind: 'FAR', feeVnd: 24000000, preparationDays: 14, recognitionTransferCapBps: 1500 }] },
})
// Synthetic quote inputs test the seam; they are not proposed production fit/decay or cost defaults.
const operations: RoundOperations = { sector: { quotes: Array.from({ length: 12 }, (_, index) => ['C01', 'C07', 'C06'].map(targetCategoryId => ({
  companyId: 'a', targetCategoryId, day: index * 7 + 1, refitVnd: 1000, storageVnd: 2000, openingStockVnd: 70000,
  twoWeekOperatingVnd: 20000000, regionalFitBps: 7500, returnRetentionBps: 10000, paybackWeeks: 4,
}))).flat() } }
const switchCommand: Command = { type: 'SWITCH_SECTOR', targetCategoryId: 'C01' }
const po = (skuId = 'target', qty = 10): Command => ({ type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId, qty })
function opening(data: Content = content, enabled = true) {
  return startMatch(createInitialState(config, data, seats), seats.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })),
    data, 30000, enabled ? { initialRecognitionBps: 8000 } : undefined)
}
const ready = (state: MatchState, round = state.round): MatchState => ({ ...structuredClone(state), round, phase: 'PREPARE', phaseDeadline: 30000 })
function reconcile(state: MatchState) {
  for (const company of state.companies) {
    const balances = state.ledgerBalances.find(row => row.companyId === company.id)!.balances
    expect(balances.cash).toBe(company.cash)
    expect(0 - balances.payable).toBe(state.payables.filter(row => row.companyId === company.id).reduce((sum, row) => sum + row.outstandingVnd, 0))
    expect(balances.receivable).toBe(state.receivables.filter(row => row.companyId === company.id).reduce((sum, row) => sum + row.outstandingVnd, 0))
    const lots = [...state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id),
      ...(state.channelsState?.companies.find(row => row.companyId === company.id)?.ownedShelfLots ?? []),
      ...(state.channelsState?.companies.find(row => row.companyId === company.id)?.onlineOrders.filter(row => row.status === 'IN_TRANSIT'
        || row.status === 'REFUSED' && row.returnedDay === null).flatMap(row => row.transitLots ?? []) ?? [])]
    expect(balances.inventory).toBe(lots.reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd + lot.costRemainderVnd, 0))
    expect(Object.values(balances).reduce((sum, amount) => sum + amount, 0)).toBe(0)
  }
}
function play(input: MatchState, drafts: Command[] = [], data = content, rules = operations) {
  const state = ready(input)
  const validation = validateCommands(state, 'a', drafts, data, config, rules)
  expect(validation.rejected, `ERROR sector-draft seed=23 week=${state.round}`).toEqual([])
  expect(roundCommands(state, config, data, new Map([['a', drafts]]), undefined, rules)).toEqual(validation.accepted)
  const lock: MatchState = { ...state, phase: 'LOCKED', phaseDeadline: null }
  const resolve = makeResolveWeek(marketModels, rules)
  const result = resolve(lock, validation.accepted, config, data)
  expect(resolve(JSON.parse(JSON.stringify(lock)), validation.accepted, config, data), `ERROR sector-replay seed=23 week=${state.round}`).toEqual(result)
  expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state))), `ERROR sector-schema seed=23 week=${state.round}`).toEqual(result.state)
  expect(result.ledger.every(isBalanced), `ERROR sector-ledger seed=23 week=${state.round}`).toBe(true)
  result.reports!.forEach(report => WeeklyReportSchema.parse(report))
  reconcile(result.state)
  return result
}
function equipment(state: MatchState, families: ('dms' | 'erp' | 'hrms' | 'dwh')[], stars: 1 | 2 | 3 = 3) {
  const tech = state.techState!.companies[0]
  tech.everOwnedActiveFamilies = families.filter(row => row !== 'dwh')
  tech.products = families.map(familyId => ({ familyId, vendorId: 'viettel', productId: `viettel_${familyId}`, stars, equipped: true,
    purchasePaymentsVnd: Array.from({ length: stars }, (_, i) => content.tech!.families.find(row => row.id === familyId)!.basePriceVnd * (i + 1)),
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }))
  tech.shop.offers = tech.shop.offers.map(({ offerId, slot, generatedWeek, refreshIndex }) =>
    ({ offerId, slot, generatedWeek, refreshIndex, status: 'EMPTY', reason: 'INVALIDATED' }))
  const asset = tech.products.flatMap(row => row.purchasePaymentsVnd).reduce((sum, value) => sum + value, 0)
  state.ledgerBalances[0].balances.tech_asset = asset
  state.ledgerBalances[0].balances.equity -= asset
}

describe('T256 shared sector round', () => {
  test('ERROR sector-setup-explicit-opt-in seed=23 week=0', () => {
    expect(opening().sectorState).toMatchObject({ matchId: config.matchId, day: 0,
      companies: seats.map(row => ({ companyId: row.id, currentCategoryId: 'C07', activeProject: null, lastCompletedDay: null })) })
    expect(opening(content, false).sectorState).toBeUndefined()
    expect(() => opening(fixtureContentMini)).toThrow('Sector setup requires sector content')
    expect(() => startMatch(createInitialState(config, content, seats), seats.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })), content, 30000,
      { initialRecognitionBps: 10001 })).toThrow()
  })
  test('ERROR sector-validation-reservations-pending-cancel-and-no-refund seed=23 week=1', () => {
    const state = opening()
    const before = JSON.stringify(state)
    expect(validateCommands(state, 'a', [switchCommand, switchCommand], content, config, operations).rejected[0].reason).toContain('PROJECT_IN_PROGRESS')
    expect(validateCommands(state, 'a', [switchCommand], content, config).rejected[0].reason).toContain('pinned')
    expect(validateCommands(opening(content, false), 'a', [switchCommand], content, config, operations).rejected[0].reason).toContain('not enabled')
    expect(validateCommands(state, 'a', [{ ...switchCommand, targetCategoryId: 'C07' }], content, config, operations).rejected[0].reason).toContain('SAME_SECTOR')
    expect(validateCommands(state, 'a', [switchCommand, po('noodle_cup')], content, config, operations).rejected).toHaveLength(1)
    expect(validateCommands(state, 'a', [switchCommand, po()], content, config, operations).rejected).toEqual([])
    expect(JSON.stringify(state)).toBe(before)
    const free = Number(availableCash(state, state.companies[0]))
    state.companies[0].cash -= free - 12050000
    expect(validateCommands(state, 'a', [po('noodle_cup'), switchCommand], content, config, operations).rejected[0].reason).toContain('INSUFFICIENT_CASH')
    expect(validateCommands(state, 'a', [switchCommand, po()], content, config, operations).rejected.map(row => row.command)).toEqual([po()])
    const cancelled = play(opening())
    expect(cancelled.ledger.some(row => row.cause === 'sector.switch')).toBe(false)
    const locked = play(opening(), [switchCommand])
    expect(locked.ledger.filter(row => row.cause === 'sector.switch')).toHaveLength(1)
    const pending = ready(locked.state, 2)
    expect(validateCommands(pending, 'a', [switchCommand], content, config, operations).rejected[0].reason).toContain('PROJECT_IN_PROGRESS')
    const stillPending = play(pending)
    expect(stillPending.state.sectorState!.companies[0].activeProject).toEqual(locked.state.sectorState!.companies[0].activeProject)
    expect(stillPending.ledger.some(row => row.cause === 'sector.switch')).toBe(false)
  })
  test('ERROR sector-late-and-two-week-shortfall-warn-not-block seed=23 week=12', () => {
    const state = ready(opening(), 12)
    state.techState!.companies.forEach(row => { row.shop.week = 12 })
    state.researchState!.throughRound = 11
    state.researchState!.companies.forEach(row => { row.throughRound = 11 })
    const lessCash = state.companies[0].cash - 20000000
    state.companies[0].cash -= lessCash
    state.ledgerBalances[0].balances.cash -= lessCash
    state.ledgerBalances[0].balances.equity += lessCash
    const step = play(state, [switchCommand])
    expect(step.state.sectorState!.companies[0].activeProject).not.toBeNull()
    const warning = step.report.marketNews!.find(row => row.id === 'sector_warning_a_w12')!
    expect(warning.text).toContain('hoàn vốn')
    expect(warning.text).toContain('hai tuần')
    expect(step.reports![1].marketNews!.some(row => row.id === warning.id)).toBe(false)
  })
  test('ERROR sector-storage-region-and-signed-site-gates seed=23 week=1', () => {
    const state = opening()
    const cold: Command = { type: 'SWITCH_SECTOR', targetCategoryId: 'C06' }
    expect(validateCommands(state, 'a', [cold], content, config, operations).rejected[0].reason).toContain('STORAGE_UNAVAILABLE')
    const data = structuredClone(content)
    data.outlets.forEach(row => { row.storageCapabilities = { ambient: true, chilled: false, frozen: true, fresh: false } })
    expect(sectorStorageAvailable(state, state.companies[0], data, 'C06')).toBe(true)
    state.channelsState!.companies[0].retailSites = [{ siteId: 'site_factory', companyId: 'a', status: 'BUILDING', signedWeek: 1, activationWeek: 2,
      closedWeek: null, openingCostVnd: 0, weeklyRentVnd: 0, weeklyFixedCashCostVnd: 0 }]
    expect(validateCommands(state, 'a', [cold], data, config, operations).rejected[0].reason).toContain('STORAGE_UNAVAILABLE')
    data.regions[0].open = false
    expect(sectorStorageAvailable(state, state.companies[0], data, 'C01')).toBe(false)
  })
  test.each([['NEAR', 'C01', 8, 12000000], ['FAR', 'C06', 15, 24000000]] as const)(
    'ERROR sector-%s-boundary-readiness-and-market seed=23 week=3', (_kind, target, completes, fee) => {
      const data = structuredClone(content)
      data.outlets.forEach(row => { row.storageCapabilities = { ambient: true, chilled: true, frozen: true, fresh: true } })
      let state = opening(data)
      const command: Command = { type: 'SWITCH_SECTOR', targetCategoryId: target }
      const sku = target === 'C01' ? 'target' : 'cold'
      const first = play(state, [command, po(sku)], data)
      expect(first.state.companies[0].categoryId).toBe('C07')
      expect(first.state.sectorState!.companies[0].activeProject).toMatchObject({ committedDay: 1, readyDay: completes, chargedFeeVnd: fee })
      state = first.state
      const weeks = completes === 8 ? 2 : 3
      for (let week = 2; week <= weeks; week++) state = play(ready(state, week), [], data).state
      expect(state.companies[0].categoryId).toBe(target)
      expect(state.sectorState!.companies[0]).toMatchObject({ currentCategoryId: target, lastCompletedDay: completes, activeProject: null })
      expect(state.publicSignals[0].categoryId).toBe(target)
      expect(state.publicSignals[0].observedPrices.map(row => row.skuId)).toEqual([sku])
      const future = ready(state, weeks + 1)
      expect(validateCommands(future, 'a', [po('noodle_cup')], data, config, operations).rejected).toHaveLength(1)
      expect(validateCommands(future, 'a', [po(sku)], data, config, operations).rejected).toEqual([])
      expect(validateCommands(future, 'a', [{ type: 'SWITCH_SECTOR', targetCategoryId: 'C07' }], data, config, operations).rejected[0].reason).toContain('COOLDOWN')
    })
  test('ERROR sector-receipt-day-readiness-not-eta-and-old-sellthrough seed=23 week=3', () => {
    let state = opening()
    state.purchaseOrders.push({ id: 'signed_old', companyId: 'a', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 20,
      unitCostVnd: 7000, placedDay: 0, etaDay: 9, payableId: null })
    const first = play(state, [switchCommand])
    state = ready(first.state, 2)
    expect(sectorReadiness(state, state.companies[0], content, 8).hasSellableStock).toBe(false)
    const second = play(state, [po()])
    expect(second.state.sectorState!.companies[0].lastCompletedDay).toBe(10)
    expect(second.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp').map(row => row.day)).toEqual([2, 3])
    expect(second.state.purchaseOrders).toEqual([])
    const third = play(ready(second.state, 3))
    expect(third.ledger.some(row => row.cause === 'sector.switch')).toBe(false)
    expect(third.ledger.some(row => row.cause === 'Giao hàng GT')).toBe(true)
    expect(third.report.clusterSku.some(row => row.skuId === 'noodle_cup' && row.shelfSold > 0)).toBe(true)
  })
  test('ERROR sector-idle-no-status-news seed=23 week=1: no switch, no sector status item in the 8 news slots', () => {
    const idle = play(opening(), [])
    expect(idle.reports!.flatMap(report => report.marketNews ?? []).some(row => row.id.startsWith('sector_'))).toBe(false)
  })
  test('ERROR sector-owner-private-status-and-frozen-reports seed=23 week=2', () => {
    const first = play(opening(), [switchCommand, po()])
    const own = getSectorOwnerView(first.state, 'a', content, config, operations.sector, 0)
    SectorOwnerViewSchema.parse(own)
    expect(own.sector.activeProject?.toCategoryId).toBe('C01')
    expect(JSON.stringify(own)).not.toContain('"companyId":"b"')
    expect(first.reports![0].marketNews!.some(row => row.id === 'sector_status_a_w1')).toBe(true)
    expect(first.reports![1].marketNews!.some(row => row.id === 'sector_status_a_w1')).toBe(false)
    expect(Object.keys(first.reports![1].competitors[0]).sort()).toEqual(['activeOutletCount', 'categoryId', 'companyId', 'marketShareBps', 'name', 'observedPrices', 'regionId'])
    expect(first.reports![1].competitors[0].categoryId).toBe('C07')
    const frozen = JSON.stringify(first.reports)
    const second = play(ready(first.state, 2))
    expect(second.reports![1].competitors[0].categoryId).toBe('C01')
    expect(own.sector.activeProject).not.toBeNull()
    expect(JSON.stringify(first.reports)).toBe(frozen)
    const preview = getSectorOwnerView(opening(), 'a', content, config, operations.sector, 6400000)
    expect(preview.quotes.map(row => row.toCategoryId)).toEqual(['C01'])
  })
  test('ERROR sector-auto-PO-credit-PO-and-preserved-policies seed=23 week=6', () => {
    const state = ready(opening(), 6)
    state.researchState!.throughRound = 5
    state.researchState!.companies.forEach(row => { row.throughRound = 5 })
    state.techState!.companies.forEach(row => { row.shop.week = 6 })
    equipment(state, ['dms', 'erp'])
    state.companies[0].policies.replenishment = [{ skuId: 'noodle_cup', minQty: 200, targetQty: 300, maxSpendVnd: 10000000 }]
    state.dmsState!.companies[0].discounts = [{ outletId: 'gt_factory_01', skuId: 'noodle_cup', discountBps: 1000 }]
    state.erpState!.companies[0].policies = { autoPo: { enabled: true, supplierId: 'noodle_supplier', paymentTermDays: 0, minQty: 10, targetQty: 20, maxSpendVnd: 1000000 } }
    const step = play(state, [switchCommand])
    expect(step.state.purchaseOrders.every(row => row.skuId === 'target')).toBe(true)
    expect(step.ledger.some(row => row.cause === 'Nhận hàng nhà cung cấp')).toBe(true)
    const completed = play(ready(step.state, 7))
    expect(completed.state.companies[0].categoryId).toBe('C01')
    expect(completed.state.companies[0].policies.replenishment).toEqual(state.companies[0].policies.replenishment)
    expect(completed.state.dmsState!.companies[0].discounts).toEqual(state.dmsState!.companies[0].discounts)
    expect(() => validateCommands(ready(completed.state, 8), 'a', [], content, config, operations)).not.toThrow()
    const creditState = ready(step.state, 7)
    creditState.financeState!.companies[0].creditLimits = { receivableLimitVnd: 10000000, payableLimitVnd: 10000000 }
    const credit: Command = { type: 'PLACE_CREDIT_PO', supplierId: 'noodle_supplier', skuId: 'target', qty: 10, paymentTermDays: 7 }
    expect(validateCommands(creditState, 'a', [credit], content, config, operations).rejected).toEqual([])
    expect(validateCommands(creditState, 'a', [{ ...credit, skuId: 'noodle_cup' }], content, config, operations).rejected).toHaveLength(1)
  })
  test('ERROR sector-retains-debt-sites-staff-tech-and-channel-stock seed=23 week=2', () => {
    const data = structuredClone(content)
    data.cohorts[0].weeklyDemandUnits.C07 = 100
    data.cohorts[0].weeklyEnvelopeVnd.C07 = 1200000
    data.channels!.onlineChannels = data.channels!.onlineChannels.map(row => ({ ...row, weeklyFixedVnd: 0,
      fulfilment: { packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnHandlingPerOrderVnd: 0, returnRateBps: 0,
        returnDelayDays: 1, newCustomerMarketingPerOrderVnd: 0, deliveryDays: 3 } }))
    const state = opening(data)
    equipment(state, ['dwh'], 1)
    const channels = state.channelsState!.companies[0]
    channels.retailSites = [{ siteId: 'site_factory', companyId: 'a', status: 'BUILDING', signedWeek: 1, activationWeek: 2,
      closedWeek: null, openingCostVnd: 0, weeklyRentVnd: 1000, weeklyFixedCashCostVnd: 1000 }]
    channels.onlineChannels = [{ companyId: 'a', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
    channels.onlinePrices = [{ kind: 'MARKETPLACE', skuId: 'noodle_cup', priceVnd: 12000 }]
    const dispatched = dispatchOnlineOrder({ channels, inventoryLots: state.inventoryLots, channelContent: data.channels!.onlineChannels,
      eligibility: data.channels!.onlineSkuEligibility, day: 1, cashVnd: state.companies[0].cash, pickingRemainingPacks: 100, rotation: 'FEFO',
      matchWeeks: 12, consumedDemandOriginIds: [], order: { id: 'signed_online', kind: 'MARKETPLACE', payment: 'PLATFORM',
        cohortId: 'factory_households', demandOriginId: 'signed_origin', lines: [{ skuId: 'noodle_cup', qty: 10 }], newCustomer: false } })
    if (!dispatched.ok) throw new Error(`ERROR sector-dispatch seed=23 week=1 ${dispatched.reason}`)
    state.channelsState!.companies[0] = dispatched.channels
    state.inventoryLots = dispatched.inventoryLots
    state.ledgerBalances = applyEntries(state.ledgerBalances, dispatched.entries, row => row.companyId)
    const ownChannels = state.channelsState!.companies[0]
    const lot = state.inventoryLots.find(row => row.owner.kind === 'COMPANY' && row.owner.companyId === 'a')!
    lot.qty -= 30
    ownChannels.ownedShelfLots = [{ ...lot, id: 'old_owned', qty: 30, owner: { kind: 'COMPANY', companyId: 'a' }, supplierCompanyId: null,
      location: { kind: 'OWNED_SHELF', companyId: 'a', siteId: 'site_factory' } }]
    state.financeState!.companies[0].loans = [{ id: 'retained_loan', companyId: 'a', lenderId: 'bank', principalVnd: 1000000,
      outstandingPrincipalVnd: 1000000, outstandingInterestVnd: 0, rateBpsPerPeriod: 0, periodDays: 7, openedDay: 0,
      dueDay: 100, lastAccruedDay: 0, interestRemainder: 0 }]
    state.companies[0].cash += 1000000
    state.ledgerBalances[0].balances.cash += 1000000
    state.ledgerBalances[0].balances.loan = -1000000
    state.receivables.push({ id: 'retained_ar', companyId: 'a', outletId: 'gt_factory_01', invoiceId: 'old_invoice', amountVnd: 5000, outstandingVnd: 5000, dueDay: 10 })
    state.payables.push({ id: 'retained_ap', companyId: 'a', supplierId: 'supplier', purchaseOrderId: 'old_po', amountVnd: 6000, outstandingVnd: 6000, dueDay: 12 })
    state.ledgerBalances[0].balances.receivable += 5000
    state.ledgerBalances[0].balances.revenue -= 5000
    state.ledgerBalances[0].balances.payable -= 6000
    state.ledgerBalances[0].balances.rent += 6000
    const workforce = structuredClone(state.companies[0].workforce)
    const first = play(state, [switchCommand, po()], data)
    const second = play(ready(first.state, 2), [], data)
    const end = second.state
    expect(end.companies[0].categoryId).toBe('C01')
    expect(end.companies[0].workforce).toEqual(workforce)
    expect(end.financeState!.companies[0].loans[0].outstandingPrincipalVnd).toBe(1000000)
    expect(end.ledgerBalances[0].balances.loan).toBe(-1000000)
    expect(end.receivables.some(row => row.id === 'retained_ar')).toBe(false)
    expect(end.payables.some(row => row.id === 'retained_ap')).toBe(false)
    expect(end.channelsState!.companies[0].retailSites[0].status).toBe('OPEN')
    expect(second.ledger.some(row => row.cause === 'Retail site weekly fixed cost')).toBe(true)
    expect(end.techState!.companies[0].products.map(row => [row.productId, row.stars, row.purchasePaymentsVnd])).toEqual(
      state.techState!.companies[0].products.map(row => [row.productId, row.stars, row.purchasePaymentsVnd]))
    expect(end.channelsState!.companies[0].onlineOrders[0]).toMatchObject({ id: 'signed_online', status: 'DELIVERED', settlement: { outstandingVnd: 0 } })
    expect(second.report.channelRevenue!.find(row => row.channel === 'OWNED_STORE')!.packs).toBeGreaterThan(0)
    const history = end.researchState!.companies[0].history.at(-1)!
    expect(history.sectors.some(row => row.categoryId === 'C07' && row.revenueVnd > 0)).toBe(true)
    expect(history.sectors.some(row => row.categoryId === 'C01' && row.packsSold > 0)).toBe(true)
    const ownLines = second.ledger.filter(row => row.companyId === 'a').flatMap(row => row.lines)
    expect(history.sectors.reduce((sum, row) => sum + row.revenueVnd, 0)).toBe(second.report.revenue)
    expect(history.sectors.reduce((sum, row) => sum + row.contributionVnd, 0)).toBe(ownLines.reduce((sum, row) =>
      sum + (row.account === 'revenue' ? row.credit - row.debit : row.account === 'cogs' ? row.credit - row.debit : 0), 0))
  })
  test('ERROR sector-off-content-does-not-change-state-or-hash seed=23 week=1', () => {
    const disabled = structuredClone(content)
    delete disabled.sector
    const withContent = play(opening(content, false))
    const withoutContent = play(opening(disabled, false), [], disabled)
    expect(withContent).toEqual(withoutContent)
  })
  test('ERROR sector-twelve-week-Beta-schema-validation-and-persisted-replay seed=23 week=12', () => {
    const betaConfig = { ...config, contentVersion: anPhuBeta.contentVersion, marketModel: 'logit-v3' as const,
      priceMath: 'integer' as const, capacityRule: 'neutral' as const }
    let state = startMatch(createInitialState(betaConfig, anPhuBeta, seats), seats.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })),
      anPhuBeta, 30000, { initialRecognitionBps: 8000 })
    const targetSku = anPhuBeta.skus.find(row => row.categoryId === 'C01')!
    const supplier = anPhuBeta.suppliers.find(row => row.offers.some(offer => offer.skuId === targetSku.id))!
    const rules = { ...anPhuBeta.operations, ...operations }
    const resolve = makeResolveWeek(marketModels, rules)
    for (let week = 1; week <= 12; week++) {
      const next = ready(state, week)
      const commands: Command[] = week === 2 ? [switchCommand, { type: 'PLACE_PO', supplierId: supplier.id,
        skuId: targetSku.id, qty: supplier.offers.find(row => row.skuId === targetSku.id)!.moq }] : []
      for (const seat of seats) expect(() => validateCommands(next, seat.id, [], anPhuBeta, betaConfig, rules), `ERROR sector-Beta-preview seed=23 week=${week}`).not.toThrow()
      const validation = validateCommands(next, 'a', commands, anPhuBeta, betaConfig, rules)
      expect(validation.rejected, `ERROR sector-Beta-draft seed=23 week=${week}`).toEqual([])
      const locked: MatchState = { ...next, phase: 'LOCKED', phaseDeadline: null }
      const result = resolve(locked, validation.accepted, betaConfig, anPhuBeta)
      expect(resolve(JSON.parse(JSON.stringify(locked)), validation.accepted, betaConfig, anPhuBeta), `ERROR sector-Beta-replay seed=23 week=${week}`).toEqual(result)
      state = MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))
      for (const seat of seats) expect(() => validateCommands(state, seat.id, [], anPhuBeta, betaConfig, rules), `ERROR sector-Beta-state-preview seed=23 week=${week}`).not.toThrow()
      expect(result.ledger.every(isBalanced)).toBe(true)
      reconcile(state)
    }
    expect(state.phase).toBe('FINISHED')
    expect(state.sectorState!.companies[0].activeProject).toBeNull()
    expect(state.companies[0].categoryId).toBe('C01')
  }, 120000)
})
