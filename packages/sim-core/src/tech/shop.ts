import { z } from 'zod'
import {
  CompanyIdSchema, IdSchema, MoneyVndSchema, SeedSchema, TechActiveFamilyIdSchema,
  TechCompanyStateSchema, TechMatchStateSchema, TechProductIdSchema, TechShopStateSchema,
  type TechCompanyState, type TechContent, type TechFamily, type TechMatchState, type TechShopState,
} from '@tc/contracts'
import { createRng, seedFor } from '../rng/index.ts'
import { TechContentInputSchema } from './content.ts'

export type TechShopInput = {
  seed: number
  durationWeeks: TechMatchState['durationWeeks']
  content: TechContent
  companyId: TechCompanyState['companyId']
  products: TechCompanyState['products']
  everOwnedActiveFamilies: TechCompanyState['everOwnedActiveFamilies']
  /** Authoritative business/exposure facts; every applicability key is required. */
  applicabilityKeys: string[]
  historyWeeks: number
}
type Offer = TechShopState['offers'][number]
type AvailableOffer = Extract<Offer, { status: 'AVAILABLE' }>
type Terms = Pick<AvailableOffer, 'productId' | 'targetStars' | 'priceVnd'>

const InputSchema = z.strictObject({
  seed: SeedSchema, durationWeeks: TechMatchStateSchema.shape.durationWeeks, content: TechContentInputSchema,
  companyId: CompanyIdSchema, products: TechCompanyStateSchema.shape.products,
  everOwnedActiveFamilies: TechCompanyStateSchema.shape.everOwnedActiveFamilies,
  applicabilityKeys: z.array(IdSchema).max(100), historyWeeks: z.number().int().min(0).max(52),
})
const WeekSchema = z.number().int().min(1).max(52)

function readInput(input: TechShopInput): TechShopInput {
  const parsed = InputSchema.parse(input)
  if (new Set(parsed.products.map(product => product.productId)).size !== parsed.products.length
    || new Set(parsed.everOwnedActiveFamilies).size !== parsed.everOwnedActiveFamilies.length) {
    throw new Error('Duplicate tech ownership/history')
  }
  for (const owned of parsed.products) {
    if (!parsed.content.products.some(product => product.id === owned.productId)) throw new Error('Unknown owned tech product')
    const active = TechActiveFamilyIdSchema.safeParse(owned.familyId)
    if (active.success && !parsed.everOwnedActiveFamilies.includes(active.data)) throw new Error('Missing lifetime ACTIVE ownership')
  }
  return parsed
}

function checkWeek(input: TechShopInput, week: number): void {
  WeekSchema.parse(week)
  if (week > input.durationWeeks) throw new Error('Shop week exceeds match duration')
  const minWeek = input.durationWeeks === 12 ? input.content.rules.star3MinWeek.weeks12 : input.content.rules.star3MinWeek.weeks26And52
  if (week < minWeek && input.products.some(product => product.stars === 3)) throw new Error('Three stars are not yet available')
}

function readShop(input: TechShopInput, shop: TechShopState): TechShopState {
  const parsed = TechShopStateSchema.parse(shop)
  checkWeek(input, parsed.week)
  const minWeek = input.durationWeeks === 12 ? input.content.rules.star3MinWeek.weeks12 : input.content.rules.star3MinWeek.weeks26And52
  if (parsed.week < minWeek && parsed.offers.some(offer => offer.status !== 'EMPTY' && offer.targetStars === 3)) {
    throw new Error('Three-star offers are not yet available')
  }
  return parsed
}

function money(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Tech shop money overflow')
  return Number(value)
}

/** Effective shop tier weights (bps, by tier) for a week: content schedule when present, else the legacy rule. */
export function effectiveTierWeights(content: TechShopInput['content'], week: number): readonly number[] {
  return (content.shopTierWeightsByWeek ?? content.rules.tierWeightsByWeek).findLast(band => band.fromWeek <= week)!.weightsBps
}

function tierWeights(input: TechShopInput, week: number): readonly number[] {
  return effectiveTierWeights(input.content, week)
}

function eligibleProducts(input: TechShopInput, week: number) {
  if (input.historyWeeks >= week) throw new Error('Shop prerequisites require completed history only')
  const { content } = input
  const applicable = (family: TechFamily) => family.enabled && family.applicability.every(key => input.applicabilityKeys.includes(key))
  const enabled = content.products.filter(product => product.enabled
    && content.vendors.some(vendor => vendor.id === product.vendorId && vendor.enabled)
    && applicable(content.families.find(family => family.id === product.familyId)!))
  const activeFamilies = new Set<TechFamily['id']>()
  const prerequisitesMet = (family: TechFamily) => family.requires.minHistoryWeeks <= input.historyWeeks
    && family.requires.equippedFamilyIds.every(id => activeFamilies.has(id))
    && [...activeFamilies].filter(id => TechActiveFamilyIdSchema.safeParse(id).success).length >= family.requires.minPaidActiveApps
  // Least fixed point: mutually dependent or suspended licenses cannot bootstrap prerequisites.
  let changed = true
  while (changed) {
    changed = false
    for (const owned of input.products) {
      if (!owned.equipped || (owned.suspendedFromWeek !== null && owned.suspendedFromWeek <= week)
        || !enabled.some(product => product.id === owned.productId) || activeFamilies.has(owned.familyId)) continue
      const family = content.families.find(family => family.id === owned.familyId)!
      if (prerequisitesMet(family)) {
        activeFamilies.add(family.id)
        changed = true
      }
    }
  }
  const minWeek = input.durationWeeks === 12 ? content.rules.star3MinWeek.weeks12 : content.rules.star3MinWeek.weeks26And52
  return enabled.filter(product => {
    const family = content.families.find(family => family.id === product.familyId)!
    const stars = input.products.find(owned => owned.productId === product.id)?.stars ?? 0
    return prerequisitesMet(family) && stars < 3 && (stars < 2 || week >= minWeek)
  })
}

