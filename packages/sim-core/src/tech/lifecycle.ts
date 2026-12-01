import { TechCommandSchemas, TechMatchStateSchema } from '@tc/contracts'
import type { Command, LedgerEntry, TechCommand, TechCompanyState, TechContent, TechMatchState } from '@tc/contracts'
import { advanceTechShop, createTechShop, lockTechShop, quoteDirectActivePurchase, quoteTechShopOffer, reconcileTechShop, rerollTechShop, setTechShopFocus, settleTechShopOffer, type TechShopInput } from './shop.ts'
import { purchaseTechInventory, sellTechInventory, unequipTechInventory, type TechInventoryUpdate } from './inventory.ts'
import { equipTechInventory, resolveTechEquipment, type TechEquipmentResolution } from './equipment.ts'
import { upgradeItCapacity } from './capacity.ts'
import { billTechUpkeep, payTechArrears, reactivateTechProducts } from './maintenance.ts'

/** The one tech context a round, its validator and its tests share. */
export type TechContext = { seed: number; content: TechContent; durationWeeks: TechMatchState['durationWeeks'] }
export type TechPosting = { cause: string; lines: LedgerEntry['lines'] }
export type TechStep = { company: TechCompanyState; cashVnd: number; postings: TechPosting[] }

export const TECH_COMMAND_TYPES: ReadonlySet<string> = new Set(TechCommandSchemas.map(schema => schema.shape.type.value))
export const isTechCommand = (command: Command): command is TechCommand => TECH_COMMAND_TYPES.has(command.type)
/** `supplierId` of the payable behind an unpaid-upkeep arrear; its `purchaseOrderId` is the arrear's payableId. */
export const TECH_UPKEEP_SUPPLIER = 'tech_upkeep'

// shortcut: every scope the content names counts as exposed; T240 maps scopes to real business exposure (applicabilityScopeToBusinessExposureMapping is to measure).
export const techApplicabilityKeys = (content: TechContent): string[] => [...new Set([
  ...content.families.flatMap(family => family.applicability),
  ...content.vendors.flatMap(vendor => vendor.thresholds.flatMap(threshold => threshold.effects.map(effect => effect.scope))),
])].sort()

const shopInput = (ctx: TechContext, company: TechCompanyState): TechShopInput => ({
  seed: ctx.seed, durationWeeks: ctx.durationWeeks, content: ctx.content, companyId: company.companyId,
  products: company.products, everOwnedActiveFamilies: company.everOwnedActiveFamilies,
  // Completed match weeks only: the current week is never history yet.
  applicabilityKeys: techApplicabilityKeys(ctx.content), historyWeeks: company.shop.week - 1,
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
      everOwnedActiveFamilies: [], applicabilityKeys: techApplicabilityKeys(ctx.content), historyWeeks: 0 }, 1),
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
      const upgraded = upgradeItCapacity({ ...base, cashVnd })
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

/**
 * Lock step after the draft: lift paid-up suspensions, bill upkeep for the portfolio that takes effect next week (unpaid =
 * one arrear + suspension from next week), then generate next week's shop. The last week has no next week: nothing is billed.
 * `unpaid` lists the arrears the round must open as payables.
 */
export function lockTechCompany(ctx: TechContext, company: TechCompanyState, cashVnd: number): TechStep & { unpaid: { payableId: string; amountVnd: number }[] } {
  const base = { content: ctx.content, durationWeeks: ctx.durationWeeks }
  const reactivated = reactivateTechProducts({ ...base, company })
  const last = reactivated.shop.week >= ctx.durationWeeks
  const billed = last ? { company: reactivated, cashVnd, entries: [] } : billTechUpkeep({ ...base, company: reactivated, cashVnd })
  const next = billed.company
  const shop = last ? next.shop : advanceTechShop(shopInput(ctx, next), next.shop)
  return {
    company: checked(ctx, { ...next, shop }), cashVnd: billed.cashVnd,
    postings: billed.entries.map(row => ({ cause: row.cause, lines: row.lines })),
    unpaid: billed.entries.flatMap(row => row.lines.filter(line => line.account === 'payable').map(line => ({ payableId: row.txId, amountVnd: line.credit }))),
  }
}

/** Equipment and vendor stacks in force for the company's current shop week (locked one week earlier). T240 applies them. */
export function techEffects(ctx: TechContext, company: TechCompanyState): TechEquipmentResolution {
  return resolveTechEquipment({ company, content: ctx.content, durationWeeks: ctx.durationWeeks,
    applicabilityKeys: techApplicabilityKeys(ctx.content), historyWeeks: company.shop.week - 1 })
}
