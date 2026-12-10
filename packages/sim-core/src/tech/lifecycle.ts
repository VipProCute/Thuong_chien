import { z } from 'zod'
import { cachedSchema } from '../immutable-validation.ts'
import { CompanyChannelStateSchema, CompanySchema, ContentSchema, MoneyVndSchema, ReceivableSchema, TechCommandSchemas, TechMatchStateSchema } from '@tc/contracts'
import type { Command, Company, CompanyChannelState, Content, LedgerEntry, MatchState, ResearchContent, ResearchMatchState, TechCommand, TechCompanyState, TechContent, TechMatchState } from '@tc/contracts'
import { prepareDmsMarket } from './dms.ts'
import { advanceTechShop, createTechShop, lockTechShop, quoteDirectActivePurchase, quoteTechShopOffer, reconcileTechShop, rerollTechShop, setTechShopFocus, settleTechShopOffer, type TechShopInput } from './shop.ts'
import { purchaseTechInventory, sellTechInventory, unequipTechInventory, type TechInventoryUpdate } from './inventory.ts'
import { equipTechInventory, reducedTechCost, resolveTechEquipment, type TechEquipmentResolution } from './equipment.ts'
import { resolvePlatformEffects } from './platform.ts'
import { upgradeItCapacity } from './capacity.ts'
import { billTechUpkeep, isTechSuspended, payTechArrears, reactivateTechProducts } from './maintenance.ts'
import { getResearchOwnerView } from './data.ts'

/** The one tech context a round, its validator and its tests share. */
export type TechContext = {
  seed: number; content: TechContent; durationWeeks: TechMatchState['durationWeeks']
  /** Completed authoritative observations; absent research never grants history prerequisites. */
  research?: { state: ResearchMatchState; content: ResearchContent }
  /** Authoritative business/channel snapshot for this company and the week being resolved, never a future draft. */
  business?: { company: Company; content: Pick<Content, 'regions' | 'categories' | 'skus' | 'clusters' | 'outlets' | 'suppliers' | 'channels'>;
    channels?: Pick<CompanyChannelState, 'companyId' | 'retailSites' | 'onlineChannels'> }
}
export type TechPosting = { cause: string; lines: LedgerEntry['lines'] }
export type TechStep = { company: TechCompanyState; cashVnd: number; postings: TechPosting[] }

export const TECH_COMMAND_TYPES: ReadonlySet<string> = new Set(TechCommandSchemas.map(schema => schema.shape.type.value))
export const isTechCommand = (command: Command): command is TechCommand => TECH_COMMAND_TYPES.has(command.type)
/** `supplierId` of the payable behind an unpaid-upkeep arrear; its `purchaseOrderId` is the arrear's payableId. */
export const TECH_UPKEEP_SUPPLIER = 'tech_upkeep'

const BusinessContentSchema = cachedSchema(z.object({ regions: ContentSchema.shape.regions, categories: ContentSchema.shape.categories,
  skus: ContentSchema.shape.skus, clusters: ContentSchema.shape.clusters, outlets: ContentSchema.shape.outlets,
  suppliers: ContentSchema.shape.suppliers, channels: ContentSchema.shape.channels }))
const BusinessSchema = z.strictObject({ company: CompanySchema,
  content: BusinessContentSchema,
  channels: z.object({ companyId: CompanyChannelStateSchema.shape.companyId,
    retailSites: CompanyChannelStateSchema.shape.retailSites, onlineChannels: CompanyChannelStateSchema.shape.onlineChannels })
    .transform(channels => CompanyChannelStateSchema.parse({ ...channels,
      ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] })).optional() })

const ApplicabilityWeekSchema = z.number().int().min(1).max(52)

