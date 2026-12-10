import { z } from 'zod'
import { MAX_COMMAND_HEADCOUNT, SignedMoneyVndSchema, type Command, type Content, type MatchConfig, type MatchState, type TechCommand, type TechEffect, type WeeklyReport } from '@tc/contracts'
import { applyTechCommand, riskFixedReserve, techApplicabilityKeys, techEffects, validateCommands, type TechContext } from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from './match.ts'
import { service2Player } from './service2-player.ts'

export const TechRerollPolicySchema = z.enum(['none', 'one', 'max'])
export type TechRerollPolicy = z.infer<typeof TechRerollPolicySchema>

export const TechDecisionSchema = z.strictObject({
  familyId: z.string().min(1), targetStars: z.number().int().min(1).max(3),
  refreshIndex: z.number().int().min(0).max(3), weeksLeft: z.number().int().min(0).max(52),
  estimatedGainVnd: SignedMoneyVndSchema, priceVnd: SignedMoneyVndSchema.nonnegative(),
  remainingFeesVnd: SignedMoneyVndSchema, futureCostVnd: SignedMoneyVndSchema,
  totalCostVnd: SignedMoneyVndSchema, surplusVnd: SignedMoneyVndSchema,
  detail: z.string().min(1).optional(),
  decision: z.enum(['BUY', 'SKIP']), reason: z.enum(['BOUGHT', 'NO_REPORT', 'NO_LIVE_GAIN', 'TIER1_ONLY',
    'ALREADY_OWNED', 'MAX_STARS', 'UNVALUED_UPGRADE', 'HORIZON', 'NOT_PROFITABLE', 'NO_OFFER', 'PATH_UNFUNDED', 'BLOCKED']),
})
export type TechDecision = z.infer<typeof TechDecisionSchema>

