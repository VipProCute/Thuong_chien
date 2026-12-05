import { z } from 'zod'
import {
  CompanyProfileSchema, MoneyVndSchema, SeedSchema, TechContentSchema, TechMatchStateSchema,
  TechProductIdSchema, type TechCommand, type TechCompanyState,
} from '@tc/contracts'
import { applyTechCommand, techEffects, type TechContext } from '../tech/lifecycle.ts'
import { reactivateTechProducts } from '../tech/maintenance.ts'
import { techPurchasePrice } from '../tech/inventory.ts'
import { effectiveTierWeights } from '../tech/shop.ts'
import { npcParams } from './utility-v2.ts'

const InputSchema = z.strictObject({
  company: TechMatchStateSchema.shape.companies.element,
  cashVnd: MoneyVndSchema,
  profile: CompanyProfileSchema.exclude(['PLAYER']),
  estimates: z.array(z.strictObject({
    productId: TechProductIdSchema,
    grossWeeklyBenefitVnd: z.tuple([MoneyVndSchema, MoneyVndSchema, MoneyVndSchema]),
  })).max(76),
})
export type NpcTechPolicyInput = z.infer<typeof InputSchema>

type Plan = { commands: TechCommand[]; company: TechCompanyState; cashVnd: number; score: bigint }
const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const checkedMoney = (value: bigint): bigint => {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('NPC tech money overflow')
  return value
}

/**
 * cashVnd is spendable cash after other draft commitments. Estimates are gross, stand-alone weekly benefits
 * from owner-visible history (the four-week ROI window), not future events/RNG or guaranteed information value.
 * Missing estimates mean zero; the caller must value ACTIVE unlocks from its own proposed business actions.
 */
