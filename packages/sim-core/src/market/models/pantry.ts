import { z } from 'zod'
import { IdSchema, MarketMemorySchema, QtySchema, SimulationDaySchema } from '@tc/contracts'
import type { Content, MarketMemory } from '@tc/contracts'
import { compare, safe, valueVnd } from '../allocation.ts'

const NeedSchema = z.strictObject({
  cohortId: IdSchema, categoryId: IdSchema, day: SimulationDaySchema, units: QtySchema,
  comparisonGroupId: IdSchema.optional(),
})
export type PantryNeed = z.infer<typeof NeedSchema>
type PantryLot = MarketMemory['pantry'][number]

const DaySchema = SimulationDaySchema.min(1)
const PurchaseSchema = z.strictObject({
  day: DaySchema, endDay: DaySchema, cohortId: IdSchema, skuId: IdSchema,
  maxQty: QtySchema, expiryDay: SimulationDaySchema,
  futureNeeds: z.array(NeedSchema),
})
export type PantryPurchase = z.infer<typeof PurchaseSchema>

const key = (cohortId: string, categoryId: string, day: number, group?: string) => JSON.stringify([cohortId, categoryId, day, ...(group === undefined ? [] : [group])])
// The contract has no lot→debit link; the due day in our private lot IDs preserves that link across saves.
function dueDay(lot: PantryLot): number {
  const match = /^pantry_([1-9]\d*)_(0|[1-9]\d*)$/.exec(lot.id)
  if (!match) throw new RangeError('Unknown pantry lot ID format')
  return DaySchema.parse(Number(match[1]))
}

function snapshot(content: Content, memory?: MarketMemory) {
  const next = MarketMemorySchema.parse(memory ?? { pantry: [], futureDemandDebits: [], deferredNeeds: [], loyalty: [] })
  const skus = new Map(content.skus.map(sku => [sku.id, sku]))
  const cohorts = new Map(content.cohorts.map(cohort => [cohort.id, cohort]))
  const categories = new Set(content.categories.map(category => category.id))
  const rules = new Map(content.market?.categories.map(row => [row.categoryId, row.pantry]) ?? [])
  const expected = new Map<string, number>()
  for (const lot of next.pantry) {
    const sku = skus.get(lot.skuId)
    const due = dueDay(lot)
    const rule = sku && rules.get(sku.categoryId)
    if (!sku || !cohorts.has(lot.cohortId) || !rule || due <= lot.receivedDay
      || due > lot.receivedDay + rule.maxWeeks * 7 || due >= lot.expiryDay
      || lot.expiryDay > lot.receivedDay + sku.expiryDays) {
      throw new RangeError('Invalid pantry reference or reservation window')
    }
    const id = key(lot.cohortId, sku.categoryId, due)
    expected.set(id, safe((expected.get(id) ?? 0) + valueVnd(lot.qty, sku.pack.standardUnits)))
  }
  if (expected.size !== next.futureDemandDebits.length || next.futureDemandDebits.some(row =>
    expected.get(key(row.cohortId, row.categoryId, row.day)) !== row.units)) {
    throw new RangeError('Pantry stock and future demand debits disagree')
  }
  const validateNeeds = (rows: PantryNeed[]) => {
    const parsed = z.array(NeedSchema).parse(rows)
    const seen = new Set<string>()
    for (const row of parsed) {
      const id = key(row.cohortId, row.categoryId, row.day, row.comparisonGroupId)
      const scoped = cohorts.get(row.cohortId)?.weeklyDemandByGroupMilliUnits !== undefined
      if (!cohorts.has(row.cohortId) || !categories.has(row.categoryId) || seen.has(id)
        || scoped !== (row.comparisonGroupId !== undefined)
        || (scoped && !content.skus.some(sku => sku.categoryId === row.categoryId
          && (sku.choice?.comparisonGroupId ?? sku.categoryId) === row.comparisonGroupId))) {
        throw new RangeError('Unknown or duplicate pantry need')
      }
      seen.add(id)
    }
    return parsed.sort((a, b) => a.day - b.day || compare(a.cohortId, b.cohortId) || compare(a.categoryId, b.categoryId)
      || compare(a.comparisonGroupId ?? '', b.comparisonGroupId ?? ''))
  }
  const finish = () => {
    const debits = new Map<string, MarketMemory['futureDemandDebits'][number]>()
    for (const lot of next.pantry) {
      const categoryId = skus.get(lot.skuId)!.categoryId
      const day = dueDay(lot)
      const id = key(lot.cohortId, categoryId, day)
      const units = safe((debits.get(id)?.units ?? 0) + valueVnd(lot.qty, skus.get(lot.skuId)!.pack.standardUnits))
      debits.set(id, { cohortId: lot.cohortId, categoryId, day, units })
    }
    next.pantry.sort((a, b) => compare(a.id, b.id))
    next.futureDemandDebits = [...debits.values()].sort((a, b) => a.day - b.day
      || compare(a.cohortId, b.cohortId) || compare(a.categoryId, b.categoryId))
    return next
  }
  return { next, skus, cohorts, rules, validateNeeds, finish }
}

