import { type Command, type Content, type MatchConfig, type MatchState, type TechCommand, type WeeklyReport } from '@tc/contracts'
import { applyTechCommand, riskFixedReserve, techApplicabilityKeys, techEffects, validateCommands, type TechContext } from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from './match.ts'
import { service2Player } from './service2-player.ts'

/** Service2's prices, supplier choices and quantities, with purchases funded only from operating surplus. */
export function techPlayer(state: MatchState, content: Content, previous?: WeeklyReport, coverDays = 14,
  config: MatchConfig = matchConfig(0, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule,
    BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52), tier1Only = false): Command[] {
  const player = state.companies.find(row => row.profile === 'PLAYER')!
  let tech = state.techState?.companies.find(row => row.companyId === player.id)
  if (!tech || !content.tech || state.phase !== 'PREPARE') return service2Player(state, content, previous, coverDays)
  const catalogue = content.tech
  const ctx: TechContext = { seed: config.seed, content: catalogue, durationWeeks: state.techState!.durationWeeks,
    business: { company: player, content, channels: state.channelsState?.companies.find(row => row.companyId === player.id) } }
  const opening = techEffects(ctx, tech).activeProducts
  const stars = (familyId: string) => opening.find(row => row.familyId === familyId)?.stars ?? 0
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
  const commands = service2Player(operational, content, previous, coverDays)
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
  const scopes = techApplicabilityKeys(catalogue, ctx.business, state.round)
  const families = catalogue.families.filter(row => row.enabled && (!tier1Only || row.tier === 1) && (['dms', 'erp', 'hrms'].includes(row.id)
    || row.tier === 1 && row.kind === 'PASSIVE' && row.applicability.every(scope => scopes.includes(scope))
      && (row.id === 'crm' || Boolean(state.riskState))))
  for (const family of families) {
    // The isolated trial never repurchases a family, even if its first product is benched.
    if (tier1Only && tech.products.some(row => row.familyId === family.id)) continue
    const owned = tech.products.find(row => row.familyId === family.id && row.equipped)
    if (owned && state.round < 10) continue
    if (owned?.stars === 3 || state.round >= state.techState!.durationWeeks) continue
    const offer = tech.shop.offers.find(row => row.status === 'AVAILABLE' && (!tier1Only || row.targetStars === 1)
      && catalogue.products.some(product => product.id === row.productId && product.familyId === family.id)
      && (!owned || row.productId === owned.productId))
    if (offer?.status === 'AVAILABLE') buy({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
    else if (!owned && family.kind === 'ACTIVE' && !tech.everOwnedActiveFamilies.includes(family.id as 'dms' | 'erp' | 'hrms')) {
      const product = catalogue.products.filter(row => row.enabled && row.familyId === family.id
        && catalogue.vendors.some(vendor => vendor.enabled && vendor.id === row.vendorId)).sort((a, b) => a.id.localeCompare(b.id))[0]
      if (product) buy({ type: 'BUY_DIRECT_ACTIVE', productId: product.id as Extract<TechCommand, { type: 'BUY_DIRECT_ACTIVE' }>['productId'], equip: true })
    }
  }
  const focus = tech.products.find(row => row.equipped && row.familyId === 'hrms' && row.stars < 2)
    ?? tech.products.find(row => row.equipped && row.stars < 3)
  if (!tier1Only && focus && tech.shop.focusProductId !== focus.productId) buy({ type: 'SET_TECH_FOCUS', productId: focus.productId })

  // Opening entitlements are frozen by the engine: newly bought/upgraded apps are used next week.
  const day = (state.round - 1) * 7 + 1
  const dms = state.dmsState?.companies.find(row => row.companyId === player.id)
  if (stars('dms') && dms && content.operations?.dms) {
    const sales = player.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= day).reduce((sum, row) => sum + row.headcount, 0)
    const storage = content.categories.find(row => row.id === player.categoryId)!.storage
    const expansion = content.operations.dms.expansionTerms.filter(row => row.regionId !== player.regionId
      && !dms.expansions.some(old => old.id === row.id) && row.requiredSales < sales
      && row.outletIds.every(id => !player.partnerOutletIds.includes(id) && content.outlets.some(outlet => outlet.id === id
        && (outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage))))
      .sort((a, b) => a.costVnd - b.costVnd || a.id.localeCompare(b.id))[0]
    if (expansion && !dms.expansions.length && day + expansion.leadTimeDays <= state.techState!.durationWeeks * 7) {
      const assignments = [{ regionId: player.regionId!, headcount: sales - expansion.requiredSales },
        { regionId: expansion.regionId, headcount: expansion.requiredSales }]
      const assignment: Command = { type: 'SET_SALES_ASSIGNMENT', assignments }
      const expand: Command = { type: 'EXPAND_OUTLETS', regionId: expansion.regionId, budgetVnd: expansion.costVnd }
      if (BigInt(expansion.costVnd) <= remaining && valid([...commands, assignment, expand])) {
        commands.push(assignment, expand)
        remaining -= BigInt(expansion.costVnd)
      }
    }
    if (stars('dms') === 3) {
      const terms = content.operations.dms.exclusiveTerms?.find(row => player.partnerOutletIds.includes(row.outletId)
        && content.skus.some(sku => sku.id === row.skuId && sku.categoryId === player.categoryId)
        && !dms.exclusives?.some(old => old.id === row.id))
      if (terms) add({ type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: terms.id, budgetVnd: terms.costVnd }, BigInt(terms.costVnd))
    }
  }
  if (stars('hrms')) {
    for (let index = 0; index < commands.length; index++) {
      const command = commands[index]!
      if (command.type === 'HIRE') commands[index] = { ...command, regionId: player.regionId! }
    }
    const hrms = state.hrmsState?.companies.find(row => row.companyId === player.id)
    for (const program of stars('hrms') >= 2 ? content.operations?.hrms?.advancedContent.trainingPrograms ?? [] : []) {
      if (program.requiresExpert || program.requiresManager || day + 1 + program.durationDays > state.techState!.durationWeeks * 7) continue
      const count = hrms?.groups.filter(row => row.regionId === player.regionId && row.role === program.role
        && row.effectiveDay <= day && !row.manager && !row.executiveProfileId && !row.training
        && (row.capacityBonusBps ?? 0) < program.capacityBonusBps).reduce((sum, row) => sum + row.headcount, 0) ?? 0
      if (count) add({ type: 'TRAIN_STAFF', regionId: player.regionId!, programId: program.id, count }, BigInt(program.costPerHeadVnd) * BigInt(count))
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
    if (stars('erp') === 3) add({ type: 'SET_ERP_CASH_FLOOR', enabled: true, minimumVnd: Number(2n * wages) })
  }
  return commands
}