export function decideNpcTechCommands(context: TechContext, input: NpcTechPolicyInput): TechCommand[] {
  const ctx: TechContext = { seed: SeedSchema.parse(context.seed), content: TechContentSchema.parse(context.content),
    durationWeeks: TechMatchStateSchema.shape.durationWeeks.parse(context.durationWeeks), business: context.business, research: context.research }
  const view = InputSchema.parse(input)
  let company = TechMatchStateSchema.parse({ profile: ctx.content.profile, durationWeeks: ctx.durationWeeks,
    companies: [view.company] }).companies[0]!
  const catalogue = new Map(ctx.content.products.map(product => [product.id, product]))
  if (company.products.some(product => !catalogue.has(product.productId))
    || view.estimates.some(row => !catalogue.has(row.productId))) throw new Error('Unknown NPC tech product')
  const estimates = new Map(view.estimates.map(row => [row.productId, row.grossWeeklyBenefitVnd]))
  if (estimates.size !== view.estimates.length) throw new Error('Duplicate NPC tech estimate')
  const weeksLeft = ctx.durationWeeks - company.shop.week
  if (weeksLeft === 0) return []
  const params = npcParams(view.profile)
  const horizon = BigInt(Math.min(weeksLeft, params.paybackWeeks))
  const safety = BigInt(Math.min(weeksLeft, params.safetyWeeks))
  let cashVnd = view.cashVnd
  // Attribute paid rerolls to the next investment; do not make failed searches appear free (§5.4).
  let searchCost = BigInt(company.shop.rerollsUsed) * BigInt(ctx.content.rules.rerollCostVnd)
  const commands: TechCommand[] = []
  const limit = 50 // DraftSchema command bound.

  function value(state: TechCompanyState) {
    const ready = reactivateTechProducts({ ...ctx, company: { ...state, shop: { ...state.shop,
      week: state.shop.week + 1, rerollsUsed: 0, lockedForWeek: null } } })
    const active = techEffects(ctx, ready).activeProducts
    const gross = checkedMoney(active.reduce((sum, product) => sum
      + BigInt(estimates.get(product.productId)?.[product.stars - 1] ?? 0), 0n))
    // Lifecycle bills catalogue fees, including equipped products whose prerequisites are not met.
    const fees = checkedMoney(ready.products.filter(product => product.equipped
      && (product.suspendedFromWeek === null || product.suspendedFromWeek > ready.shop.week))
      .reduce((sum, product) => sum + BigInt(ctx.content.families.find(family => family.id === product.familyId)!
        .stars[product.stars - 1]!.weeklyFeeVnd), 0n))
    return { net: gross - fees, fees }
  }

  let currentValue = value(company)

  function evaluate(draft: TechCommand[], start = company, startingCash = cashVnd, extraCost = searchCost): Plan | null {
    if (commands.length + draft.length > limit) return null
    let next = start
    let cash = startingCash
    try {
      for (const command of draft) {
        const step = applyTechCommand(ctx, next, command, cash)
        next = step.company
        cash = step.cashVnd
      }
    } catch {
      // Candidate legality is the lifecycle's decision, not a second set of NPC economics.
      return null
    }
    const after = value(next)
    const gain = after.net - currentValue.net
    const cost = BigInt(startingCash) - BigInt(cash) + extraCost
    const score = gain * horizon - cost
    if (gain <= 0n || score < 0n || BigInt(cash) < after.fees * safety) return null
    return { commands: draft, company: next, cashVnd: cash, score }
  }

  function plansFor(productId: string, purchase?: TechCommand, start = company, startingCash = cashVnd, extraCost = searchCost): Plan[] {
    const owned = start.products.find(product => product.productId === productId)
    const familyId = catalogue.get(productId)!.familyId
    const pay: TechCommand[] = owned?.arrears.length ? [{ type: 'PAY_TECH_ARREARS', productId }] : []
    const buy = purchase ? [purchase] : []
    const equip: TechCommand = { type: 'EQUIP_TECH', productId, sellReplaced: false }
    const equipped = start.products.filter(product => product.equipped)
    const sameFamily = equipped.some(product => product.familyId === familyId)
    const full = equipped.length >= ctx.content.rules.capacitySlots[start.capacityLevel - 1]!
    const autoEquipped = owned?.equipped || (!owned && purchase && !sameFamily && !full)
    const drafts: TechCommand[][] = autoEquipped ? [[...pay, ...buy]]
      : !full || sameFamily ? [[...pay, ...buy, equip]] : []
    // Different families cannot swap atomically; validate both steps and retain the displaced license on the bench.
    if (!autoEquipped && full && !sameFamily) {
      for (const displaced of equipped.sort((a, b) => compareId(a.productId, b.productId))) {
        drafts.push([...pay, { type: 'UNEQUIP_TECH', productId: displaced.productId }, ...buy, equip])
      }
    }
    return drafts.filter(draft => draft.length > 0).flatMap(draft => {
      const plan = evaluate(draft, start, startingCash, extraCost)
      return plan ? [plan] : []
    })
  }

  function choose(plans: Plan[]): Plan | undefined {
    return plans.sort((a, b) => a.score > b.score ? -1 : a.score < b.score ? 1
      : a.commands.length - b.commands.length || compareId(JSON.stringify(a.commands), JSON.stringify(b.commands)))[0]
  }

  while (commands.length < limit) {
    const plans = company.products.flatMap(product => plansFor(product.productId))
    for (const offer of company.shop.offers) {
      if (offer.status === 'AVAILABLE' && estimates.has(offer.productId)) plans.push(...plansFor(offer.productId,
        { type: 'BUY_OFFER', offerId: offer.offerId, equip: true }))
    }
    for (const product of ctx.content.products) {
      if (estimates.has(product.id) && ctx.content.families.find(family => family.id === product.familyId)!.kind === 'ACTIVE'
        && !company.everOwnedActiveFamilies.includes(product.familyId as 'dms' | 'erp' | 'hrms')) {
        plans.push(...plansFor(product.id, { type: 'BUY_DIRECT_ACTIVE', productId: product.id, equip: true }))
      }
    }
    const best = choose(plans)
    if (best) {
      commands.push(...best.commands)
      company = best.company
      currentValue = value(company)
      cashVnd = best.cashVnd
      searchCost = 0n
      continue
    }
    if (company.shop.rerollsUsed >= ctx.content.rules.maxRerollsPerWeek || commands.length + 1 >= limit) break
    const rollCost = ctx.content.rules.rerollCostVnd
    if (cashVnd < rollCost) break
    // Catalogue-only opportunity test. A hypothetical visible quote has no RNG; never inspect a reroll before paying.
    const weights = effectiveTierWeights(ctx.content, company.shop.week)
    let worthSearching = false
    for (const product of [...ctx.content.products].sort((a, b) => compareId(a.id, b.id))) {
      const family = ctx.content.families.find(family => family.id === product.familyId)!
      if (!estimates.has(product.id) || weights[family.tier - 1] === 0) continue
      let priceVnd: number
      try {
        priceVnd = techPurchasePrice({ ...ctx, company, productId: product.id })
      } catch { continue }
      const targetStars = ((company.products.find(owned => owned.productId === product.id)?.stars ?? 0) + 1) as 1 | 2 | 3
      const offerId = 'npc_catalogue_quote'
      const hypothetical = { ...company, shop: { ...company.shop, offers: company.shop.offers.map(offer => offer.slot === 2
        ? { offerId, slot: 2, generatedWeek: company.shop.week, refreshIndex: company.shop.rerollsUsed,
          status: 'AVAILABLE' as const, productId: product.id, targetStars, priceVnd } : offer) } }
      if (plansFor(product.id, { type: 'BUY_OFFER', offerId, equip: true }, hypothetical,
        cashVnd - rollCost, searchCost + BigInt(rollCost)).some(plan => commands.length + 1 + plan.commands.length <= limit)) {
        worthSearching = true
        break
      }
    }
    if (!worthSearching) break
    const rolled = applyTechCommand(ctx, company, { type: 'REROLL_SHOP' }, cashVnd)
    commands.push({ type: 'REROLL_SHOP' })
    company = rolled.company
    cashVnd = rolled.cashVnd
    searchCost += BigInt(rollCost)
  }
  return commands
}