function terms(input: TechShopInput, productId: string): Terms {
  const product = input.content.products.find(product => product.id === productId)!
  const family = input.content.families.find(family => family.id === product.familyId)!
  const targetStars = ((input.products.find(owned => owned.productId === productId)?.stars ?? 0) + 1) as Terms['targetStars']
  return { productId, targetStars, priceVnd: money(BigInt(family.basePriceVnd) * BigInt(targetStars)) }
}

function invalidate(offer: Offer): Offer {
  return { offerId: offer.offerId, slot: offer.slot, generatedWeek: offer.generatedWeek, refreshIndex: offer.refreshIndex,
    status: 'EMPTY', reason: 'INVALIDATED' }
}

function reconcile(input: TechShopInput, shop: TechShopState): TechShopState {
  const eligible = eligibleProducts(input, shop.week)
  const focusOwned = input.products.some(product => product.productId === shop.focusProductId)
  return TechShopStateSchema.parse({
    ...shop, focusProductId: focusOwned ? shop.focusProductId : null, focusMisses: focusOwned ? shop.focusMisses : 0,
    offers: shop.offers.map(offer => offer.status !== 'AVAILABLE' ? offer
      : eligible.some(product => product.id === offer.productId) ? { ...offer, ...terms(input, offer.productId) } : invalidate(offer)),
  })
}

function generate(input: TechShopInput, shop: TechShopState, preserve?: TechShopState): TechShopState {
  const eligible = eligibleProducts(input, shop.week)
  const weights = tierWeights(input, shop.week)
  const open = eligible.filter(product => weights[input.content.families.find(family => family.id === product.familyId)!.tier - 1]! > 0)
  const focused = open.find(product => product.id === shop.focusProductId)
  const offers: Offer[] = []
  for (let slot = 1; slot <= input.content.rules.shopSlots; slot++) {
    const kept = preserve?.offers[slot - 1]
    if (kept?.status === 'AVAILABLE') {
      offers.push(eligible.some(product => product.id === kept.productId) ? { ...kept, ...terms(input, kept.productId) } : invalidate(kept))
      continue
    }
    const rng = createRng(seedFor(input.seed, `tech-shop:${input.companyId}:refresh:${shop.rerollsUsed}:slot:${slot}`, shop.week))
    const provenance = {
      // Only public company facts enter IDs; the compact hash keeps even 80-character company IDs within IdSchema.
      offerId: `shop_${seedFor(0, input.companyId, 0).toString(16)}_${shop.week}_${shop.rerollsUsed}_${slot}`,
      slot, generatedWeek: shop.week, refreshIndex: shop.rerollsUsed,
    }
    let selected: string | undefined
    if (slot === input.content.rules.focusSlot && focused
      && (shop.focusMisses >= input.content.rules.focusGuaranteeAfterMisses || rng.nextInt(10_000) < input.content.rules.focusChanceBps)) {
      selected = focused.id
    } else {
      const families = input.content.families.filter(family => open.some(product => product.familyId === family.id)
        && (slot !== input.content.rules.activeSlot || family.kind === 'ACTIVE')).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      let choices = families
      if (slot !== input.content.rules.activeSlot && families.length) {
        const tiers = [1, 2, 3, 4].filter(tier => families.some(family => family.tier === tier))
        let roll = rng.nextInt(tiers.reduce((sum, tier) => sum + weights[tier - 1]!, 0))
        const tier = tiers.find(tier => { roll -= weights[tier - 1]!; return roll < 0 })!
        choices = families.filter(family => family.tier === tier)
      }
      if (choices.length) {
        const family = choices[rng.nextInt(choices.length)]!
        const vendors = open.filter(product => product.familyId === family.id).sort((a, b) => a.vendorId < b.vendorId ? -1 : a.vendorId > b.vendorId ? 1 : 0)
        selected = vendors[rng.nextInt(vendors.length)]!.id
      }
    }
    if (slot === input.content.rules.focusSlot && focused) {
      shop.focusMisses = selected === focused.id ? 0 : Math.min(input.content.rules.focusGuaranteeAfterMisses, shop.focusMisses + 1)
    }
    offers.push(selected ? { ...provenance, status: 'AVAILABLE', ...terms(input, selected) }
      : { ...provenance, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })
  }
  return TechShopStateSchema.parse({ ...shop, offers })
}

