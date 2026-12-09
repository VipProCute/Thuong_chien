import {
  CategorySchema, CompanyChannelStateSchema, CompanyIdSchema, IdSchema, InventoryLotSchema,
  LedgerBalancesSchema, LedgerEntrySchema, MoneyVndSchema, OutletIdSchema, OwnedShelfLotSchema,
  QtySchema, RegionIdSchema, RetailSiteContentSchema, SimulationDaySchema, SkuIdSchema, SkuSchema,
} from '@tc/contracts'
import type {
  CompanyChannelState, Content, InventoryLot, LedgerEntry, MatchState, OwnedShelfLot,
  RetailSiteContent, Sku,
} from '@tc/contracts'
import { applyEntries } from '../ledger/index.ts'

export type RetailLot = InventoryLot | OwnedShelfLot
export type StockRotation = 'FIFO' | 'FEFO'
type Balances = MatchState['ledgerBalances']

function safe(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Retail value overflow')
  return Number(value)
}

function parseLot<T extends RetailLot>(lot: T): T {
  return (lot.location.kind === 'OWNED_SHELF' ? OwnedShelfLotSchema.parse(lot) : InventoryLotSchema.parse(lot)) as T
}

function uniqueLots(lots: readonly RetailLot[]) {
  if (new Set(lots.map(lot => lot.id)).size !== lots.length) throw new Error('Duplicate inventory lot id')
}

// Match the legacy allocator: a partial pick leaves the rounding remainder on the source lot.
export function splitRetailLot<T extends RetailLot>(input: T, qty: number): { taken: T; remaining: T | null; costVnd: number } {
  const lot = parseLot(input)
  QtySchema.positive().parse(qty)
  return splitValidatedLot(lot, qty)
}

function splitValidatedLot<T extends RetailLot>(lot: T, qty: number): { taken: T; remaining: T | null; costVnd: number } {
  if (qty > lot.qty) throw new Error('Insufficient lot stock')
  const remainder = qty === lot.qty ? lot.costRemainderVnd : 0
  return {
    taken: { ...lot, qty, costRemainderVnd: remainder },
    remaining: qty === lot.qty ? null : { ...lot, qty: lot.qty - qty },
    costVnd: safe(BigInt(qty) * BigInt(lot.unitCostVnd) + BigInt(remainder)),
  }
}