/** Eligible business bases, not positive losses or incidents; absent business facts never expose catalogue scopes. */
export function techApplicabilityKeys(content: TechContent, business?: TechContext['business'], week = 1): string[] {
  ApplicabilityWeekSchema.parse(week)
  if (!business) return []
  const { company, content: data, channels } = BusinessSchema.parse(business)
  if (channels && channels.companyId !== company.id) throw new Error('Tech channel exposure belongs to another company')
  const region = data.regions.find(row => row.id === company.regionId && row.open)
  const category = data.categories.find(row => row.id === company.categoryId)
  if (!region || !category) return []
  const skus = data.skus.filter(row => row.categoryId === category.id)
  const openRegion = (regionId: string) => data.regions.some(row => row.id === regionId && row.open)
  const eligibleOutlet = (outlet: Content['outlets'][number]) => {
    const cluster = data.clusters.find(row => row.id === outlet.clusterId)
    return cluster && openRegion(cluster.regionId) && (outlet.storageCapabilities
      ? outlet.storageCapabilities[category.storage] : outlet.storage === category.storage)
  }
  const gt = data.outlets.some(outlet => company.partnerOutletIds.includes(outlet.id) && eligibleOutlet(outlet))
  const retail = channels?.retailSites.some(row => row.status === 'OPEN' && row.activationWeek <= week
    && data.channels?.retailSites.some(site => site.id === row.siteId && openRegion(site.regionId)
      && site.permittedHandling.includes(category.storage))) ?? false
  const onlineEligible = skus.some(sku => data.channels?.onlineSkuEligibility.some(row => row.skuId === sku.id
    && row.categoryId === category.id && row.onlineAllowed))
  const online = channels?.onlineChannels.filter(row => row.status === 'OPEN' && row.activationWeek <= week
    && data.channels?.onlineChannels.some(channel => channel.kind === row.kind)) ?? []
  const d2c = online.some(row => row.kind === 'D2C')
  const sells = gt || retail || (onlineEligible && online.length > 0)
  const warehouse = company.warehouseCapacityUnits > 0 && skus.length > 0
  // shortcut: active admin staffing proxies endpoint/network exposure; replace when explicit IT asset facts enter the contract.
  const endpoints = company.workforce.some(row => row.role === 'admin' && row.headcount > 0 && row.effectiveDay <= (week - 1) * 7)
  const keys = new Set<string>(['observed_history', 'observed_data', 'forecast_residual', 'data_sync', 'data', 'recurring_it'])
  if (endpoints) for (const key of ['admin_workload', 'variable_admin', 'endpoint', 'network', 'cyber_incidents']) keys.add(key)
  if (warehouse) for (const key of ['process_loss', 'warehouse_pick', 'theft_loss', 'facility_investment']) keys.add(key)
  if (retail) { keys.add('theft_loss'); keys.add('facility_investment') }
  if (warehouse && sells) keys.add('variable_freight')
  if (data.suppliers.some(supplier => supplier.offers.some(offer => skus.some(sku => sku.id === offer.skuId)))) keys.add('supplier_orders')
  if (sells) { keys.add('repeat_customers'); keys.add('sales') }
  if (data.outlets.some(eligibleOutlet)) { keys.add('prospective_outlets'); keys.add('marketing_prospects') }
  if (gt) keys.add('controllable_collection_delay')
  // Marketplace infrastructure is the platform's exposure, not the seller's D2C web/datacenter.
  if (d2c) for (const key of ['digital_orders', 'web', 'digital_infrastructure', 'ordinary_infra_incidents', 'network', 'cyber_incidents', 'marketing_prospects']) keys.add(key)
  // Counter-specific loss eligibility is checked again by the threat-local defense consumer.
  if (keys.has('cyber_incidents')) keys.add('countered_cyber_loss')
  const named = new Set([...content.families.flatMap(family => family.applicability),
    ...content.vendors.flatMap(vendor => vendor.thresholds.flatMap(threshold => threshold.effects.map(effect => effect.scope)))])
  return [...keys].filter(key => named.has(key)).sort()
}