/**
 * New-model hook only: call once at the start of each consecutive absolute day, before choice.
 * Needs are today's cohort totals in standard units, after demand modifiers, before pantry debits.
 * Whole packs are consumed on their reserved day; expiry is exclusive, like runner shelf expiry.
 * Weekly decay is floor(packs × bps / 10000) on each seventh day since receipt, before consumption.
 * Spoiled reservations are cancelled, so wasted stock never suppresses a later purchase.
 * Other model memory is preserved; absent legacy memory is not wired/materialized by this module.
 */
export function advancePantryDay(input: {
  day: number; content: Content; memory?: MarketMemory; needs: PantryNeed[]
}): { memory: MarketMemory; needs: PantryNeed[]; consumed: PantryLot[]; discarded: PantryLot[] } {
  const day = DaySchema.parse(input.day)
  const state = snapshot(input.content, input.memory)
  const needs = state.validateNeeds(input.needs)
  if (needs.some(row => row.day !== day)) throw new RangeError('Pantry needs must be for today')
  const byKey = new Map(needs.map(row => [key(row.cohortId, row.categoryId, day, row.comparisonGroupId), row]))
  const consumed: PantryLot[] = [], discarded: PantryLot[] = [], retained: PantryLot[] = []
  for (const lot of state.next.pantry.sort((a, b) => a.expiryDay - b.expiryDay || compare(a.id, b.id))) {
    if (lot.receivedDay >= day || dueDay(lot) < day) throw new RangeError('Advance pantry on consecutive days before purchases')
    if (lot.expiryDay <= day) {
      discarded.push({ ...lot })
      continue
    }
    const sku = state.skus.get(lot.skuId)!
    const rule = state.rules.get(sku.categoryId)!
    const decay = (day - lot.receivedDay) % 7 === 0
      ? Number(BigInt(lot.qty) * BigInt(rule.weeklyDecayBps) / 10_000n) : 0
    if (decay) {
      discarded.push({ ...lot, qty: decay })
      lot.qty -= decay
    }
    if (!lot.qty) continue
    if (dueDay(lot) === day) {
      const group = state.cohorts.get(lot.cohortId)!.weeklyDemandByGroupMilliUnits
        ? sku.choice?.comparisonGroupId ?? sku.categoryId : undefined
      const need = byKey.get(key(lot.cohortId, sku.categoryId, day, group))
      const qty = Math.min(lot.qty, Math.floor((need?.units ?? 0) / sku.pack.standardUnits))
      if (qty) {
        consumed.push({ ...lot, qty })
        need!.units -= valueVnd(qty, sku.pack.standardUnits)
      }
      // Unused reservations return to demand rather than surviving beyond their promised occasion.
      if (qty < lot.qty) discarded.push({ ...lot, qty: lot.qty - qty })
    } else retained.push(lot)
  }
  state.next.pantry = retained
  return { memory: state.finish(), needs, consumed, discarded }
}

/**
 * Reserve at most maxQty extra packs against explicit projected future consumption (no RNG look-ahead).
 * Call AFTER advancePantryDay. maxQty must already fit actual shelf stock, wallet and transaction cap;
 * the caller records the returned qty as an ordinary sale and uses the returned memory atomically.
 * Capacity uses pack.capacityUnits per household; demand/debits use pack.standardUnits per cohort.
 * No rules / maxWeeks=0 means no stockpiling. Only full future packs are borrowed; no fractional lots.
 */