export function consumeRetailStock<T extends RetailLot>(
  input: readonly T[], matches: (lot: T) => boolean, qty: number, day: number, rotation: StockRotation,
): { lots: T[]; picks: { lot: T; costVnd: number }[]; shortBy: number; costVnd: number } {
  QtySchema.parse(qty)
  SimulationDaySchema.parse(day)
  if (rotation !== 'FIFO' && rotation !== 'FEFO') throw new Error('Unknown stock rotation')
  const lots = input.map(parseLot)
  uniqueLots(lots)
  const ordered = lots.filter(lot => lot.qty > 0 && lot.receivedDay <= day && lot.expiryDay >= day && matches(lot))
    .sort((a, b) => (rotation === 'FEFO' ? a.expiryDay - b.expiryDay : 0)
      || a.receivedDay - b.receivedDay || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  let remaining = qty
  let cost = 0n
  const picks: { lot: T; costVnd: number }[] = []
  const replacements = new Map<string, T | null>()
  for (const lot of ordered) {
    if (remaining === 0) break
    const split = splitValidatedLot(lot, Math.min(remaining, lot.qty))
    replacements.set(lot.id, split.remaining)
    picks.push({ lot: split.taken, costVnd: split.costVnd })
    cost += BigInt(split.costVnd)
    remaining -= split.taken.qty
  }
  return {
    lots: lots.flatMap(lot => replacements.has(lot.id) ? replacements.get(lot.id) ?? [] : [lot]),
    picks, shortBy: remaining, costVnd: safe(cost),
  }
}

export function applyRetailEntries(balances: Balances, entries: readonly LedgerEntry[]): Balances {
  const parsed = balances.map(balance => LedgerBalancesSchema.parse(balance))
  if (new Set(parsed.map(balance => balance.companyId)).size !== parsed.length) throw new Error('Duplicate ledger company')
  const postings = entries.map(item => LedgerEntrySchema.parse(item))
  if (new Set(postings.map(item => item.txId)).size !== postings.length) throw new Error('Duplicate transaction id')
  return applyEntries(parsed, postings, item => item.companyId)
}

type StoreContext = { channels: CompanyChannelState; site: RetailSiteContent; day: number }
function storeContext(input: StoreContext, requireOpen: boolean) {
  const channels = input.channels
  const site = RetailSiteContentSchema.parse(input.site)
  const day = SimulationDaySchema.min(1).max(364).parse(input.day)
  const week = Math.floor((day - 1) / 7) + 1
  const signed = channels.retailSites.find(row => row.siteId === site.id)
  if (!signed || signed.signedWeek > week) throw new Error('Site is not signed by company')
  if (requireOpen && (signed.status !== 'OPEN' || signed.activationWeek > week)) throw new Error('Site is not open')
  return { channels, site, day, week }
}

type TransferInput = StoreContext & {
  inventoryLots: readonly InventoryLot[]; sku: Sku; category: Content['categories'][number];
  direction: 'TO_SHELF' | 'TO_WAREHOUSE'; warehouseRegionId: string;
  qty: number; pickingRemainingPacks: number; rotation: StockRotation; movementId: string;
}

export function transferOwnedStock(input: TransferInput) {
  const channels = CompanyChannelStateSchema.parse(input.channels)
  const result = transferStock({ ...input, channels })
  return { ...result, channels: CompanyChannelStateSchema.parse(result.channels) }
}

/** Owns a validated copy so each move/sale need not reparse unrelated online history. */
export function createOwnedRetailDay(input: CompanyChannelState) {
  return createOwnedRetailDayValidated(CompanyChannelStateSchema.parse(input))
}

/** Internal day book for the round's validated channel slice; transitions replace rather than mutate it. */
export function createOwnedRetailDayValidated(input: CompanyChannelState) {
  let channels = input
  return {
    transfer(input: Omit<TransferInput, 'channels'>) {
      const result = transferStock({ ...input, channels })
      channels = result.channels
      return result
    },
    sell(input: Omit<OwnedSaleInput, 'channels'>) {
      const result = sellShelf({ ...input, channels })
      channels = result.channels
      return result
    },
  }
}

// The host passes one shared picking balance to every channel, never a fresh allowance per transfer.
function transferStock(input: TransferInput): {
  inventoryLots: InventoryLot[]; channels: CompanyChannelState; pickingRemainingPacks: number; movedCostVnd: number;
} {
  if (input.direction !== 'TO_SHELF' && input.direction !== 'TO_WAREHOUSE') throw new Error('Unknown stock direction')
  const toShelf = input.direction === 'TO_SHELF'
  const { channels, site, day } = storeContext(input, toShelf)
  const sku = SkuSchema.parse(input.sku)
  const category = CategorySchema.parse(input.category)
  if (sku.categoryId !== category.id) throw new Error('SKU category mismatch')
  const regionId = RegionIdSchema.parse(input.warehouseRegionId)
  const movementId = IdSchema.parse(input.movementId)
  const qty = QtySchema.positive().parse(input.qty)
  const picking = QtySchema.parse(input.pickingRemainingPacks)
  if (qty > picking) throw new Error('Insufficient shared picking capacity')
  const inventoryLots = input.inventoryLots.map(lot => InventoryLotSchema.parse(lot))
  const ids = new Set([...inventoryLots, ...channels.ownedShelfLots].map(lot => lot.id))
  uniqueLots([...inventoryLots, ...channels.ownedShelfLots])
  if (toShelf) {
    if (!site.permittedHandling.includes(category.storage)) throw new Error('Site cannot handle SKU storage')
    const used = channels.ownedShelfLots.filter(lot => lot.location.siteId === site.id)
      .reduce((sum, lot) => sum + BigInt(lot.qty), 0n)
    if (used + BigInt(qty) > BigInt(site.shelfCapacityPacks)) throw new Error('Insufficient owned shelf capacity')
  }
  const source: RetailLot[] = toShelf ? inventoryLots : channels.ownedShelfLots
  const consumed = consumeRetailStock(source, lot => lot.skuId === sku.id && lot.owner.kind === 'COMPANY'
    && lot.owner.companyId === channels.companyId && (toShelf
      ? lot.location.kind === 'WAREHOUSE' && lot.location.regionId === regionId
      : lot.location.kind === 'OWNED_SHELF' && lot.location.siteId === site.id), qty, day, input.rotation)
  if (consumed.shortBy) throw new Error('Insufficient company-owned stock')
  const moved = consumed.picks.map(({ lot }, index) => {
    const id = IdSchema.parse(`${movementId}-${index}`)
    if (ids.has(id)) throw new Error('Duplicate inventory lot id')
    ids.add(id)
    // Preserve original receipt/expiry so internal moves cannot reset FIFO age or shelf life.
    return toShelf ? OwnedShelfLotSchema.parse({
      ...lot, id, owner: { kind: 'COMPANY', companyId: channels.companyId },
      location: { kind: 'OWNED_SHELF', companyId: channels.companyId, siteId: site.id }, supplierCompanyId: null,
    }) : InventoryLotSchema.parse({
      ...lot, id, location: { kind: 'WAREHOUSE', companyId: channels.companyId, regionId },
    })
  })
  const ownedShelfLots = toShelf ? [...channels.ownedShelfLots, ...moved as OwnedShelfLot[]] : consumed.lots as OwnedShelfLot[]
  if (ownedShelfLots.length > 10_000) throw new Error('Too many owned shelf lots')
  return {
    inventoryLots: toShelf ? consumed.lots as InventoryLot[] : [...inventoryLots, ...moved as InventoryLot[]],
    channels: { ...channels, ownedShelfLots },
    pickingRemainingPacks: picking - qty, movedCostVnd: consumed.costVnd,
  }
}

type OwnedSaleInput = StoreContext & {
  skuId: string; qty: number; unitPriceVnd: number; cashVnd: number; ledgerBalances: Balances;
  serviceUsedPacks: number; rotation: StockRotation; txId: string;
}

// Price is an engine-resolved DMS policy input; this primitive does not authorize client prices or create demand.
export function sellOwnedShelf(input: OwnedSaleInput) {
  return sellShelf({ ...input, channels: CompanyChannelStateSchema.parse(input.channels) })
}

function sellShelf(input: OwnedSaleInput): {
  channels: CompanyChannelState; cashVnd: number; ledgerBalances: Balances; entries: LedgerEntry[];
  serviceUsedPacks: number; revenueVnd: number; costVnd: number; shelfValueVnd: number; qty: number;
} {
  const { channels, site, day, week } = storeContext(input, true)
  const skuId = SkuIdSchema.parse(input.skuId)
  const qty = QtySchema.positive().parse(input.qty)
  const price = MoneyVndSchema.parse(input.unitPriceVnd)
  const cash = MoneyVndSchema.parse(input.cashVnd)
  const used = QtySchema.parse(input.serviceUsedPacks)
  if (BigInt(used) + BigInt(qty) > BigInt(site.dailyServiceCapacityPacks)) throw new Error('Insufficient store service capacity')
  const consumed = consumeRetailStock(channels.ownedShelfLots,
    lot => lot.location.siteId === site.id && lot.skuId === skuId, qty, day, input.rotation)
  if (consumed.shortBy) throw new Error('Insufficient owned shelf stock')
  const revenueVnd = safe(BigInt(qty) * BigInt(price))
  const cashVnd = safe(BigInt(cash) + BigInt(revenueVnd))
  const txId = IdSchema.parse(input.txId)
  const lines: LedgerEntry['lines'] = []
  if (revenueVnd > 0) lines.push({ account: 'cash', debit: revenueVnd, credit: 0 }, { account: 'revenue', debit: 0, credit: revenueVnd })
  if (consumed.costVnd > 0) lines.push({ account: 'cogs', debit: consumed.costVnd, credit: 0 }, { account: 'inventory', debit: 0, credit: consumed.costVnd })
  const entries = lines.length ? [LedgerEntrySchema.parse({
    txId, companyId: channels.companyId, week, day: (day - 1) % 7 + 1, cause: 'Owned store consumer sale', lines,
  })] : []
  return {
    channels: { ...channels, ownedShelfLots: consumed.lots }, cashVnd,
    ledgerBalances: applyRetailEntries(input.ledgerBalances, entries), entries,
    serviceUsedPacks: used + qty, revenueVnd, costVnd: consumed.costVnd, shelfValueVnd: revenueVnd, qty,
  }
}

export function sellGtShelf(input: {
  inventoryLots: readonly InventoryLot[]; outletId: string; skuId: string; supplierCompanyId: string;
  qty: number; day: number; unitPriceVnd: number; rotation: StockRotation;
}): { inventoryLots: InventoryLot[]; supplierCompanyId: string; qty: number; shelfValueVnd: number; entries: LedgerEntry[] } {
  const outletId = OutletIdSchema.parse(input.outletId)
  const skuId = SkuIdSchema.parse(input.skuId)
  const supplierCompanyId = CompanyIdSchema.parse(input.supplierCompanyId)
  const qty = QtySchema.positive().parse(input.qty)
  const price = MoneyVndSchema.parse(input.unitPriceVnd)
  const consumed = consumeRetailStock(input.inventoryLots, lot => lot.location.kind === 'SHELF'
    && lot.location.outletId === outletId && lot.skuId === skuId && lot.supplierCompanyId === supplierCompanyId,
  qty, input.day, input.rotation)
  if (consumed.shortBy) throw new Error('Insufficient attributed GT shelf stock')
  // Sell-in already recognized wholesale revenue and COGS; sell-out is attribution only.
  return { inventoryLots: consumed.lots, supplierCompanyId, qty, shelfValueVnd: safe(BigInt(qty) * BigInt(price)), entries: [] }
}