const applicabilityKeys = (ctx: TechContext, companyId: string, week: number): string[] => {
  if (ctx.business && ctx.business.company.id !== companyId) throw new Error('Tech business exposure belongs to another company')
  return techApplicabilityKeys(ctx.content, ctx.business, week)
}

function prerequisites(ctx: TechContext, company: TechCompanyState) {
  const keys = applicabilityKeys(ctx, company.companyId, company.shop.week)
  if (!ctx.research) return { applicabilityKeys: keys, historyWeeks: 0 }
  if (ctx.research.state.throughRound > company.shop.week) throw new Error('Tech research is ahead of the shop week')
  // Resolve DWH without history so Forecast cannot bootstrap the observations that enable itself.
  const dwh = resolveTechEquipment({ company, content: ctx.content, durationWeeks: ctx.durationWeeks,
    applicabilityKeys: keys, historyWeeks: 0 }).activeProducts.find(row => row.familyId === 'dwh')
  const view = getResearchOwnerView(ctx.research.state, company.companyId, dwh?.stars ?? null, ctx.research.content)
  return { applicabilityKeys: keys, historyWeeks: view.history.filter(row => row.round < company.shop.week).length }
}

const shopInput = (ctx: TechContext, company: TechCompanyState): TechShopInput => ({
  seed: ctx.seed, durationWeeks: ctx.durationWeeks, content: ctx.content, companyId: company.companyId,
  products: company.products, everOwnedActiveFamilies: company.everOwnedActiveFamilies,
  ...prerequisites(ctx, company),
})
const pay = (account: 'tech_asset' | 'tech_fees', vnd: number, cause: string): TechPosting =>
  ({ cause, lines: [{ account, debit: vnd, credit: 0 }, { account: 'cash', debit: 0, credit: vnd }] })
// Sale removes the SKU at cost; the 60 % not refunded is a tech fee (decisions.md tech accounting).
const sale = (sold: TechInventoryUpdate['products'][number], refundVnd: number): TechPosting => {
  const cost = sold.purchasePaymentsVnd.reduce((sum, payment) => sum + payment, 0)
  return { cause: `Bán công nghệ ${sold.productId}`, lines: [
    { account: 'cash' as const, debit: refundVnd, credit: 0 }, { account: 'tech_fees' as const, debit: cost - refundVnd, credit: 0 },
    { account: 'tech_asset' as const, debit: 0, credit: cost },
  ].filter(line => line.debit || line.credit) }
}
const checked = (ctx: TechContext, company: TechCompanyState) =>
  TechMatchStateSchema.parse({ profile: ctx.content.profile, durationWeeks: ctx.durationWeeks, companies: [company] }).companies[0]!

export function createTechState(ctx: TechContext, companyIds: string[]): TechMatchState {
  return TechMatchStateSchema.parse({ profile: ctx.content.profile, durationWeeks: ctx.durationWeeks, companies: companyIds.map(companyId => ({
    companyId, capacityLevel: 1, capacityUpgradeWeek: 0, everOwnedActiveFamilies: [], products: [],
    shop: createTechShop({ seed: ctx.seed, durationWeeks: ctx.durationWeeks, content: ctx.content, companyId, products: [],
      everOwnedActiveFamilies: [], applicabilityKeys: applicabilityKeys(ctx, companyId, 1), historyWeeks: 0 }, 1),
  })) })
}