export function stockpilePantry(input: PantryPurchase & { content: Content; memory?: MarketMemory }): {
  qty: number; memory: MarketMemory
} {
  const { content, memory, ...request } = input
  return preparePantryStockpiling(content, memory)(request)
}

/** A day's extra purchases share one validated, privately owned memory snapshot. */
export function preparePantryStockpiling(content: Content, memory?: MarketMemory) {
  const state = snapshot(content, memory)
  return (request: PantryPurchase) => reservePantry(state, PurchaseSchema.parse(request))
}

function reservePantry(state: ReturnType<typeof snapshot>, purchase: PantryPurchase): { qty: number; memory: MarketMemory } {
  const { day, endDay, cohortId, skuId, expiryDay } = purchase
  const sku = state.skus.get(skuId), cohort = state.cohorts.get(cohortId)
  if (!sku || !cohort) throw new RangeError('Unknown pantry buyer or SKU')
  const futureNeeds = state.validateNeeds(purchase.futureNeeds)
  if (endDay < day || futureNeeds.some(row => row.day <= day || row.day > endDay)
    || state.next.pantry.some(lot => dueDay(lot) <= day || lot.receivedDay > day)) {
    throw new RangeError('Invalid pantry purchase day or future needs')
  }
  const rule = state.rules.get(sku.categoryId)
  if (!rule || !rule.maxWeeks || expiryDay <= day || !purchase.maxQty) return { qty: 0, memory: state.finish() }
  const lastDay = Math.min(endDay, day + rule.maxWeeks * 7, expiryDay - 1, day + sku.expiryDays - 1)
  const capacity = valueVnd(rule.capacityUnitsPerHousehold, cohort.count)
  const occupied = state.next.pantry.filter(lot => lot.cohortId === cohortId
    && state.skus.get(lot.skuId)!.categoryId === sku.categoryId)
    .reduce((total, lot) => safe(total + valueVnd(lot.qty, state.skus.get(lot.skuId)!.pack.capacityUnits)), 0)
  let remaining = Math.min(purchase.maxQty, Math.floor(Math.max(0, capacity - occupied) / sku.pack.capacityUnits))
  let qty = 0, serial = 0
  const usedIds = new Set(state.next.pantry.map(lot => lot.id))
  const group = cohort.weeklyDemandByGroupMilliUnits ? sku.choice?.comparisonGroupId ?? sku.categoryId : undefined
  const debits = new Map<string, number>()
  for (const lot of state.next.pantry) {
    const source = state.skus.get(lot.skuId)!
    if (lot.cohortId !== cohortId || source.categoryId !== sku.categoryId
      || (group !== undefined && (source.choice?.comparisonGroupId ?? source.categoryId) !== group)) continue
    const id = key(cohortId, sku.categoryId, dueDay(lot))
    debits.set(id, safe((debits.get(id) ?? 0) + valueVnd(lot.qty, source.pack.standardUnits)))
  }
  for (const need of futureNeeds) {
    if (!remaining) break
    if (need.cohortId !== cohortId || need.categoryId !== sku.categoryId || need.day > lastDay
      || need.comparisonGroupId !== group) continue
    const reserved = debits.get(key(cohortId, sku.categoryId, need.day)) ?? 0
    const packs = Math.min(remaining, Math.floor(Math.max(0, need.units - reserved) / sku.pack.standardUnits))
    if (!packs) continue
    const actualExpiry = Math.min(expiryDay, day + sku.expiryDays)
    const existing = state.next.pantry.find(lot => lot.cohortId === cohortId && lot.skuId === skuId
      && lot.receivedDay === day && lot.expiryDay === actualExpiry && dueDay(lot) === need.day)
    if (existing) existing.qty = safe(existing.qty + packs)
    else {
      while (usedIds.has(`pantry_${need.day}_${serial}`)) serial++
      const id = `pantry_${need.day}_${serial++}`
      usedIds.add(id)
      state.next.pantry.push({ id, cohortId, skuId, qty: packs, receivedDay: day, expiryDay: actualExpiry })
    }
    qty = safe(qty + packs)
    remaining -= packs
  }
  return { qty, memory: state.finish() }
}