export function createTechShop(input: TechShopInput, week: number): TechShopState {
  input = readInput(input)
  checkWeek(input, week)
  return generate(input, { week, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0, offers: [] })
}

export function advanceTechShop(input: TechShopInput, previous: TechShopState): TechShopState {
  input = readInput(input)
  previous = readShop(input, previous)
  const week = previous.week + 1
  checkWeek(input, week)
  const focusOwned = input.products.some(product => product.productId === previous.focusProductId)
  return generate(input, { ...previous, week, rerollsUsed: 0, lockedForWeek: null,
    focusProductId: focusOwned ? previous.focusProductId : null, focusMisses: focusOwned ? previous.focusMisses : 0 },
  previous.lockedForWeek === week ? previous : undefined)
}

/** The caller must atomically persist this result with the cash debit; ordinary undo must retain both. */
export function rerollTechShop(input: TechShopInput, shop: TechShopState, cashVnd: number) {
  input = readInput(input)
  shop = reconcile(input, readShop(input, shop))
  MoneyVndSchema.parse(cashVnd)
  const costVnd = input.content.rules.rerollCostVnd
  if (shop.rerollsUsed >= input.content.rules.maxRerollsPerWeek) throw new Error('Weekly reroll limit reached')
  if (cashVnd < costVnd) throw new Error('Insufficient cash for reroll')
  return { shop: generate(input, { ...shop, rerollsUsed: shop.rerollsUsed + 1, lockedForWeek: null }),
    cashVnd: money(BigInt(cashVnd) - BigInt(costVnd)), costVnd }
}

export function lockTechShop(shop: TechShopState, locked: boolean): TechShopState {
  shop = TechShopStateSchema.parse(shop)
  z.boolean().parse(locked)
  return { ...shop, lockedForWeek: locked ? shop.week + 1 : null }
}

export function setTechShopFocus(input: TechShopInput, shop: TechShopState, productId: string | null): TechShopState {
  input = readInput(input)
  shop = readShop(input, shop)
  TechProductIdSchema.nullable().parse(productId)
  if (productId !== null && !input.products.some(product => product.productId === productId)) throw new Error('Focus must be owned')
  return productId === shop.focusProductId ? shop : { ...shop, focusProductId: productId, focusMisses: 0 }
}

/** Call after inventory changes, including sales; never refills or advances RNG/pity. */
export function reconcileTechShop(input: TechShopInput, shop: TechShopState): TechShopState {
  input = readInput(input)
  return reconcile(input, readShop(input, shop))
}

export function quoteTechShopOffer(input: TechShopInput, shop: TechShopState, offerId: string): AvailableOffer {
  input = readInput(input)
  shop = readShop(input, shop)
  IdSchema.parse(offerId)
  const offer = shop.offers.find(offer => offer.offerId === offerId)
  if (!offer || offer.status !== 'AVAILABLE') throw new Error('Offer is not available')
  const live = reconcile(input, shop).offers[offer.slot - 1]!
  if (live.status !== 'AVAILABLE' || live.targetStars !== offer.targetStars || live.priceVnd !== offer.priceVnd) {
    throw new Error('Offer terms are stale or ineligible')
  }
  return live
}

/** Inventory owns the atomic debit/upgrade; pass its accepted post-purchase ownership here. */
export function settleTechShopOffer(input: TechShopInput, shop: TechShopState, offerId: string): TechShopState {
  input = readInput(input)
  shop = readShop(input, shop)
  IdSchema.parse(offerId)
  const offer = shop.offers.find(offer => offer.offerId === offerId)
  if (!offer || offer.status === 'EMPTY') throw new Error('Offer is not available')
  if (offer.status === 'SOLD') return reconcile(input, shop)
  const owned = input.products.find(product => product.productId === offer.productId)
  if (!owned || owned.stars !== offer.targetStars || owned.purchasePaymentsVnd.at(-1) !== offer.priceVnd) {
    throw new Error('Offer settlement requires the accepted purchase')
  }
  return reconcile(input, { ...shop, offers: shop.offers.map(item => item.offerId === offerId ? { ...offer, status: 'SOLD' } : item) })
}

export function quoteDirectActivePurchase(input: TechShopInput, shop: TechShopState, productId: string): Terms {
  input = readInput(input)
  shop = readShop(input, shop)
  TechProductIdSchema.parse(productId)
  const product = eligibleProducts(input, shop.week).find(product => product.id === productId)
  const family = product && input.content.families.find(family => family.id === product.familyId)
  if (!family || family.kind !== 'ACTIVE' || input.everOwnedActiveFamilies.includes(family.id as TechCompanyState['everOwnedActiveFamilies'][number])) {
    throw new Error('Direct purchase requires first lifetime ACTIVE ownership')
  }
  return { productId, targetStars: 1,
    priceVnd: money(BigInt(family.basePriceVnd) * BigInt(input.content.rules.directFirstActivePriceBps) / 10_000n) }
}