/** One accepted draft command, in draft order. Pure; throws on anything the validator must reject. */
export function applyTechCommand(ctx: TechContext, company: TechCompanyState, command: TechCommand, cashVnd: number): TechStep {
  const input = shopInput(ctx, company)
  const base = { company, content: ctx.content, durationWeeks: ctx.durationWeeks }
  const withProducts = ({ products, everOwnedActiveFamilies }: Pick<TechInventoryUpdate, 'products' | 'everOwnedActiveFamilies'>) => ({
    ...company, products, everOwnedActiveFamilies, shop: reconcileTechShop({ ...input, products, everOwnedActiveFamilies }, company.shop),
  })
  let step: TechStep
  switch (command.type) {
    case 'BUY_OFFER': case 'BUY_DIRECT_ACTIVE': {
      const terms = command.type === 'BUY_OFFER' ? quoteTechShopOffer(input, company.shop, command.offerId) : quoteDirectActivePurchase(input, company.shop, command.productId)
      const bought = purchaseTechInventory({ ...base, productId: terms.productId, cashVnd, equip: command.equip, kind: command.type === 'BUY_OFFER' ? 'SHOP' : 'DIRECT_ACTIVE' })
      if (bought.paymentVnd !== terms.priceVnd) throw new Error('Tech purchase price differs from the offer')
      const owned = { ...input, products: bought.products, everOwnedActiveFamilies: bought.everOwnedActiveFamilies }
      step = { company: { ...company, products: bought.products, everOwnedActiveFamilies: bought.everOwnedActiveFamilies,
        shop: command.type === 'BUY_OFFER' ? settleTechShopOffer(owned, company.shop, command.offerId) : reconcileTechShop(owned, company.shop) },
      cashVnd: bought.cashVnd, postings: [pay('tech_asset', bought.paymentVnd, `Mua công nghệ ${terms.productId} ${terms.targetStars}★`)] }
      break
    }
    case 'REROLL_SHOP': {
      const rerolled = rerollTechShop(input, company.shop, cashVnd)
      step = { company: { ...company, shop: rerolled.shop }, cashVnd: rerolled.cashVnd, postings: [pay('tech_fees', rerolled.costVnd, 'Làm mới cửa hàng công nghệ')] }
      break
    }
    case 'LOCK_SHOP': step = { company: { ...company, shop: lockTechShop(company.shop, command.locked) }, cashVnd, postings: [] }; break
    case 'SET_TECH_FOCUS': step = { company: { ...company, shop: setTechShopFocus(input, company.shop, command.productId) }, cashVnd, postings: [] }; break
    case 'EQUIP_TECH': case 'SELL_TECH': {
      const result = command.type === 'EQUIP_TECH'
        ? equipTechInventory({ ...base, productId: command.productId, sellReplaced: command.sellReplaced, cashVnd })
        : sellTechInventory(company, command.productId, cashVnd)
      step = { company: withProducts(result), cashVnd: result.cashVnd, postings: result.sold ? [sale(result.sold, result.refundVnd)] : [] }
      break
    }
    case 'UNEQUIP_TECH': step = { company: withProducts({ products: unequipTechInventory(company, command.productId), everOwnedActiveFamilies: company.everOwnedActiveFamilies }), cashVnd, postings: [] }; break
    case 'UPGRADE_IT_CAPACITY': {
      const equipment = { ...base, applicabilityKeys: input.applicabilityKeys, historyWeeks: input.historyWeeks }
      const effects = ctx.business && ctx.content.profile === 'BETA' ? [
        ...resolveTechEquipment(equipment).vendors.flatMap(vendor => vendor.effects),
        ...resolvePlatformEffects(equipment),
      ] : []
      const upgraded = upgradeItCapacity({ ...base, cashVnd, effects })
      step = { company: upgraded.company, cashVnd: upgraded.cashVnd, postings: [{ cause: upgraded.entry.cause, lines: upgraded.entry.lines }] }
      break
    }
    case 'PAY_TECH_ARREARS': {
      const paid = payTechArrears({ ...base, cashVnd, productId: command.productId })
      step = { company: paid.company, cashVnd: paid.cashVnd, postings: paid.entries.map(row => ({ cause: row.cause, lines: row.lines })) }
      break
    }
  }
  return { ...step, company: checked(ctx, step.company) }
}

