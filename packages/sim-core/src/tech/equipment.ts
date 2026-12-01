import { z } from 'zod'
import {
  IdSchema, MoneyVndSchema, TechCommandSchema, TechContentSchema, TechMatchStateSchema,
  type TechCompanyState, type TechContent, type TechEffect, type TechFamily,
  type TechMatchState, type TechOwnedProduct, type TechOwnerProjection,
} from '@tc/contracts'
import { sellTechInventory, type TechInventoryUpdate } from './inventory.ts'

type EquipmentInput = {
  company: TechCompanyState
  content: TechContent
  durationWeeks: TechMatchState['durationWeeks']
}
export type TechEquipmentInput = EquipmentInput & {
  applicabilityKeys: string[]
  historyWeeks: number
}
export type TechEquipmentResolution = {
  slotsUsed: number
  slotsTotal: number
  activeProducts: TechOwnedProduct[]
  vendors: TechOwnerProjection['vendors']
}

function readEquipment(input: EquipmentInput) {
  const content = TechContentSchema.parse(input.content)
  const company = TechMatchStateSchema.parse({
    profile: content.profile, durationWeeks: input.durationWeeks, companies: [input.company],
  }).companies[0]!
  for (const owned of company.products) {
    if (!content.products.some(product => product.id === owned.productId)) throw new Error('Unknown owned tech product')
  }
  return { company, content }
}

/** Preparation-only; the caller reconciles shop/focus and retains any sold SKU's ledger payables. */
export function equipTechInventory(input: EquipmentInput & {
  productId: string
  sellReplaced: boolean
  cashVnd: number
}): TechInventoryUpdate & { refundVnd: number; sold: TechOwnedProduct | null } {
  const { company, content } = readEquipment(input)
  const command = TechCommandSchema.parse({ type: 'EQUIP_TECH', productId: input.productId, sellReplaced: input.sellReplaced })
  if (command.type !== 'EQUIP_TECH') throw new Error('Expected equip command')
  const cashVnd = MoneyVndSchema.parse(input.cashVnd)
  const target = company.products.find(product => product.productId === command.productId)
  if (!target) throw new Error('Tech product is not owned')
  const product = content.products.find(product => product.id === target.productId)!
  if (!product.enabled || !content.families.find(family => family.id === target.familyId)!.enabled
    || !content.vendors.find(vendor => vendor.id === target.vendorId)!.enabled) throw new Error('Tech product is not enabled')
  const replaced = company.products.find(product => product.equipped && product.familyId === target.familyId && product.productId !== target.productId)
  const sale = replaced && command.sellReplaced ? sellTechInventory(company, replaced.productId, cashVnd) : null
  const products = (sale?.products ?? company.products).map(product => product.productId === target.productId
    ? { ...product, equipped: true }
    : product.productId === replaced?.productId ? { ...product, equipped: false } : product)
  const equipped = products.filter(product => product.equipped).length
  if (equipped > content.rules.capacitySlots[company.capacityLevel - 1]!) throw new Error('IT capacity exceeded')
  if (products.length - equipped > content.rules.benchSize) throw new Error('Tech bench is full')
  return {
    products, everOwnedActiveFamilies: company.everOwnedActiveFamilies,
    cashVnd: sale?.cashVnd ?? cashVnd, refundVnd: sale?.refundVnd ?? 0, sold: sale?.sold ?? null,
  }
}

