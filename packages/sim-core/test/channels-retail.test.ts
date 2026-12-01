import {
  AccountSchema, CompanyChannelStateSchema, InventoryLotSchema, OwnedShelfLotSchema, RetailSiteContentSchema,
  SkuSchema, isBalanced,
} from '@tc/contracts'
import type { CompanyChannelState, InventoryLot, MatchState, OwnedShelfLot } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import {
  applyRetailEntries, consumeRetailStock, sellGtShelf, sellOwnedShelf, splitRetailLot, transferOwnedStock,
} from '../src/channels/retail.ts'
import type { RetailLot } from '../src/channels/retail.ts'
import { moveToShelf } from '../src/inventory/index.ts'
import { costOfSale, entry, saleOnCredit } from '../src/ledger/index.ts'

const site = RetailSiteContentSchema.parse({
  id: 'site', name: 'Test site', regionId: 'region', clusterId: 'cluster', position: { x: 1, y: 1 },
  shelfCapacityPacks: 200, dailyServiceCapacityPacks: 100, permittedHandling: ['ambient'],
  openingCostVnd: 60_000_000, weeklyRentVnd: 1_000_000, weeklyFixedCashCostVnd: 6_000_000, buildDays: 7,
})
const sku = SkuSchema.parse({
  id: 'sku', categoryId: 'C01', name: 'Test SKU', wholesalePriceVnd: 8000, shelfPriceVnd: 10000,
  pack: { label: 'pack', standardUnits: 1, capacityUnits: 1 }, expiryDays: 100,
})
const category = { id: 'C01', name: 'Test category', standardUnit: 'pack', storage: 'ambient' as const }
const lot = (changes: Partial<InventoryLot> = {}): InventoryLot => InventoryLotSchema.parse({
  id: 'warehouse', skuId: 'sku', owner: { kind: 'COMPANY', companyId: 'company' },
  location: { kind: 'WAREHOUSE', companyId: 'company', regionId: 'region' }, supplierCompanyId: null,
  qty: 140, unitCostVnd: 6000, costRemainderVnd: 0, receivedDay: 1, expiryDay: 100, ...changes,
})
const shelfLot = (changes: Partial<OwnedShelfLot> = {}): OwnedShelfLot => OwnedShelfLotSchema.parse({
  ...lot(), id: 'owned', location: { kind: 'OWNED_SHELF', companyId: 'company', siteId: 'site' }, ...changes,
})
const channelState = (changes: Partial<CompanyChannelState> = {}): CompanyChannelState => CompanyChannelStateSchema.parse({
  companyId: 'company', retailSites: [{
    siteId: site.id, companyId: 'company', status: 'OPEN', signedWeek: 1, activationWeek: 2, closedWeek: null,
    openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd,
  }], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [], ...changes,
})
const value = (lots: readonly RetailLot[]) => lots.reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd) + BigInt(row.costRemainderVnd), 0n)
const stock = (lots: readonly RetailLot[]) => lots.reduce((sum, row) => sum + row.qty, 0)
const balances = (inventory = 840000, cash = 1000000): MatchState['ledgerBalances'] => [{
  companyId: 'company', balances: Object.fromEntries(AccountSchema.options.map(account => [account,
    account === 'cash' ? cash : account === 'inventory' ? inventory : account === 'equity' ? -cash - inventory : 0,
  ])) as MatchState['ledgerBalances'][number]['balances'],
}]
const transfer = (changes: Partial<Parameters<typeof transferOwnedStock>[0]> = {}) => ({
  inventoryLots: [lot()], channels: channelState(), site, sku, category, day: 8,
  direction: 'TO_SHELF' as const, warehouseRegionId: 'region', qty: 40, pickingRemainingPacks: 100,
  rotation: 'FIFO' as const, movementId: 'move', ...changes,
})
const sale = (changes: Partial<Parameters<typeof sellOwnedShelf>[0]> = {}) => ({
  channels: channelState({ ownedShelfLots: [shelfLot()] }), site, day: 8, skuId: sku.id,
  qty: 25, unitPriceVnd: 10000, cashVnd: 1000000, ledgerBalances: balances(), serviceUsedPacks: 0,
  rotation: 'FIFO' as const, txId: 'sale', ...changes,
})
function freeze<T>(item: T): T {
  if (item && typeof item === 'object') {
    Object.values(item).forEach(freeze)
    Object.freeze(item)
  }
  return item
}