function upkeepFees(ctx: TechContext, company: TechCompanyState): Record<string, number> {
  const effects = techEffects(ctx, company).vendors.flatMap(vendor => vendor.effects).filter(effect => effect.metric === 'it_fee')
  let gross = 0n, previous = 0
  const fees: Record<string, number> = {}
  for (const owned of company.products) {
    if (!owned.equipped || isTechSuspended(owned, company.shop.week) || owned.lastUpkeepWeek >= company.shop.week) continue
    const family = ctx.content.families.find(row => row.id === owned.familyId)!
    gross += BigInt(family.stars[owned.stars - 1]!.weeklyFeeVnd)
    // Prefix differences allocate the single final-VND rounding in stable billing order, without losing a VND per license.
    const total = reducedTechCost(MoneyVndSchema.parse(Number(gross)), effects, ctx.content.rules.caps.costReductionBps)
    fees[owned.productId] = total - previous
    previous = total
  }
  return fees
}

/**
 * Lock step after the draft: lift paid-up suspensions, bill upkeep for the portfolio that takes effect next week (unpaid =
 * one arrear + suspension from next week), then generate next week's shop. The last week has no next week: nothing is billed.
 * `unpaid` lists the arrears the round must open as payables.
 */
export function lockTechCompany(ctx: TechContext, company: TechCompanyState, cashVnd: number): TechStep & { unpaid: { payableId: string; amountVnd: number }[] } {
  const base = { content: ctx.content, durationWeeks: ctx.durationWeeks }
  const reactivated = reactivateTechProducts({ ...base, company })
  const last = reactivated.shop.week >= ctx.durationWeeks
  const billed = last ? { company: reactivated, cashVnd, entries: [] } : billTechUpkeep({ ...base, company: reactivated, cashVnd,
    ...(ctx.business ? { feesVnd: upkeepFees(ctx, reactivated) } : {}) })
  const next = billed.company
  const shop = last ? next.shop : advanceTechShop(shopInput(ctx, next), next.shop)
  return {
    company: checked(ctx, { ...next, shop }), cashVnd: billed.cashVnd,
    postings: billed.entries.map(row => ({ cause: row.cause, lines: row.lines })),
    unpaid: billed.entries.flatMap(row => row.lines.filter(line => line.account === 'payable').map(line => ({ payableId: row.txId, amountVnd: line.credit }))),
  }
}

/** Equipment and vendor stacks in force for the company's current shop week (locked one week earlier). T240 applies them. */
export function techEffects(ctx: TechContext, company: TechCompanyState,
  ownerRuntime?: Pick<MatchState, 'receivables' | 'dmsState'> & { content: Content }): TechEquipmentResolution {
  const input = { company, content: ctx.content, durationWeeks: ctx.durationWeeks, ...prerequisites(ctx, company) }
  const equipment = resolveTechEquipment(input)
  if (!ownerRuntime || !equipment.vendors.some(vendor => vendor.count >= 2)) return equipment
  if (!ctx.business) throw new Error('Vendor runtime projection requires owner business facts')
  const business = ctx.business.company
  const day = (company.shop.week - 1) * 7 + 1
  const dms = ownerRuntime.dmsState?.companies.find(row => row.companyId === company.companyId)
    ?? { companyId: company.companyId, salesAssignments: [], discounts: [], expansions: [] }
  const marketing = prepareDmsMarket({ company: business, dms, content: ownerRuntime.content, day,
    activeDmsStars: equipment.activeProducts.find(row => row.familyId === 'dms')?.stars ?? null })
  const receivables = z.array(ReceivableSchema).parse(ownerRuntime.receivables)
  return resolveTechEquipment({ ...input, vendorRuntime: {
    hasEligibleReceivables: receivables.some(row => row.companyId === company.companyId && row.outstandingVnd > 0
      && business.partnerOutletIds.includes(row.outletId)),
    hasMarketing: marketing.campaigns.some(row => row.dailyProspects > 0),
  } })
}