/** Draft preview or effective-week snapshot only: resolve must use techProductsForWeek, never the live draft. */
export function resolveTechEquipment(input: TechEquipmentInput): TechEquipmentResolution {
  const { company, content } = readEquipment(input)
  // shortcut: only S3 vendor scopes are implemented here; T292 adds the full Beta scope resolver.
  if (content.profile !== 'S3') throw new Error('Full Beta vendor resolution requires T292')
  const keys = z.array(IdSchema).max(100).parse(input.applicabilityKeys)
  const historyWeeks = z.number().int().min(0).max(52).parse(input.historyWeeks)
  if (historyWeeks >= company.shop.week) throw new Error('Tech prerequisites require completed history only')
  const candidates = company.products.filter(owned => {
    const product = content.products.find(product => product.id === owned.productId)!
    const family = content.families.find(family => family.id === owned.familyId)!
    return owned.equipped && (owned.suspendedFromWeek === null || owned.suspendedFromWeek > company.shop.week)
      && product.enabled && family.enabled && content.vendors.find(vendor => vendor.id === owned.vendorId)!.enabled
      && family.applicability.every(key => keys.includes(key))
  })
  const active = new Set<TechFamily['id']>()
  const meets = (requires: TechEffect['requires']) => requires.minHistoryWeeks <= historyWeeks
    && requires.equippedFamilyIds.every(id => active.has(id))
    && content.families.filter(family => family.kind === 'ACTIVE' && active.has(family.id)).length >= requires.minPaidActiveApps
  // Least fixed point prevents mutually dependent licenses from bootstrapping each other.
  let changed = true
  while (changed) {
    changed = false
    for (const product of candidates) {
      if (!active.has(product.familyId) && meets(content.families.find(family => family.id === product.familyId)!.requires)) {
        active.add(product.familyId)
        changed = true
      }
    }
  }
  const activeProducts = candidates.filter(product => active.has(product.familyId))
  const vendors = content.vendors.filter(vendor => vendor.enabled).map(vendor => {
    const count = activeProducts.filter(product => product.vendorId === vendor.id).length
    const threshold = vendor.thresholds.findLast(threshold => threshold.enabled && threshold.count <= count)
    const effects = threshold?.effects.filter(effect => meets(effect.requires)) ?? []
    return { vendorId: vendor.id, count, activeThreshold: effects.length ? threshold!.count : null, effects }
  })
  return {
    slotsUsed: company.products.filter(product => product.equipped).length,
    slotsTotal: content.rules.capacitySlots[company.capacityLevel - 1]!, activeProducts, vendors,
  }
}

function money(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Tech equipment cost overflow')
  return Number(value)
}

function reducedCost(base: number, effects: TechEffect[], globalCap: number): number {
  let numerator = 1n
  let denominator = 1n
  let cap = globalCap
  for (const effect of effects) {
    numerator *= BigInt(10_000 - effect.value)
    denominator *= 10_000n
    cap = Math.min(cap, effect.cap)
  }
  const cappedRemainder = BigInt(10_000 - cap) * denominator
  const remainder = numerator * 10_000n > cappedRemainder ? numerator * 10_000n : cappedRemainder
  return money(BigInt(base) * remainder / (denominator * 10_000n))
}

/** Cost quote, not billing: upkeep/payables/suspension belong to T273; no invented migration charge (§5.5). */
export function techEquipmentCosts(input: TechEquipmentInput, variableAdminVnd: number) {
  const { company, content } = readEquipment(input)
  const equipment = resolveTechEquipment(input)
  const grossVariableAdminVnd = MoneyVndSchema.parse(variableAdminVnd)
  const grossWeeklyFeeVnd = money(company.products.filter(product => product.equipped).reduce((total, product) => {
    const family = content.families.find(family => family.id === product.familyId)!
    return total + BigInt(family.stars[product.stars - 1]!.weeklyFeeVnd)
  }, 0n))
  const effects = equipment.vendors.flatMap(vendor => vendor.effects)
  const weeklyFeeVnd = reducedCost(grossWeeklyFeeVnd, effects.filter(effect => effect.metric === 'it_fee'), content.rules.caps.costReductionBps)
  const adminVnd = reducedCost(grossVariableAdminVnd, effects.filter(effect => effect.metric === 'admin_cost'), content.rules.caps.costReductionBps)
  return { grossWeeklyFeeVnd, weeklyFeeVnd, grossVariableAdminVnd, variableAdminVnd: adminVnd,
    totalVnd: money(BigInt(weeklyFeeVnd) + BigInt(adminVnd)) }
}
