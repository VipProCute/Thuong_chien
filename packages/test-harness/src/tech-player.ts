import { z } from 'zod'
import { type Command, type Content, type MatchConfig, type MatchState, type TechCommand, type WeeklyReport } from '@tc/contracts'
import { applyTechCommand, riskFixedReserve, techApplicabilityKeys, techEffects, validateCommands, type TechContext } from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from './match.ts'
import { service2Player } from './service2-player.ts'

export const TechRerollPolicySchema = z.enum(['none', 'one', 'max'])
export type TechRerollPolicy = z.infer<typeof TechRerollPolicySchema>

/** Service2's prices, supplier choices and quantities, with purchases funded only from operating surplus. */
export function techPlayer(state: MatchState, content: Content, previous?: WeeklyReport, coverDays = 14,
  config: MatchConfig = matchConfig(0, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule,
    BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52), tier1Only = false, rerollPolicy: TechRerollPolicy = 'none'): Command[] {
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
  const sales = player.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= day).reduce((sum, row) => sum + row.headcount, 0)
  const storage = content.categories.find(row => row.id === player.categoryId)!.storage
  const expansion = report && dms && !dms.expansions.length && !pickingBinds ? content.operations?.dms?.expansionTerms.filter(row => row.regionId !== player.regionId
    && row.requiredSales < sales && day + row.leadTimeDays < state.techState!.durationWeeks * 7
    && row.outletIds.every(id => !player.partnerOutletIds.includes(id) && content.outlets.some(outlet => outlet.id === id
      && (outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage))))
    .sort((a, b) => a.costVnd - b.costVnd || a.id.localeCompare(b.id))[0] : undefined
  const expansionWeekly = expansion && player.partnerOutletIds.length ? delivered * BigInt(expansion.outletIds.length) / BigInt(player.partnerOutletIds.length) : 0n
  const salesCapacity = content.roles.find(row => row.role === 'sales')!.dailyCapacity
  const expansionGain = expansion && (sales - expansion.requiredSales) * salesCapacity >= player.partnerOutletIds.length
    && expansion.requiredSales * salesCapacity >= expansion.outletIds.length && delivered + expansionWeekly <= dailyPick(day) * 7n
    ? expansionWeekly * margin * BigInt(Math.max(0, weeksLeft - Math.ceil(expansion.leadTimeDays / 7))) - BigInt(expansion.costVnd) : 0n
  const upkeep = () => tech!.products.filter(row => row.equipped).reduce((sum, row) => sum
    + BigInt(catalogue.families.find(family => family.id === row.familyId)!.stars[row.stars - 1]!.weeklyFeeVnd), 0n)
  let fees = upkeep()
  const wages = player.workforce.reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n)
  const pending = state.purchaseOrders.filter(row => row.companyId === player.id)
    .reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd), 0n)
  const due = state.payables.filter(row => row.companyId === player.id && row.dueDay <= state.round * 7)
    .reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n)
  const fixed = riskFixedReserve(state, player, content) + due + fees
  const cash = BigInt(player.cash) > fixed ? BigInt(player.cash) - fixed : 0n
  const operational = { ...state, companies: state.companies.map(row => row.id === player.id ? { ...row, cash: Number(cash) } : row) }
  const commands = service2Player(operational, content, report, coverDays)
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
  const buy = (command: TechCommand) => {
    if (remaining < 0n) return false
    try {
      const step = applyTechCommand(ctx, tech!, command, Number(remaining))
      const old = tech
      tech = step.company
      const nextFees = upkeep(), cost = remaining - BigInt(step.cashVnd) + nextFees - fees
      if (cost > remaining || !add(command, cost)) { tech = old; return false }
      fees = nextFees
      return true
    } catch {
      // Visible offers can be stale or slot/gate blocked; never bypass the authoritative shop transition.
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
  const families = catalogue.families.filter(row => row.enabled && (!tier1Only || row.tier === 1)
    && row.applicability.every(scope => scopes.includes(scope)) && (
      row.id === 'wms' && pickingBinds || row.id === 'tms' && freight > 0n && costs >= freight
      || row.id === 'hrms' && !tier1Only && trainingGain > 0n || row.id === 'dms' && expansionGain > 0n))
  const shop = () => {
    for (const family of families) {
      // The isolated trial never repurchases a family, even if its first product is benched.
      if (tier1Only && tech.products.some(row => row.familyId === family.id)) continue
      const owned = tech.products.find(row => row.familyId === family.id && row.equipped)
      if (owned?.stars === 3 || !weeksLeft || owned && ['dms', 'erp'].includes(family.id) || family.id === 'hrms' && owned && owned.stars >= 2) continue
      const offer = tech.shop.offers.find(row => row.status === 'AVAILABLE' && (!tier1Only || row.targetStars === 1)
        && catalogue.products.some(product => product.id === row.productId && product.familyId === family.id)
        && (!owned || row.productId === owned.productId))
      const target = owned ? owned.stars + 1 : 1
      const next = family.stars[target - 1]!
      const current = owned ? family.stars[owned.stars - 1]! : undefined
      const price = offer?.status === 'AVAILABLE' ? offer.priceVnd : Math.ceil(family.basePriceVnd * catalogue.rules.directFirstActivePriceBps / 10_000)
      const marginalFees = BigInt(next.weeklyFeeVnd - (current?.weeklyFeeVnd ?? 0))
      const nextEffects = 'effects' in next ? next.effects : []
      const currentEffects = current && 'effects' in current ? current.effects : []
      const delta = (metric: string) => (nextEffects.find(row => row.metric === metric)?.value ?? 0) - (currentEffects.find(row => row.metric === metric)?.value ?? 0)
      let gain = 0n, futureCost = 0n
      if (family.id === 'wms') {
        const extra = weeklyPick * BigInt(delta('pick_capacity')) / BigInt(10_000 + pickBonus)
        gain = (extra < backlog ? extra : backlog) * margin * BigInt(weeksLeft)
      } else if (family.id === 'tms') {
        const saving = freight * BigInt(delta('transport_cost')) / 10_000n
        gain = saving * BigInt(weeksLeft)
      } else if (family.id === 'hrms') {
        gain = trainingGain
        if (target === 1) futureCost = BigInt(2 * family.basePriceVnd) + BigInt(family.stars[1].weeklyFeeVnd - next.weeklyFeeVnd) * BigInt(weeksLeft)
      } else if (family.id === 'dms') gain = expansionGain
      if (gain <= BigInt(price) + marginalFees * BigInt(weeksLeft) + futureCost) continue
      if (family.id === 'hrms' && training && BigInt(price + training.costPerHeadVnd) + marginalFees + futureCost > remaining) continue
      if (offer?.status === 'AVAILABLE') buy({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
      else if (!owned && family.kind === 'ACTIVE' && !tech.everOwnedActiveFamilies.includes(family.id as 'dms' | 'erp' | 'hrms')) {
        const product = catalogue.products.filter(row => row.enabled && row.familyId === family.id
          && catalogue.vendors.some(vendor => vendor.enabled && vendor.id === row.vendorId)).sort((a, b) => a.id.localeCompare(b.id))[0]
        if (product) buy({ type: 'BUY_DIRECT_ACTIVE', productId: product.id as Extract<TechCommand, { type: 'BUY_DIRECT_ACTIVE' }>['productId'], equip: true })
      }
    }
    const focus = tech.products.find(row => row.equipped && row.familyId === 'hrms' && row.stars < 2 && trainingGain > 0n)
      ?? tech.products.find(row => row.equipped && ['wms', 'tms'].includes(row.familyId) && row.stars < 3 && families.some(family => family.id === row.familyId))
    if (!tier1Only && focus && tech.shop.focusProductId !== focus.productId) buy({ type: 'SET_TECH_FOCUS', productId: focus.productId })
  }
  shop()
  const rerollLimit = rerollPolicy === 'max' ? catalogue.rules.maxRerollsPerWeek : rerollPolicy === 'one' ? 1 : 0
  while (tech.shop.rerollsUsed < rerollLimit && buy({ type: 'REROLL_SHOP' })) shop()

  // Opening entitlements are frozen by the engine: newly bought/upgraded apps are used next week.
  if (stars('dms') && dms && expansion && expansionGain > 0n) {
    const assignments = [{ regionId: player.regionId!, headcount: sales - expansion.requiredSales },
      { regionId: expansion.regionId, headcount: expansion.requiredSales }]
    const assignment: Command = { type: 'SET_SALES_ASSIGNMENT', assignments }
    const expand: Command = { type: 'EXPAND_OUTLETS', regionId: expansion.regionId, budgetVnd: expansion.costVnd }
    if (BigInt(expansion.costVnd) <= remaining && valid([...commands, assignment, expand])) {
      commands.push(assignment, expand)
      remaining -= BigInt(expansion.costVnd)
    }
  }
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
