import {
  MoneyVndSchema, QtySchema, TechCompanyStateSchema, TechMatchStateSchema,
  TechOwnedProductSchema, TechProductIdSchema, mulDivFloor,
} from '@tc/contracts'
import type { TechCompanyState, TechContent, TechMatchState, TechOwnedProduct } from '@tc/contracts'

import { TechContentInputSchema } from './content.ts'

type Duration = TechMatchState['durationWeeks']
type PurchaseKind = 'SHOP' | 'DIRECT_ACTIVE'
export type TechInventoryUpdate = Pick<TechCompanyState, 'products' | 'everOwnedActiveFamilies'> & { cashVnd: number }
export type TechInventoryLock = { effectiveFromWeek: number; products: TechOwnedProduct[] }

type PurchaseInput = {
  company: TechCompanyState
  content: TechContent
  durationWeeks: Duration
  productId: string
  cashVnd: number
  equip: boolean
  kind?: PurchaseKind
}

type PurchaseQuoteInput = Omit<PurchaseInput, 'cashVnd' | 'equip'>

function purchaseContext(input: PurchaseQuoteInput) {
  const content = TechContentInputSchema.parse(input.content)
  const company = TechMatchStateSchema.parse({
    profile: content.profile, durationWeeks: input.durationWeeks, companies: [input.company],
  }).companies[0]!
  const productId = TechProductIdSchema.parse(input.productId)
  const product = content.products.find(row => row.id === productId)
  const family = content.families.find(row => row.id === product?.familyId)
  const vendor = content.vendors.find(row => row.id === product?.vendorId)
  if (!product?.enabled || !family?.enabled || !vendor?.enabled) throw new Error('Tech product is not enabled')
  const owned = company.products.find(row => row.productId === productId)
  const targetStars = (owned?.stars ?? 0) + 1
  if (targetStars > 3) throw new Error('Tech product is already three stars')
  const minWeek = input.durationWeeks === 12 ? content.rules.star3MinWeek.weeks12 : content.rules.star3MinWeek.weeks26And52
  if (targetStars === 3 && company.shop.week < minWeek) throw new Error('Three stars are not yet available')
  const kind = input.kind ?? 'SHOP'
  if (kind !== 'SHOP' && kind !== 'DIRECT_ACTIVE') throw new Error('Unknown tech purchase kind')
  if (kind === 'DIRECT_ACTIVE' && (family.kind !== 'ACTIVE' || owned || company.everOwnedActiveFamilies.includes(family.id as 'dms' | 'erp' | 'hrms'))) {
    throw new Error('Direct purchase requires a first lifetime ACTIVE family purchase')
  }
  const paymentVnd = kind === 'DIRECT_ACTIVE'
    ? mulDivFloor(family.basePriceVnd, content.rules.directFirstActivePriceBps, 10_000)
    : mulDivFloor(family.basePriceVnd, content.rules.purchaseMultipliers[targetStars - 1]!, 1)
  return { company: company, content, product, family, owned, targetStars, paymentVnd }
}

export function techPurchasePrice(input: PurchaseQuoteInput): number {
  return purchaseContext(input).paymentVnd
}

// Trusted engine primitive: the shop validates eligibility/offer terms and reconciles offers before publishing the update.
export function purchaseTechInventory(input: PurchaseInput): TechInventoryUpdate & { paymentVnd: number } {
  const { company, content, product, family, owned, targetStars, paymentVnd } = purchaseContext(input)
  const cashVnd = MoneyVndSchema.parse(input.cashVnd)
  const equip = TechOwnedProductSchema.shape.equipped.parse(input.equip)
  if (cashVnd < paymentVnd) throw new Error('Insufficient cash for tech purchase')
  const equipped = company.products.filter(row => row.equipped)
  if (!owned && company.products.length - equipped.length >= content.rules.benchSize) throw new Error('Tech bench is full')
  const purchased = TechOwnedProductSchema.parse(owned ? {
    ...owned, stars: targetStars, purchasePaymentsVnd: [...owned.purchasePaymentsVnd, paymentVnd],
  } : {
    productId: product.id, familyId: product.familyId, vendorId: product.vendorId, stars: 1,
    purchasePaymentsVnd: [paymentVnd],
    equipped: equip && equipped.length < content.rules.capacitySlots[company.capacityLevel - 1]!
      && !equipped.some(row => row.familyId === product.familyId),
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [],
  })
  const everOwnedActiveFamilies = [...company.everOwnedActiveFamilies]
  if (family.kind === 'ACTIVE') {
    const id = family.id as 'dms' | 'erp' | 'hrms'
    if (!everOwnedActiveFamilies.includes(id)) everOwnedActiveFamilies.push(id)
  }
  return {
    products: owned ? company.products.map(row => row.productId === product.id ? purchased : row) : [...company.products, purchased],
    everOwnedActiveFamilies, cashVnd: cashVnd - paymentVnd, paymentVnd,
  }
}

export function techSaleRefund(product: TechOwnedProduct): number {
  const parsed = TechOwnedProductSchema.parse(product)
  const total = parsed.purchasePaymentsVnd.reduce((sum, payment) => sum + BigInt(payment), 0n)
  return mulDivFloor(Number(total), 4000, 10_000)
}

// Preparation-only; the caller retains the sold SKU's linked ledger payables, consumes no offers and clears/reprices focus/offers.
export function sellTechInventory(company: TechCompanyState, productId: string, cashVnd: number): TechInventoryUpdate & { refundVnd: number; sold: TechOwnedProduct } {
  const parsed = TechCompanyStateSchema.parse(company)
  const id = TechProductIdSchema.parse(productId)
  const cash = MoneyVndSchema.parse(cashVnd)
  const sold = parsed.products.find(row => row.productId === id)
  if (!sold) throw new Error('Tech product is not owned')
  const refundVnd = techSaleRefund(sold)
  const nextCash = BigInt(cash) + BigInt(refundVnd)
  if (nextCash > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Tech sale cash overflow')
  return {
    products: parsed.products.filter(row => row.productId !== id),
    everOwnedActiveFamilies: parsed.everOwnedActiveFamilies, cashVnd: Number(nextCash), refundVnd, sold,
  }
}

export function unequipTechInventory(company: TechCompanyState, productId: string): TechOwnedProduct[] {
  const parsed = TechCompanyStateSchema.parse(company)
  const id = TechProductIdSchema.parse(productId)
  const owned = parsed.products.find(row => row.productId === id)
  if (!owned) throw new Error('Tech product is not owned')
  if (owned.equipped && parsed.products.filter(row => !row.equipped).length >= 8) throw new Error('Tech bench is full')
  return parsed.products.map(row => row.productId === id ? { ...row, equipped: false } : row)
}

export function lockTechInventory(company: TechCompanyState): TechInventoryLock {
  const parsed = TechCompanyStateSchema.parse(company)
  return { effectiveFromWeek: parsed.shop.week + 1, products: parsed.products }
}

// Keep the previous effective portfolio until the boundary; never feed the mutable draft directly into weekly effects.
export function techProductsForWeek(current: readonly TechOwnedProduct[], locked: TechInventoryLock, week: number): TechOwnedProduct[] {
  const boundary = QtySchema.min(2).max(53).parse(locked.effectiveFromWeek)
  const atWeek = QtySchema.min(1).max(53).parse(week)
  const previous = current.map(row => TechOwnedProductSchema.parse(row))
  const next = locked.products.map(row => TechOwnedProductSchema.parse(row))
  return atWeek < boundary ? previous : next
}