/** Service2's prices, supplier choices and quantities, with purchases funded only from operating surplus. */
export function techPlayer(state: MatchState, content: Content, previous?: WeeklyReport, coverDays = 14,
  config: MatchConfig = matchConfig(0, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule,
    BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52), tier1Only = false, rerollPolicy: TechRerollPolicy = 'none',
  onDecision?: (decision: TechDecision) => void): Command[] {
  TechRerollPolicySchema.parse(rerollPolicy)
  if (tier1Only && rerollPolicy !== 'none') throw new Error('Tier-1 isolation does not reroll')
  const player = state.companies.find(row => row.profile === 'PLAYER')!
  const initialTech = state.techState?.companies.find(row => row.companyId === player.id)
  if (!initialTech || !content.tech || state.phase !== 'PREPARE') return service2Player(state, content, previous, coverDays)
  let tech = initialTech
  const catalogue = content.tech
  const ctx: TechContext = { seed: config.seed, content: catalogue, durationWeeks: state.techState!.durationWeeks,
    business: { company: player, content, channels: state.channelsState?.companies.find(row => row.companyId === player.id) } }
  const equipment = techEffects(ctx, tech)
  const opening = equipment.activeProducts
  const stars = (familyId: string) => opening.find(row => row.familyId === familyId)?.stars ?? 0
  const report = previous?.companyId === player.id && previous.matchId === state.matchId && previous.round === state.round - 1 ? previous : undefined
  const day = (state.round - 1) * 7 + 1
  const weeksLeft = state.techState!.durationWeeks - state.round
  const hrms = state.hrmsState?.companies.find(row => row.companyId === player.id)
  const dms = state.dmsState?.companies.find(row => row.companyId === player.id)
  const delivered = report?.clusterSku.reduce((sum, row) => sum + BigInt(row.delivered), 0n) ?? 0n
  const freightRate = BigInt(content.logisticsPerPackVnd ?? 300)
  const freight = delivered * freightRate
  const costs = report ? BigInt(report.revenue) - BigInt(report.kpi.profitLastWeek) : 0n
  const skus = content.skus.filter(row => row.categoryId === player.categoryId)
  const stock = (skuId: string) => state.inventoryLots.filter(row => row.skuId === skuId && row.owner.kind === 'COMPANY'
    && row.owner.companyId === player.id && row.location.kind === 'WAREHOUSE' && row.location.companyId === player.id
    && row.receivedDay <= day && row.expiryDay >= day).reduce((sum, row) => sum + BigInt(row.qty), 0n)
  const backlog = skus.reduce((sum, sku) => {
    const unfilled = state.gtOrders.filter(row => row.companyId === player.id && row.skuId === sku.id && row.deliveryDay < day)
      .reduce((total, row) => total + BigInt(row.remainingQty), 0n)
    const available = stock(sku.id)
    return sum + (unfilled < available ? unfilled : available)
  }, 0n)
  const procurement = skus.reduce((sum, sku) => {
    const offers = content.suppliers.flatMap(row => row.offers.filter(offer => offer.skuId === sku.id))
    const cost = offers.length ? Math.min(...offers.map(row => row.unitCostVnd)) : sku.wholesalePriceVnd
    const packs = report?.clusterSku.filter(row => row.skuId === sku.id).reduce((total, row) => total + BigInt(row.delivered), 0n) ?? 0n
    return sum + packs * BigInt(cost)
  }, 0n)
  const gross = report ? BigInt(report.channelRevenue?.find(row => row.channel === 'GT')?.revenueVnd ?? report.revenue) - procurement - freight : 0n
  const margin = delivered && gross > 0n ? gross / delivered : 0n
  const effects = [...opening.flatMap(row => {
    const family = catalogue.families.find(family => family.id === row.familyId)!
    return family.kind === 'PASSIVE' ? family.stars[row.stars - 1]!.effects : []
  }), ...equipment.vendors.flatMap(row => row.effects)]
  const bases = content.techOperatingBases
  const ownLots = state.inventoryLots.filter(row => row.owner.kind === 'COMPANY' && row.owner.companyId === player.id
    && row.location.kind === 'WAREHOUSE' && row.location.companyId === player.id && row.receivedDay <= day && row.expiryDay >= day)
  // shortcut: receipt remnants and delivered scopes proxy order activity; use exact own event counts when reports expose them.
  const receipts = report ? ownLots.filter(row => row.receivedDay >= day - 7 && row.receivedDay < day) : []
  const receiptLossCost = bases ? receipts.reduce((sum, row) => sum
    + BigInt(row.qty) * BigInt(bases.receivingProcessLossBps) / 10_000n * BigInt(row.unitCostVnd), 0n) : 0n
  const warehouseValue = report ? ownLots.reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd) + BigInt(row.costRemainderVnd), 0n) : 0n
  const theftCost = warehouseValue * BigInt(bases?.weeklyWarehouseTheftBps ?? 0) / 10_000n
  const adminOrders = report ? BigInt(receipts.length + report.clusterSku.filter(row => row.delivered > 0).length) : 0n
  const reduced = (base: bigint, selected: TechEffect[], metric: TechEffect['metric'], cap: number) => {
    const matching = selected.filter(row => row.metric === metric)
    let numerator = 1n, denominator = 1n
    for (const effect of matching) { numerator *= BigInt(10_000 - effect.value); denominator *= 10_000n }
    const floor = BigInt(10_000 - Math.min(cap, ...matching.map(row => row.cap)))
    return numerator * 10_000n < floor * denominator ? base * floor / 10_000n : base * numerator / denominator
  }
  const pickBonus = Math.min(catalogue.rules.caps.capacityBonusBps, effects.filter(row => row.metric === 'pick_capacity')
    .reduce((sum, row) => sum + row.value, 0))
  const dailyPick = (atDay: number) => {
    const base = content.roles.find(row => row.role === 'warehouse')!.dailyCapacity
    const groups = hrms?.groups.filter(row => row.role === 'warehouse')
    const capacity = groups && stars('hrms') ? groups.reduce((sum, row) => {
      if (row.effectiveDay > atDay || row.training && row.training.startDay <= atDay && row.training.endDay > atDay) return sum
      const team = Math.max(0, ...groups.filter(group => group.regionId === row.regionId && group.manager && group.manager.effectiveDay <= atDay)
        .map(group => group.manager!.teamCapacityBonusBps))
      const skill = Math.max(row.capacityBonusBps ?? 0, row.training && row.training.endDay <= atDay ? row.training.capacityBonusBps : 0)
      return sum + BigInt(row.headcount) * BigInt(base) * BigInt(10_000 + Math.min(content.operations?.hrms?.advancedContent.capacityBonusCapBps ?? 0, skill + team))
    }, 0n) / 10_000n : player.workforce.filter(row => row.role === 'warehouse' && row.effectiveDay <= atDay)
      .reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(base), 0n)
    return capacity * BigInt(10_000 + pickBonus) / 10_000n
  }
  const weeklyPick = Array.from({ length: 7 }, (_, index) => dailyPick(day - 7 + index)).reduce((sum, value) => sum + value, 0n)
  const pickingBinds = Boolean(report && weeklyPick > 0n && delivered >= weeklyPick && backlog > 0n)
  const trainee = hrms?.groups.find(row => row.regionId === player.regionId && row.role === 'warehouse' && row.effectiveDay <= day
    && !row.manager && !row.executiveProfileId && (!row.training || row.training.endDay <= day))
  const skill = Math.max(trainee?.capacityBonusBps ?? 0, trainee?.training?.capacityBonusBps ?? 0)
  const training = pickingBinds && trainee ? content.operations?.hrms?.advancedContent.trainingPrograms.filter(program =>
    program.role === 'warehouse' && !program.requiresExpert && !program.requiresManager && program.capacityBonusBps > skill
    && day + 1 + program.durationDays < state.techState!.durationWeeks * 7)
    .sort((a, b) => a.costPerHeadVnd - b.costPerHeadVnd || a.id.localeCompare(b.id))[0] : undefined
  const trainingGain = training ? (() => {
    const base = BigInt(content.roles.find(row => row.role === training.role)!.dailyCapacity)
    const extra = base * BigInt(training.capacityBonusBps - skill) * BigInt(10_000 + pickBonus) / 100_000_000n * 7n
    const usable = extra < backlog ? extra : backlog
    const productiveWeeks = Math.max(0, weeksLeft - Math.ceil((training.durationDays + 1) / 7))
    const downtime = base * BigInt(10_000 + skill) * BigInt(10_000 + pickBonus) / 100_000_000n * BigInt(training.durationDays)
    return (usable * BigInt(productiveWeeks) - downtime) * margin - BigInt(training.costPerHeadVnd)
  })() : 0n
  const upkeep = () => tech!.products.filter(row => row.equipped).reduce((sum, row) => sum
    + BigInt(catalogue.families.find(family => family.id === row.familyId)!.stars[row.stars - 1]!.weeklyFeeVnd), 0n)
  let fees = upkeep()
  const wages = player.workforce.reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n)
  const pending = state.purchaseOrders.filter(row => row.companyId === player.id)
    .reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd), 0n)
  const due = state.payables.filter(row => row.companyId === player.id && row.dueDay <= state.round * 7)
    .reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n)
  const fixed = riskFixedReserve(state, player, content) + due + fees
  // Fixed obligations constrain discretionary tech, not the paired service2 operating policy.
  const commands = service2Player(state, content, report, coverDays)
  let remaining = BigInt(player.cash) - fixed - 2n * wages - pending
  for (const command of commands) {
    if (command.type === 'PLACE_PO') {
      const offer = content.suppliers.find(row => row.id === command.supplierId)!.offers.find(row => row.skuId === command.skuId)!
      remaining -= BigInt(command.qty) * BigInt(offer.unitCostVnd)
    } else if (command.type === 'HIRE') {
      const wage = state.hrmsState?.companies.find(row => row.companyId === player.id)?.wagePolicies
        .find(row => row.role === command.role && row.regionId === player.regionId)?.weeklyVnd
        ?? content.regions.find(row => row.id === player.regionId)?.baseWeeklyWageVndByRole?.[command.role]
        ?? content.roles.find(row => row.role === command.role)!.baseWeeklyWageVnd
      remaining -= BigInt(command.count) * (BigInt(content.operations?.hrms?.staffingRules.find(row => row.role === command.role)?.hireCostPerHeadVnd ?? 0) + 2n * BigInt(wage))
    }
  }
  const valid = (candidate: Command[]) => validateCommands(state, player.id, candidate, content, config).rejected.length === 0
  const add = (command: Command, cost = 0n) => {
    if (cost > remaining || !valid([...commands, command])) return false
    commands.push(command)
    remaining -= cost
    return true
  }
  const salesRole = content.roles.find(row => row.role === 'sales')!
  const salesGroups = player.workforce.filter(row => row.role === 'sales')
  const sales = salesGroups.filter(row => row.effectiveDay <= day).reduce((sum, row) => sum + row.headcount, 0)
  const baseHires = commands.reduce((sum, row) => sum + (row.type === 'HIRE' && row.role === 'sales' ? row.count : 0), 0)
  const totalSales = salesGroups.reduce((sum, row) => sum + row.headcount, baseHires)
  const staffing = content.operations?.hrms
  const salesRule = staffing?.staffingRules.find(row => row.role === 'sales')
  const salesWage = hrms?.wagePolicies.find(row => row.role === 'sales' && row.regionId === player.regionId)?.weeklyVnd
    ?? content.regions.find(row => row.id === player.regionId)?.baseWeeklyWageVndByRole?.sales ?? salesRole.baseWeeklyWageVnd
  const storage = content.categories.find(row => row.id === player.categoryId)!.storage
  const hasHrms = tech.products.some(row => row.familyId === 'hrms')
  const expansionBlocks: string[] = hasHrms ? ['HRMS regional transfers are not valued; no home-only expansion staffing plan'] : []
  // shortcut: own fulfilled home demand proxies a new region; replace with observed regional trials when reports expose them.
  const expansionPlan = report && dms && !dms.expansions.length && !hasHrms && salesRole.dailyCapacity > 0 && hrms && salesRule
    ? content.operations?.dms?.expansionTerms.flatMap(terms => {
      const blocked = (reason: string) => { expansionBlocks.push(`${terms.id}: ${reason}`); return [] }
      if (terms.regionId === player.regionId) return blocked('not a paid cross-region path')
      if (!content.regions.some(row => row.id === terms.regionId && row.open)) return blocked('region closed')
      if (!player.partnerOutletIds.length) return blocked('no own home-outlet observations')
      if (!terms.outletIds.every(id => !player.partnerOutletIds.includes(id) && content.outlets.some(outlet => outlet.id === id
        && (outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage)))) return blocked('outlets already partnered or storage incompatible')
      const homeSales = Math.ceil(player.partnerOutletIds.length / salesRole.dailyCapacity)
      const awaySales = Math.max(terms.requiredSales, Math.ceil(terms.outletIds.length / salesRole.dailyCapacity))
      const hires = Math.max(0, homeSales + awaySales - totalSales)
      const headcount = hrms.groups.filter(row => row.regionId === player.regionId && row.role === 'sales').reduce((sum, row) => sum + row.headcount, 0)
      const limit = staffing?.regionLimits.find(row => row.regionId === player.regionId && row.role === 'sales')?.maxHeadcount ?? MAX_COMMAND_HEADCOUNT
      if (headcount + baseHires + hires > limit || totalSales + hires > MAX_COMMAND_HEADCOUNT) return blocked(`sales limit: need=${headcount + baseHires + hires}, limit=${limit}`)
      const readyDay = Math.max(day, ...salesGroups.map(row => row.effectiveDay),
        hires + baseHires ? day + salesRule.hireDelayDays : day)
      const waitWeeks = Math.max(stars('dms') ? 0 : 1, hires ? 1 : 0, Math.ceil((readyDay - day) / 7))
      const addedSales = Math.max(0, homeSales + awaySales - content.startingWorkforce.sales)
      const replacements = (BigInt(addedSales) * BigInt(staffing?.advancedContent.churnBpsByRole.sales ?? 0) * BigInt(weeksLeft + 1) + 9999n) / 10_000n
      const productiveWeeks = Math.max(0, weeksLeft - waitWeeks - Math.ceil(terms.leadTimeDays / 7)
        - Number(replacements) * (1 + Math.ceil(salesRule.hireDelayDays / 7)))
      const weekly = delivered * BigInt(terms.outletIds.length) / BigInt(player.partnerOutletIds.length)
      if (!productiveWeeks) return blocked(`no productive horizon: waitWeeks=${waitWeeks}, leadTimeDays=${terms.leadTimeDays}`)
      if (delivered + backlog + weekly > dailyPick(day + waitWeeks * 7) * 7n) return blocked('insufficient picking headroom after home backlog')
      const hireCost = BigInt(hires) * BigInt(salesRule.hireCostPerHeadVnd)
      const addedWages = BigInt(addedSales) * BigInt(salesWage)
      const replacementCost = replacements * BigInt(salesRule.hireCostPerHeadVnd)
      const futureCost = BigInt(terms.costVnd) + hireCost + replacementCost + addedWages * BigInt(weeksLeft + 1)
      // Fund two weeks of incremental stock/freight without changing service2's base orders.
      const workingCash = (procurement + freight) * BigInt(terms.outletIds.length) * 2n / BigInt(player.partnerOutletIds.length)
      const cash = BigInt(terms.costVnd) + hireCost + replacementCost + 2n * addedWages + workingCash
      const gain = weekly * margin * BigInt(productiveWeeks)
      return [{ terms, awaySales, hires, waitWeeks, productiveWeeks, addedWages, futureCost, cash, gain }]
    }).sort((a, b) => {
      const difference = (b.gain - b.futureCost) - (a.gain - a.futureCost)
      return difference > 0n ? 1 : difference < 0n ? -1 : a.terms.id.localeCompare(b.terms.id)
    })[0] : undefined
  const expansionDetail = expansionPlan ? `Expansion ${expansionPlan.terms.id}: hires=${expansionPlan.hires}, waitWeeks=${expansionPlan.waitWeeks}, productiveWeeks=${expansionPlan.productiveWeeks}, addedWagesVnd=${expansionPlan.addedWages}, expansionVnd=${expansionPlan.terms.costVnd}, pathCashVnd=${expansionPlan.cash}`
    : dms?.expansions.length ? 'Expansion already committed; no second expansion valued'
      : expansionBlocks.join('; ') || 'No feasible expansion: missing own report, DMS/staffing state or expansion terms'
  const expansionHire: Command | undefined = expansionPlan?.hires
    ? { type: 'HIRE', role: 'sales', count: expansionPlan.hires, regionId: player.regionId! } : undefined
  let expansionFunded = false, expansionFailure = ''
  const fundExpansion = () => {
    if (!expansionPlan || expansionPlan.cash > remaining) return false
    const path: Command[] = expansionHire ? [expansionHire] : []
    // Opening entitlements are frozen: buying DMS today cannot authorize today's expansion.
    if (stars('dms') && !expansionPlan.waitWeeks) path.push(
      { type: 'SET_SALES_ASSIGNMENT', assignments: [
        { regionId: player.regionId!, headcount: sales - expansionPlan.awaySales },
        { regionId: expansionPlan.terms.regionId, headcount: expansionPlan.awaySales }] },
      { type: 'EXPAND_OUTLETS', regionId: expansionPlan.terms.regionId, budgetVnd: expansionPlan.terms.costVnd })
    expansionFailure = validateCommands(state, player.id, [...commands, ...path], content, config).rejected.map(row => row.reason).join('; ')
    if (expansionFailure) return false
    commands.push(...path)
    remaining -= expansionPlan.cash
    expansionFunded = true
    return true
  }
  const dmsFee = BigInt(catalogue.families.find(row => row.id === 'dms')?.stars[Math.max(0, stars('dms') - 1)]?.weeklyFeeVnd ?? 0)
  let buyFailure = ''
  const buy = (command: TechCommand) => {
    buyFailure = ''
    if (remaining < 0n) { buyFailure = 'Protected operating surplus exhausted'; return false }
    try {
      const step = applyTechCommand(ctx, tech!, command, Number(remaining))
      if ((command.type === 'BUY_DIRECT_ACTIVE' || command.type === 'BUY_OFFER') && command.equip) {
        const selectedOffer = command.type === 'BUY_OFFER' ? tech.shop.offers.find(row => row.offerId === command.offerId) : undefined
        const productId = command.type === 'BUY_DIRECT_ACTIVE' ? command.productId
          : selectedOffer?.status === 'AVAILABLE' ? selectedOffer.productId : undefined
        if (!step.company.products.some(row => row.productId === productId && row.equipped)) {
          buyFailure = 'Purchase would leave the valued product unequipped (IT capacity or family slot)'
          return false
        }
      }
      const old = tech
      tech = step.company
      const nextFees = upkeep(), cost = remaining - BigInt(step.cashVnd) + nextFees - fees
      if (cost > remaining || !add(command, cost)) {
        buyFailure = cost > remaining ? 'Purchase plus upkeep exceeds protected operating surplus'
          : validateCommands(state, player.id, [...commands, command], content, config).rejected.map(row => row.reason).join('; ')
        tech = old; return false
      }
      fees = nextFees
      return true
    } catch (error) {
      // Visible offers can be stale or slot/gate blocked; never bypass the authoritative shop transition.
      buyFailure = error instanceof Error ? error.message : 'Authoritative shop transition rejected'
      return false
    }
  }
  const budget = state.erpState?.companies.find(row => row.companyId === player.id)?.budget
  if (stars('erp') >= 2 && budget) {
    const purchasing = budget.departments.find(row => row.departmentId === 'purchasing')
    const planned = commands.reduce((sum, command) => {
      if (command.type !== 'PLACE_PO') return sum
      const cost = content.suppliers.find(row => row.id === command.supplierId)!.offers.find(row => row.skuId === command.skuId)!.unitCostVnd
      return sum + BigInt(command.qty) * BigInt(cost)
    }, BigInt(purchasing?.reservedVnd ?? 0))
    if (planned > BigInt(purchasing?.limitVnd ?? 0)) {
      const command: Command = { type: 'SET_ERP_BUDGET', limits: [
        ...budget.departments.filter(row => row.departmentId !== 'purchasing').map(row => ({ departmentId: row.departmentId, limitVnd: row.limitVnd })),
        { departmentId: 'purchasing', limitVnd: Number(planned) },
      ] }
      // Raise the cap before placing orders; validating a repair after a rejected PO cannot rescue that PO.
      if (valid([command, ...commands])) commands.unshift(command)
    }
  }
  const scopes = techApplicabilityKeys(catalogue, ctx.business, state.round)
  // shortcut: receivables are tied-up cash, not ERP profit; price new ERP only when incremental financed sales are observable.
  const families = catalogue.families
  const committedExpansion = dms?.expansions.find(row => row.regionId !== player.regionId)
  let maintenance: { reason: TechDecision['reason']; detail: string } | undefined
  if (committedExpansion) {
    maintenance = { reason: 'BLOCKED', detail: 'Committed expansion requires opening DMS without an unvalued HRMS regional transfer path' }
    if (stars('dms') && !hasHrms && salesRule && salesRole.dailyCapacity > 0) {
      const home = Math.ceil(player.partnerOutletIds.filter(id => !committedExpansion.outletIds.includes(id)).length / salesRole.dailyCapacity)
      const away = Math.max(committedExpansion.requiredSales, Math.ceil(committedExpansion.outletIds.length / salesRole.dailyCapacity))
      const hires = Math.max(0, home + away - totalSales)
      const funded = !hires || add({ type: 'HIRE', role: 'sales', count: hires, regionId: player.regionId! },
        BigInt(hires) * (BigInt(salesRule.hireCostPerHeadVnd) + 2n * BigInt(salesWage)))
      const assignedAway = Math.max(committedExpansion.completedDay === null ? Math.min(sales, committedExpansion.requiredSales) : 0,
        Math.min(away, Math.max(0, sales - home)))
      const assigned = add({ type: 'SET_SALES_ASSIGNMENT', assignments: [
        { regionId: player.regionId!, headcount: sales - assignedAway },
        { regionId: committedExpansion.regionId, headcount: assignedAway }] })
      maintenance = { reason: !funded ? 'PATH_UNFUNDED' : !assigned ? 'BLOCKED' : 'ALREADY_OWNED',
        detail: `Expansion ${committedExpansion.id}: replacementHires=${hires}, staffingFunded=${funded}, assignmentsIssued=${assigned}` }
    }
  }
  if (stars('dms') && expansionPlan && expansionPlan.gain > expansionPlan.futureCost + dmsFee * BigInt(weeksLeft)) fundExpansion()
  const valuedFamilies = new Set<string>()
  const shop = () => {
    for (const family of families) {
      buyFailure = ''
      const owned = tech.products.find(row => row.familyId === family.id && row.equipped)
      const target = family.id === 'dms' && owned ? owned.stars : Math.min(3, owned ? owned.stars + 1 : 1)
      let gain = 0n, futureCost = 0n, price = 0, marginalFees = 0n
      let detail = family.id === 'dms' ? expansionDetail : ''
      const available = remaining
      const record = (reason: TechDecision['reason'], bought = false) => {
        if (onDecision) {
          const money = (value: bigint) => SignedMoneyVndSchema.parse(Number(value))
          onDecision(TechDecisionSchema.parse({ familyId: family.id, targetStars: target, refreshIndex: tech.shop.rerollsUsed,
            weeksLeft, estimatedGainVnd: money(gain), priceVnd: price, remainingFeesVnd: money(marginalFees * BigInt(weeksLeft)),
            futureCostVnd: money(futureCost), totalCostVnd: money(BigInt(price) + marginalFees * BigInt(weeksLeft) + futureCost),
            surplusVnd: money(available), decision: bought ? 'BUY' : 'SKIP', reason,
            detail: [detail, reason === 'BLOCKED' ? buyFailure : ''].filter(Boolean).join('; ') || reason }))
        }
      }
      const offer = tech.shop.offers.find(row => row.status === 'AVAILABLE' && (!tier1Only || row.targetStars === 1)
        && catalogue.products.some(product => product.id === row.productId && product.familyId === family.id)
        && (!owned || row.productId === owned.productId))
      const next = family.stars[target - 1]!
      const current = owned ? family.stars[owned.stars - 1]! : undefined
      price = offer?.status === 'AVAILABLE' ? offer.priceVnd : family.kind === 'ACTIVE'
        ? Number((BigInt(family.basePriceVnd) * BigInt(catalogue.rules.directFirstActivePriceBps) + 9999n) / 10_000n)
        : family.basePriceVnd * target
      marginalFees = BigInt(next.weeklyFeeVnd - (current?.weeklyFeeVnd ?? 0))
      const nextEffects = 'effects' in next ? next.effects : []
      const currentEffects = current && 'effects' in current ? current.effects : []
      const delta = (metric: string) => (nextEffects.find(row => row.metric === metric)?.value ?? 0) - (currentEffects.find(row => row.metric === metric)?.value ?? 0)
      if (!family.enabled || !family.applicability.every(scope => scopes.includes(scope))) {
        detail = !family.enabled ? 'Family disabled' : 'Family not applicable to own business'
        record('BLOCKED'); continue
      }
      if (family.id === 'hrms' && tech.products.some(row => row.familyId === 'dms')) {
        detail = 'HRMS would remove destination sales capacity without a valued regional transfer plan'
        record('NO_LIVE_GAIN'); continue
      }
      if (family.id === 'dms' && owned) {
        price = 0; marginalFees = dmsFee
        if (maintenance) { detail = maintenance.detail; record(maintenance.reason); continue }
        gain = expansionPlan?.gain ?? 0n; futureCost = expansionPlan?.futureCost ?? 0n
        detail += expansionFunded ? '; path funded; waiting for staff/licence or issuing expansion' : '; path not funded'
        if (expansionFailure) detail += '; ' + expansionFailure
        record(!report ? 'NO_REPORT' : !expansionPlan || gain <= 0n ? 'NO_LIVE_GAIN'
          : gain <= futureCost + dmsFee * BigInt(weeksLeft) ? 'NOT_PROFITABLE' : expansionFailure ? 'BLOCKED'
            : !expansionFunded ? 'PATH_UNFUNDED' : 'ALREADY_OWNED')
        continue
      }
      if (tier1Only && family.tier !== 1) { record('TIER1_ONLY'); continue }
      // The isolated trial never repurchases a family, even if its first product is benched.
      if (tier1Only && tech.products.some(row => row.familyId === family.id)) { record('ALREADY_OWNED'); continue }
      if (owned?.stars === 3) { record('MAX_STARS'); continue }
      if (!weeksLeft) { record('HORIZON'); continue }
      if (owned && (['dms', 'erp'].includes(family.id) || family.id === 'hrms' && owned.stars >= 2)) { record('UNVALUED_UPGRADE'); continue }
      const openingStars = stars(family.id)
      const openingVector = family.kind === 'PASSIVE' && openingStars ? family.stars[openingStars - 1]!.effects : []
      const withoutCurrent = effects.filter(effect => !openingVector.includes(effect))
      const currentAll = [...withoutCurrent, ...currentEffects]
      const nextAll = [...withoutCurrent, ...nextEffects]
      const saving = (base: bigint, metric: TechEffect['metric'], cap: number) =>
        reduced(base, currentAll, metric, cap) - reduced(base, nextAll, metric, cap)
      if (family.id === 'wms') {
        const extra = pickingBinds ? weeklyPick * BigInt(delta('pick_capacity')) / BigInt(10_000 + pickBonus) : 0n
        gain = ((extra < backlog ? extra : backlog) * margin
          + saving(receiptLossCost, 'process_loss', catalogue.rules.caps.processLossReductionBps)) * BigInt(weeksLeft)
      } else if (family.id === 'tms' && freight > 0n && costs >= freight) {
        gain = saving(freight, 'transport_cost', catalogue.rules.caps.costReductionBps) * BigInt(weeksLeft)
      } else if (family.id === 'camera_ai') {
        gain = saving(theftCost, 'theft_loss', catalogue.rules.caps.theftLossReductionBps) * BigInt(weeksLeft)
      } else if (family.id === 'rpa' && bases) {
        const base = BigInt(bases.adminMinutesPerOrder) * 60n
        const cost = (selected: TechEffect[]) => reduced(reduced(base, selected, 'admin_workload', 10_000)
          * BigInt(bases.variableAdminVndPerMinute) / 60n, selected, 'admin_cost', catalogue.rules.caps.costReductionBps)
        gain = (cost(currentAll) - cost(nextAll)) * adminOrders * BigInt(weeksLeft)
      } else if (family.id === 'crm' && bases && report) {
        const retained = (selected: TechEffect[]) => Math.min(catalogue.rules.caps.retentionBps,
          bases.repeatOrderRetentionBps + selected.filter(row => row.metric === 'retention').reduce((sum, row) => sum + row.value, 0))
        const before = retained(currentAll), after = retained(nextAll)
        // shortcut: sold-and-delivered scopes proxy repeat allocations; replace with exact retained-order packs when reported.
        const repeat = report.clusterSku.filter(row => row.shelfSold > 0).reduce((sum, row) => sum + BigInt(row.delivered), 0n)
        const extra = before ? repeat * BigInt(Math.max(0, after - before)) / BigInt(before) : 0n
        const headroom = weeklyPick > delivered + backlog ? weeklyPick - delivered - backlog : 0n
        gain = (extra < headroom ? extra : headroom) * margin * BigInt(weeksLeft)
      } else if (family.id === 'hrms' && !tier1Only && trainingGain > 0n) {
        gain = trainingGain
        if (target === 1) futureCost = BigInt(2 * family.basePriceVnd) + BigInt(family.stars[1].weeklyFeeVnd - next.weeklyFeeVnd) * BigInt(weeksLeft)
      } else if (family.id === 'dms' && expansionPlan) {
        gain = expansionPlan.gain
        futureCost = expansionPlan.futureCost + marginalFees
      }
      if (!report) { record('NO_REPORT'); continue }
      if (gain <= 0n) { record('NO_LIVE_GAIN'); continue }
      valuedFamilies.add(family.id)
      if (gain <= BigInt(price) + marginalFees * BigInt(weeksLeft) + futureCost) { record('NOT_PROFITABLE'); continue }
      if (family.id === 'hrms' && training && BigInt(price + training.costPerHeadVnd) + marginalFees + futureCost > remaining) {
        record('PATH_UNFUNDED'); continue
      }
      if (family.id === 'dms' && expansionPlan) {
        if (BigInt(price) + marginalFees + expansionPlan.cash > remaining) { record('PATH_UNFUNDED'); continue }
        if (expansionHire && !valid([...commands, expansionHire])) {
          detail += '; ' + validateCommands(state, player.id, [...commands, expansionHire], content, config).rejected.map(row => row.reason).join('; ')
          record('BLOCKED'); continue
        }
      }
      let bought = false
      if (offer?.status === 'AVAILABLE') bought = buy({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
      else if (!owned && family.kind === 'ACTIVE' && !tech.everOwnedActiveFamilies.includes(family.id as 'dms' | 'erp' | 'hrms')) {
        const product = catalogue.products.filter(row => row.enabled && row.familyId === family.id
          && catalogue.vendors.some(vendor => vendor.enabled && vendor.id === row.vendorId)).sort((a, b) => a.id.localeCompare(b.id))[0]
        if (product) bought = buy({ type: 'BUY_DIRECT_ACTIVE', productId: product.id as Extract<TechCommand, { type: 'BUY_DIRECT_ACTIVE' }>['productId'], equip: true })
      } else { record('NO_OFFER'); continue }
      if (bought && family.id === 'dms') fundExpansion()
      record(bought ? 'BOUGHT' : 'BLOCKED', bought)
    }
    const focus = tech.products.find(row => row.equipped && row.familyId === 'hrms' && row.stars < 2 && trainingGain > 0n)
      ?? tech.products.find(row => row.equipped && ['wms', 'tms', 'crm', 'camera_ai', 'rpa'].includes(row.familyId) && row.stars < 3 && valuedFamilies.has(row.familyId))
    if (!tier1Only && focus && tech.shop.focusProductId !== focus.productId) buy({ type: 'SET_TECH_FOCUS', productId: focus.productId })
  }
  shop()
  const rerollLimit = rerollPolicy === 'max' ? catalogue.rules.maxRerollsPerWeek : rerollPolicy === 'one' ? 1 : 0
  while (tech.shop.rerollsUsed < rerollLimit && buy({ type: 'REROLL_SHOP' })) shop()

  // shortcut: own reports cannot price displaced rival sales; skip exclusives until incremental demand is observable.
  if (stars('hrms')) {
    for (let index = 0; index < commands.length; index++) {
      const command = commands[index]!
      if (command.type === 'HIRE') commands[index] = { ...command, regionId: player.regionId! }
    }
    if (stars('hrms') >= 2 && training && trainingGain > 0n) {
      add({ type: 'TRAIN_STAFF', regionId: player.regionId!, programId: training.id, count: 1 }, BigInt(training.costPerHeadVnd))
    }
  }
  if (stars('erp') && content.finance && state.financeState) {
    const limit = Number(BigInt(player.cash) > pending ? BigInt(player.cash) : pending)
    if (add({ type: 'SET_CREDIT_LIMITS', receivableLimitVnd: limit, payableLimitVnd: limit })) {
      for (let index = 0; index < commands.length; index++) {
        const command = commands[index]!
        if (command.type !== 'PLACE_PO') continue
        const term = content.finance.supplierCreditTerms.find(row => row.supplierId === command.supplierId)
        if (!term) continue
        const replacement: Command = { ...command, type: 'PLACE_CREDIT_PO', paymentTermDays: term.maxPaymentTermDays }
        const candidate = commands.filter((_, position) => position !== index)
        candidate.push(replacement)
        if (valid(candidate)) { commands.splice(index--, 1); commands.push(replacement) }
      }
    }
    // Auto-PO runs at the same weekly review as service2; a second order cannot improve its funded inventory position.
    if (stars('erp') === 3) add({ type: 'SET_ERP_CASH_FLOOR', enabled: true, minimumVnd: Number(fixed + 2n * wages) })
  }
  return commands
}