// Fixed fixtures have seed 0; no market RNG or demand generation belongs in this inventory module.
function test(name: string, run: () => void) {
  it(name, () => {
    try { run() } catch (error) {
      console.error(`ERROR ${name} seed=0 week=2`)
      throw error
    }
  })
}

describe('retail inventory and accounting', () => {
  test('M02 recognizes wholesale once, retail on payment, and 85 packs of attributed sell-out', () => {
    const initial = freeze([lot()])
    const gt = moveToShelf(initial, 'company', 'outlet', 'sku', 100, 8, () => 'gt')
    const wholesale = [
      entry('wholesale', 2, 1, 'GT accepted sell-in', saleOnCredit('company', 800000)),
      entry('wholesale-cost', 2, 1, 'GT COGS', costOfSale('company', 600000)),
    ]
    const afterWholesale = applyRetailEntries(balances(), wholesale)
    const moved = transferOwnedStock(freeze(transfer({ inventoryLots: gt })))
    expect(moved.movedCostVnd).toBe(240000)
    expect(value(moved.inventoryLots) + value(moved.channels.ownedShelfLots)).toBe(value(gt))
    expect(moved.channels.ownedShelfLots[0]).toMatchObject({ owner: { kind: 'COMPANY', companyId: 'company' }, supplierCompanyId: null })
    expect(afterWholesale[0].balances.revenue).toBe(-800000)
    const gtSale = sellGtShelf({ inventoryLots: moved.inventoryLots, outletId: 'outlet', skuId: 'sku',
      supplierCompanyId: 'company', qty: 60, day: 8, unitPriceVnd: 10000, rotation: 'FIFO' })
    expect(gtSale.entries).toEqual([])
    expect(gtSale.inventoryLots[0]).toMatchObject({ qty: 40, owner: { kind: 'OUTLET', outletId: 'outlet' }, supplierCompanyId: 'company' })
    const ownSale = sellOwnedShelf(freeze(sale({ channels: moved.channels, ledgerBalances: afterWholesale })))
    expect(ownSale.revenueVnd).toBe(250000)
    expect(ownSale.cashVnd).toBe(1250000)
    expect(ownSale.costVnd).toBe(150000)
    expect(ownSale.channels.ownedShelfLots[0].qty).toBe(15)
    expect(gtSale.qty + ownSale.qty).toBe(85)
    expect(gtSale.shelfValueVnd + ownSale.shelfValueVnd).toBe(850000)
    expect(ownSale.ledgerBalances[0].balances).toMatchObject({
      revenue: -1050000, cogs: 750000, inventory: 90000, receivable: 800000, cash: 1250000,
    })
    expect(ownSale.entries.every(isBalanced)).toBe(true)
    expect(Object.values(ownSale.ledgerBalances[0].balances).reduce((sum, n) => sum + n, 0)).toBe(0)
    expect(initial[0].qty).toBe(140)
  })

  test('internal round trip preserves cost, original receipt, shelf life, and company ownership', () => {
    const input = freeze(transfer({ inventoryLots: [lot({ qty: 3, unitCostVnd: 3, costRemainderVnd: 1 })], qty: 2 }))
    const first = transferOwnedStock(input)
    expect(first.channels.ownedShelfLots[0]).toMatchObject({ qty: 2, costRemainderVnd: 0, receivedDay: 1, expiryDay: 100 })
    const returned = transferOwnedStock(freeze(transfer({ ...first, direction: 'TO_WAREHOUSE', movementId: 'return', qty: 2 })))
    expect(returned.channels.ownedShelfLots).toEqual([])
    expect(value(returned.inventoryLots)).toBe(10n)
    expect(stock(returned.inventoryLots)).toBe(3)
    expect(returned.pickingRemainingPacks).toBe(96)
    expect(returned.inventoryLots.every(row => row.owner.kind === 'COMPANY')).toBe(true)
  })

  test('closed sites retain stock that can be moved back, but cannot receive or sell stock', () => {
    const channels = channelState({ ownedShelfLots: [shelfLot({ qty: 10 })] })
    channels.retailSites[0] = { ...channels.retailSites[0], status: 'CLOSED', closedWeek: 2 }
    expect(() => transferOwnedStock(transfer({ channels }))).toThrow('not open')
    expect(() => sellOwnedShelf(sale({ channels }))).toThrow('not open')
    const result = transferOwnedStock(transfer({ channels, qty: 10, direction: 'TO_WAREHOUSE' }))
    expect(result.channels.ownedShelfLots).toEqual([])
    expect(stock(result.inventoryLots)).toBe(150)
  })

  test('signed stores operate without a continuing technology-star prerequisite', () => {
    expect(transferOwnedStock(transfer()).channels.ownedShelfLots[0].qty).toBe(40)
    expect(sellOwnedShelf(sale()).qty).toBe(25)
  })

  test('FIFO and FEFO select distinct lots with deterministic id ties', () => {
    const input = freeze([lot({ id: 'old', receivedDay: 1, expiryDay: 100 }), lot({ id: 'soon', receivedDay: 2, expiryDay: 20 })])
    expect(consumeRetailStock(input, () => true, 1, 8, 'FIFO').picks[0].lot.id).toBe('old')
    expect(consumeRetailStock(input, () => true, 1, 8, 'FEFO').picks[0].lot.id).toBe('soon')
    const ties = [lot({ id: 'z' }), lot({ id: 'a' })]
    expect(consumeRetailStock(ties, () => true, 1, 8, 'FIFO').picks[0].lot.id).toBe('a')
    expect(consumeRetailStock([...ties].reverse(), () => true, 1, 8, 'FEFO').picks[0].lot.id).toBe('a')
  })

  test('partial and final picks conserve every pack and rounding đồng', () => {
    for (let qty = 1; qty <= 12; qty++) for (let remainder = 0; remainder <= 12; remainder++) {
      const original = shelfLot({ qty, unitCostVnd: 3, costRemainderVnd: remainder })
      let lots = [original]
      let consumedCost = 0n
      for (let left = qty; left > 0; left--) {
        const next = consumeRetailStock(lots, () => true, 1, 8, 'FIFO')
        consumedCost += BigInt(next.costVnd)
        expect(value(next.lots) + consumedCost).toBe(value([original]))
        expect(stock(next.lots)).toBe(left - 1)
        lots = next.lots
      }
      expect(consumedCost).toBe(value([original]))
    }
  })

  test('stock helper reports shortage without taking expired, future or filtered-out stock', () => {
    const lots = [lot({ id: 'expired', expiryDay: 7 }), lot({ id: 'future', receivedDay: 9 }), lot({ id: 'boundary', expiryDay: 8, qty: 1 }), lot({ id: 'excluded' })]
    const result = consumeRetailStock(freeze(lots), row => row.id !== 'excluded', 3, 8, 'FEFO')
    expect(result.shortBy).toBe(2)
    expect(result.picks.map(pick => pick.lot.id)).toEqual(['boundary'])
    expect(result.lots.map(row => row.id)).toEqual(['expired', 'future', 'excluded'])
  })

  test('owned sale cannot sell warehouse or GT stock, oversell, or sell again after consumption', () => {
    expect(() => sellOwnedShelf(sale({ channels: channelState() }))).toThrow('Insufficient owned shelf stock')
    expect(() => sellOwnedShelf(sale({ qty: 141 }))).toThrow()
    const first = sellOwnedShelf(sale({ qty: 100 }))
    expect(() => sellOwnedShelf(sale({ channels: first.channels, qty: 41 }))).toThrow('Insufficient owned shelf stock')
    expect(() => sellOwnedShelf(sale({ channels: channelState({ ownedShelfLots: [shelfLot({ expiryDay: 7 })] }) }))).toThrow('Insufficient owned shelf stock')
  })

  test('site-wide shelf and service limits count other SKUs and prior sales', () => {
    const channels = channelState({ ownedShelfLots: [shelfLot({ skuId: 'other', qty: 190 })] })
    expect(() => transferOwnedStock(transfer({ channels, qty: 11 }))).toThrow('shelf capacity')
    expect(transferOwnedStock(transfer({ channels, qty: 10 })).channels.ownedShelfLots).toHaveLength(2)
    expect(() => sellOwnedShelf(sale({ serviceUsedPacks: 76 }))).toThrow('service capacity')
    expect(sellOwnedShelf(sale({ serviceUsedPacks: 75 })).serviceUsedPacks).toBe(100)
  })

  test('shared picking balance is decremented and cannot be reused as a separate channel allowance', () => {
    const first = transferOwnedStock(transfer({ pickingRemainingPacks: 50 }))
    expect(first.pickingRemainingPacks).toBe(10)
    expect(() => transferOwnedStock(transfer({ ...first, movementId: 'second', qty: 11 }))).toThrow('picking capacity')
    expect(() => transferOwnedStock(transfer({ pickingRemainingPacks: -1 }))).toThrow()
  })

  test('transfers reject outlet-owned GT stock and other companies, regions and SKUs', () => {
    const gt = moveToShelf([lot()], 'company', 'outlet', 'sku', 140, 8, () => 'gt')
    expect(() => transferOwnedStock(transfer({ inventoryLots: gt }))).toThrow('company-owned stock')
    const other = lot({ owner: { kind: 'COMPANY', companyId: 'other' }, location: { kind: 'WAREHOUSE', companyId: 'other', regionId: 'region' } })
    expect(() => transferOwnedStock(transfer({ inventoryLots: [other] }))).toThrow('company-owned stock')
    expect(() => transferOwnedStock(transfer({ warehouseRegionId: 'other' }))).toThrow('company-owned stock')
    expect(() => transferOwnedStock(transfer({ sku: { ...sku, id: 'other' } }))).toThrow('company-owned stock')
  })

  test('site signature, activation and handling are validated before movement', () => {
    expect(() => transferOwnedStock(transfer({ channels: channelState({ retailSites: [] }) }))).toThrow('not signed')
    expect(() => transferOwnedStock(transfer({ day: 7 }))).toThrow('not open')
    const building = channelState()
    building.retailSites[0].status = 'BUILDING'
    expect(() => transferOwnedStock(transfer({ channels: building }))).toThrow('not open')
    expect(() => transferOwnedStock(transfer({ category: { ...category, storage: 'frozen' } }))).toThrow('storage')
    expect(() => transferOwnedStock(transfer({ category: { ...category, id: 'C02' } }))).toThrow('category mismatch')
  })

  test('global inventory ids and deterministic generated movement ids cannot collide', () => {
    expect(() => transferOwnedStock(transfer({ inventoryLots: [lot(), lot()] }))).toThrow('Duplicate')
    expect(() => transferOwnedStock(transfer({ channels: channelState({ ownedShelfLots: [shelfLot({ id: 'warehouse' })] }) }))).toThrow('Duplicate')
    expect(() => transferOwnedStock(transfer({ inventoryLots: [lot({ id: 'move-0' })] }))).toThrow('Duplicate')
    expect(() => transferOwnedStock(transfer({ movementId: 'x'.repeat(80) }))).toThrow()
  })

  test('multiple source lots retain individual costs and deterministic generated ids', () => {
    const input = transfer({ inventoryLots: [lot({ id: 'b', qty: 2, costRemainderVnd: 1 }), lot({ id: 'a', qty: 2, costRemainderVnd: 2 })], qty: 4 })
    const result = transferOwnedStock(freeze(input))
    expect(result.inventoryLots).toEqual([])
    expect(result.channels.ownedShelfLots.map(row => [row.id, row.costRemainderVnd])).toEqual([['move-0', 2], ['move-1', 1]])
    expect(value(result.channels.ownedShelfLots)).toBe(value(input.inventoryLots))
    expect(transferOwnedStock(input)).toEqual(result)
  })

  test('week 52 is supported with weekday-correct ledger postings', () => {
    const result = sellOwnedShelf(sale({ day: 364, channels: channelState({ ownedShelfLots: [shelfLot({ expiryDay: 400 })] }) }))
    expect(result.entries[0]).toMatchObject({ week: 52, day: 7 })
    expect(() => sellOwnedShelf(sale({ day: 365 }))).toThrow()
  })

  test('zero revenue and zero cost never create invalid zero-sided ledger lines', () => {
    const free = sellOwnedShelf(sale({ unitPriceVnd: 0 }))
    expect(free.entries[0].lines.map(line => line.account)).toEqual(['cogs', 'inventory'])
    expect(free.cashVnd).toBe(1000000)
    const noCost = channelState({ ownedShelfLots: [shelfLot({ unitCostVnd: 0 })] })
    expect(sellOwnedShelf(sale({ channels: noCost })).entries[0].lines.map(line => line.account)).toEqual(['cash', 'revenue'])
    expect(sellOwnedShelf(sale({ channels: noCost, unitPriceVnd: 0 })).entries).toEqual([])
  })

  test('GT keeps supplier attribution and never posts distributor retail revenue or COGS', () => {
    const gt = moveToShelf([lot()], 'company', 'outlet', 'sku', 140, 8, () => 'gt')
    const rival = { ...gt[0], id: 'rival', supplierCompanyId: 'rival' }
    const input = { inventoryLots: freeze([...gt, rival]), outletId: 'outlet', skuId: 'sku', supplierCompanyId: 'company',
      qty: 60, day: 8, unitPriceVnd: 10000, rotation: 'FEFO' as const }
    const result = sellGtShelf(input)
    expect(result).toMatchObject({ supplierCompanyId: 'company', qty: 60, shelfValueVnd: 600000, entries: [] })
    expect(result.inventoryLots.find(row => row.id === 'rival')).toEqual(rival)
    expect(() => sellGtShelf({ ...input, supplierCompanyId: 'unknown' })).toThrow('attributed GT')
    expect(() => sellGtShelf({ ...input, qty: 141 })).toThrow('attributed GT')
  })

  test('money, pack and aggregate cost overflow are rejected atomically', () => {
    expect(() => sellOwnedShelf(sale({ unitPriceVnd: Number.MAX_SAFE_INTEGER }))).toThrow('overflow')
    expect(() => sellOwnedShelf(sale({ cashVnd: Number.MAX_SAFE_INTEGER }))).toThrow('overflow')
    const costly = [lot({ id: 'a', qty: 1, unitCostVnd: Number.MAX_SAFE_INTEGER }), lot({ id: 'b', qty: 1, unitCostVnd: 1 })]
    expect(() => consumeRetailStock(costly, () => true, 2, 8, 'FIFO')).toThrow('overflow')
    expect(() => splitRetailLot(lot(), Number.MAX_SAFE_INTEGER + 1)).toThrow()
    expect(() => splitRetailLot(lot(), 0)).toThrow()
    expect(() => splitRetailLot(lot(), 141)).toThrow('Insufficient')
    expect(() => consumeRetailStock([lot({ costRemainderVnd: Number.MAX_SAFE_INTEGER })], () => true, 1, 8, 'FIFO')).toThrow()
  })

  test('ledger helper validates entries, companies and overflow without mutating its input', () => {
    const original = freeze(balances())
    const valid = entry('tx', 2, 1, 'Test', saleOnCredit('company', 1))
    expect(applyRetailEntries(original, [valid])[0].balances.receivable).toBe(1)
    expect(original[0].balances.receivable).toBe(0)
    expect(() => applyRetailEntries(original, [valid, valid])).toThrow('Duplicate transaction')
    expect(() => applyRetailEntries([...original, ...original], [valid])).toThrow('Duplicate ledger')
    expect(() => applyRetailEntries([], [valid])).toThrow('Missing ledger')
    expect(() => applyRetailEntries(original, [{ ...valid, lines: [valid.lines[0]] }])).toThrow()
    const max = balances()
    max[0].balances.receivable = Number.MAX_SAFE_INTEGER
    expect(() => applyRetailEntries(max, [valid])).toThrow('Ledger overflow')
  })

  test('untrusted fractional, negative, malformed and unknown values fail validation', () => {
    expect(() => transferOwnedStock(transfer({ qty: 1.5 }))).toThrow()
    expect(() => sellOwnedShelf(sale({ unitPriceVnd: -1 }))).toThrow()
    expect(() => consumeRetailStock([lot()], () => true, 1, -1, 'FIFO')).toThrow()
    expect(() => consumeRetailStock([lot()], () => true, 1, 8, 'RANDOM' as 'FIFO')).toThrow('rotation')
    expect(() => transferOwnedStock(transfer({ direction: 'OTHER' as 'TO_SHELF' }))).toThrow('direction')
    expect(() => sellOwnedShelf(sale({ txId: 'bad/id' }))).toThrow()
    expect(() => transferOwnedStock(transfer({ inventoryLots: [{ ...lot(), unexpected: true } as InventoryLot] }))).toThrow()
    expect(() => sellOwnedShelf(sale({ channels: channelState({ ownedShelfLots: [shelfLot({ skuId: 'other' })] }) }))).toThrow('shelf stock')
  })
})
