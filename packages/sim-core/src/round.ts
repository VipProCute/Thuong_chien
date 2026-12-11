import { MatchChannelStateSchema, PublicChannelContentSchema, LedgerBalancesSchema, LedgerEntrySchema, RiskIncidentSchema, RiskMatchStateSchema, RiskWarningSchema, mulDivFloor } from '@tc/contracts'
import { getDisruptionCardRejection, resolveDisruptionCards, type DisruptionCardPlay } from './risk/cards.ts'
import { planCardRound, traceNotices, traceReorderMultipliers } from './risk/intelligence.ts'
import { resolveCyberIncidents, type CyberIncidentInput } from './risk/cyber.ts'
import { resolveHazards, type HazardContext, type HazardResult } from './risk/hazards.ts'
import { openInsuranceClaim, settleDueClaims } from './risk/insurance.ts'
import { applyInsuranceCommand, isRiskCommand, riskFixedReserve, riskManualMode, riskOpening, riskPremium } from './validate.ts'
import type { Company, Content, FinalRankedResult, InventoryLot, LedgerEntry, MatchState, ResolveWeek, ScoringWeek, WeeklyReport } from '@tc/contracts'
import { marketModels } from './market/index.ts'
import { advanceSectorSwitch, canPlaceSectorPurchaseOrder, lockSectorSwitch, sectorLockInput, sectorOutletAccepts, sectorReadiness, validateSectorSwitch } from './sector.ts'
import { allocateSharedCapacity } from './market/allocation.ts'
import { recordOutletStockDay } from './market/reorder.ts'
import type { MarketCarry, MarketModel, OnlineOffer, SellOutInput, ShelfSale, ShelfStock } from './market/types.ts'
import { createRng, seedFor } from './rng/index.ts'
import { applyEntries, collect, costOfSale, entry, payLogistics, payRent, paySupplier, payWages, receiveGoods, saleOnCredit } from './ledger/index.ts'
import { buildAlerts, type AlertActivity } from './alerts.ts'
import { consume, expire, moveToShelf, pickFefo, receive } from './inventory/index.ts'
import { eventSchedule, modifiersFor, newsFor } from './events/index.ts'
import { scoreFinalMatch } from './scoring.ts'
import { applyTechCommand, isTechCommand, lockTechCompany, techEffects, TECH_UPKEEP_SUPPLIER, type TechStep } from './tech/lifecycle.ts'
import { settleTechArrear } from './tech/maintenance.ts'
import { applySupplyPassiveEffects, type SupplyEffectBases } from './tech/supply.ts'
import { applyPlatformEffects, type PlatformEffectBases } from './tech/platform.ts'
import { collectOwnResearchReport, getResearchOwnerView } from './tech/data.ts'
import { activateSitesValidated as activateSites, closeSiteValidated as closeSite, resolveSiteOpeningsValidated as resolveSiteOpenings, weeklySiteCostsValidated as weeklySiteCosts } from './channels/sites.ts'
import {
  activateOnlineChannelsValidated as activateOnlineChannels, collectOnlineSettlementValidated as collectOnlineSettlement,
  createOnlineDispatchDayValidated as createOnlineDispatchDay, deliverOnlineOrderValidated as deliverOnlineOrder,
  plannedReturnDayValidated as plannedReturnDay, pruneOnlineOrdersValidated as pruneOnlineOrders,
  returnOnlineOrderValidated as returnOnlineOrder, weeklyOnlineFixedValidated as weeklyOnlineFixed,
} from './channels/online.ts'
import { createOwnedRetailDayValidated as createOwnedRetailDay } from './channels/retail.ts'
import { accrueErpLoanInterest, allocateErpAutoBudget, planErpAutoPurchase, repayErpLoan, reserveErpBudget, suspendErpAutomation } from './tech/erp.ts'
import { applyChannelCommand, applyErpCommand, applyFinanceCommand, availableCash, hrmsCompany, hrmsContext, hrmsLockEntries, isChannelCommand, isDmsCommand, isErpCommand, isFinanceCommand, isHrmsCommand, operationsFromContent, siteOpeningGate, type RoundOperations } from './validate.ts'
import { advanceDmsExpansions, applyDmsAutoExpansion, applyDmsCommands, createDmsCreditBook, getDmsSalesCapacity, prepareDmsMarket, prepareDmsPrices, prepareDmsRoundContent, reconcileDmsEntitlements, requireDmsMarketContent, resolveDmsExclusiveSupplier } from './tech/dms.ts'
import { applyHrmsAutomation, applyHrmsDraft, createHrmsState, getHrmsProductivity, settleHrmsWeek } from './tech/hrms.ts'

const checked = (n: number) => {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Simulation arithmetic overflow')
  return n || 0
}
// Default for content without logisticsPerPackVnd (GDD §2.2: transport cost per delivery, no figure given; 300đ/pack ≈ 3% of a 10,000đ pack is an assumption).
const LOGISTICS_PER_PACK_VND = 300
// Beta expense accounts are never posted by legacy rounds, so legacy profit is unchanged.
const PROFIT_ACCOUNTS: string[] = ['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance', 'interest', 'channel_fees', 'tech_fees', 'marketing', 'insurance']
// Obligations due every week whatever is sold (GDD §8.3 resilience); logistics and COGS scale with sales.
const MANDATORY_OPEX_ACCOUNTS: string[] = ['wages', 'rent']
const signed = (n: number) => {
  if (!Number.isSafeInteger(n)) throw new RangeError('Simulation arithmetic overflow')
  return n || 0
}
const product = (a: number, b: number) => checked(checked(a) * checked(b)) || 0
const wholesalePrice = (company: Company, sku: Content['skus'][number]) => Math.floor(mulDivFloor(sku.wholesalePriceVnd, company.policies.priceIndexBps, 10000) / 100) * 100
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const stable = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value !== null && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => compare(a, b)).map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`
  return JSON.stringify(value)
}
const hash = (value: unknown) => {
  let h = 2166136261
  for (const ch of stable(value)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return (h >>> 0).toString(16).padStart(8, '0')
}

export const makeResolveWeek = (models: Record<string, MarketModel>, hostOperations?: RoundOperations):
  ((...args: Parameters<ResolveWeek>) => ReturnType<ResolveWeek> & { hazardSkips?: HazardResult['skipped'] }) => (input, commands, config, content) => {
  const modelId = config.marketModel ?? 'logit-v1'
  const model = models[modelId]
  if (!Object.hasOwn(models, modelId) || !model) throw new Error(`Unknown market model ${modelId}`)
  if (content.tech) content = prepareDmsRoundContent(content)
  const operations = hostOperations ?? operationsFromContent(content, input)
  const state: MatchState = structuredClone(input)
  // Channel history and catalogue cross the round boundary once, not on every order/day/candidate.
  const channelTerms = content.tech ? content.channels : content.channels && PublicChannelContentSchema.parse(content.channels)
  if (state.channelsState) {
    state.channelsState = MatchChannelStateSchema.parse(state.channelsState)
    const customerKeys = new Set(content.cohorts.flatMap(cohort => ['MARKETPLACE', 'D2C'].map(kind => `${kind}:${cohort.id}`)))
    for (const company of state.channelsState.companies) {
      if (company.onlineCustomerKeys?.some(key => !customerKeys.has(key))
        || company.onlineOrders.some(order => !customerKeys.has(`${order.kind}:${order.cohortId}`))) throw new Error('Online customer key is not in content')
    }
    // Drop only orders already final at the end of last week, so nothing that changes this week ever disappears from the week's states.
    if (channelTerms && state.round > 1) state.channelsState.companies = state.channelsState.companies
      .map(channels => pruneOnlineOrders(channels, channelTerms.onlineChannels, state.round - 1))
  }
  if (state.sectorState && !content.sector) throw new Error('Sector state requires matching sector content')
  if (state.round < 1 || state.round > config.weeks || state.matchId !== config.matchId || state.contentVersion !== config.contentVersion || content.contentVersion !== config.contentVersion) throw new Error('Invalid round configuration')
  // Legacy rules never prune settled invoices or blocked POs, so state would grow for a whole year.
  if (config.weeks > 12 && config.stateRules !== 'v2') throw new Error('Matches longer than 12 weeks require stateRules v2')
  if (state.companies.some(c => c.id === 'local')) throw new Error('Company id local is reserved for local supply')
  const players = state.companies.filter(c => c.profile === 'PLAYER')
  if (!players.length) throw new Error('Missing player company')
  const companies = new Map(state.companies.map(company => [company.id, company]))
  const skus = new Map(content.skus.map(sku => [sku.id, sku]))
  const outletsById = new Map(content.outlets.map(outlet => [outlet.id, outlet]))
  const schedule = eventSchedule(config, content)
  const modifiers = modifiersFor(config, content, schedule, state.round)
  const activeNews = newsFor(config, content, schedule, state.round).filter(item => item.kind === 'EVENT')
  // Next-round warnings concern round + 2, which is not public in this report yet.
  const marketNews = newsFor(config, content, schedule, state.round + 1).filter(item => item.kind !== 'WARNING')
  for (const item of activeNews) if (!marketNews.some(next => next.kind === item.kind && next.id === item.id
    && next.regionIds.join(':') === item.regionIds.join(':') && next.categoryIds.join(':') === item.categoryIds.join(':'))) marketNews.push(item)
  const firstDay = (state.round - 1) * 7 + 1
  const ledger: LedgerEntry[] = []
  // Host diagnostics stay outside saved state, reports and the state hash.
  const hazardSkips: HazardResult['skipped'] = []
  const completedWork = new Map<string, number>()
  const observe = (companyId: string, regionId: string, role: string, count: number) => {
    const key = `${companyId}:${regionId}:${role}`
    completedWork.set(key, checked((completedWork.get(key) ?? 0) + count))
  }
  let serial = 0
  const id = (prefix: string) => `${prefix}_${state.round}_${++serial}`
  const post = (day: number, posting: Parameters<typeof entry>[4], cause: string) => {
    if (!posting.lines.some(line => line.debit || line.credit)) return
    const item = entry(id('tx'), state.round, day, cause, posting)
    state.ledgerBalances = applyEntries(state.ledgerBalances, [item], e => e.companyId)
    ledger.push(item)
    const home = companies.get(item.companyId)?.regionId
    if (home) observe(item.companyId, home, 'admin', 1)
  }
  const sectorOf = (companyId: string) => state.sectorState?.companies.find(row => row.companyId === companyId)
  const purchaseCategory = (company: Company) => sectorOf(company.id)?.activeProject?.toCategoryId ?? company.categoryId
  const sellingCategory = (company: Company, categoryId: string) => categoryId === company.categoryId
    || (sectorOf(company.id)?.recognition.some(row => row.categoryId === categoryId) ?? false)
  const placePo = (company: Company, supplierId: string, skuId: string, qty: number, day: number) => {
    const sector = sectorOf(company.id)
    if (sector && !canPlaceSectorPurchaseOrder(sector, skus.get(skuId)!.categoryId)) throw new Error('SKU does not belong to the purchasing sector')
    const offer = content.suppliers.find(s => s.id === supplierId)?.offers.find(o => o.skuId === skuId)
    if (!offer) throw new Error('Unknown supplier offer')
    const supply = modifiers.supply.get(`${company.regionId}:${skus.get(skuId)!.categoryId}`)
    const unitCostVnd = mulDivFloor(offer.unitCostVnd, supply?.supplierCostBps ?? 10000, 10000)
    const leadTimeDays = supply?.leadTimeBps === undefined || supply.leadTimeBps === 10000 ? offer.leadTimeDays
      : Math.max(1, checked(Number((BigInt(offer.leadTimeDays) * BigInt(supply.leadTimeBps) + 9999n) / 10000n)))
    const cost = product(qty, unitCostVnd)
    const erp = state.erpState?.companies.find(row => row.companyId === company.id)
    if (erp?.budget && cost) erp.budget = reserveErpBudget({ budget: erp.budget, departmentId: 'purchasing', amountVnd: cost })
    const poId = id('po')
    state.purchaseOrders.push({ id: poId, companyId: company.id, supplierId, skuId, qty, unitCostVnd, placedDay: day, etaDay: checked(day + leadTimeDays), payableId: null })
  }
  // Tech week order (docs/ENGINE-INTEGRATION.md): draft commands at lock → reactivate/bill upkeep → next week's shop.
  const techCtx = state.techState && content.tech ? { seed: config.seed, content: content.tech, durationWeeks: state.techState.durationWeeks,
    research: state.researchState && content.research ? { state: state.researchState, content: content.research } : undefined } : undefined
  const tech = new Map(state.techState?.companies.map(row => [row.companyId, row]))
  if (content.channels && state.channelsState) {
    state.channelsState = activateSites(state.channelsState, state.round)
    state.channelsState.companies = state.channelsState.companies.map(row => activateOnlineChannels(row, state.round))
  }
  const business = (company: Company) => ({ company, content, channels: state.channelsState?.companies.find(row => row.companyId === company.id) })
  // Freeze before this lock's purchases/sales: the previous lock, not the draft board, supplies the whole operating week.
  const effective = new Map(techCtx ? [...tech.values()].map(row => [row.companyId,
    techEffects({ ...techCtx, business: business(companies.get(row.companyId)!) }, row)]) : [])
  let operatingDay = firstDay
  const manualMode = (companyId: string) => riskManualMode(state, companyId, operatingDay)
  const activeStars = (companyId: string, familyId: string) => manualMode(companyId) && ['dms', 'erp', 'hrms'].includes(familyId) ? null
    : effective.get(companyId)?.activeProducts.find(row => row.familyId === familyId)?.stars ?? null
  const effects = new Map([...effective].map(([companyId, equipment]) => {
    const active = new Set(equipment.activeProducts.map(row => row.familyId))
    const paidApps = content.tech!.families.filter(family => family.kind === 'ACTIVE' && active.has(family.id)).length
    const historyWeeks = state.researchState && content.research
      ? getResearchOwnerView(state.researchState, companyId, activeStars(companyId, 'dwh'), content.research).history.filter(row => row.round < state.round).length : 0
    return [companyId, [...equipment.activeProducts.flatMap(product => {
      const family = content.tech!.families.find(row => row.id === product.familyId)!
      return family.kind === 'PASSIVE' ? family.stars[product.stars - 1]!.effects : []
    }), ...equipment.vendors.flatMap(vendor => vendor.effects)].filter(effect => effect.requires.minHistoryWeeks <= historyWeeks
      && effect.requires.minPaidActiveApps <= paidApps && effect.requires.equippedFamilyIds.every(id => active.has(id)))]
  }))
  const previousPublicReport = { week: state.round - 1, prices: input.publicSignals.flatMap(signal => signal.regionId
    ? signal.observedPrices.map(price => ({ ...price, companyId: signal.companyId, regionId: signal.regionId! })) : []) }
  const dmsContext = (company: Company, day: number) => ({ company, content, day, activeDmsStars: activeStars(company.id, 'dms'),
    dms: state.dmsState?.companies.find(row => row.companyId === company.id) ?? { companyId: company.id, salesAssignments: [], discounts: [], expansions: [] } })
  const saveDms = (companyId: string, dms: ReturnType<typeof reconcileDmsEntitlements>) => {
    if (state.dmsState) state.dmsState.companies = state.dmsState.companies.map(row => row.companyId === companyId ? dms : row)
  }
  for (const company of state.companies) {
    if (state.dmsState) saveDms(company.id, reconcileDmsEntitlements(dmsContext(company, firstDay)))
    const erp = state.erpState?.companies.find(row => row.companyId === company.id)
    if (erp?.policies) erp.policies = suspendErpAutomation({ activeErpStars: activeStars(company.id, 'erp'), policies: erp.policies })
    if (erp && activeStars(company.id, 'erp') !== 3) company.policies.replenishment = company.policies.replenishment
      .map(row => ({ ...row, maxSpendVnd: 0 }))
    const hrms = state.hrmsState?.companies.find(row => row.companyId === company.id)
    if (hrms?.advanced && !operations?.hrms) throw new Error('Advanced HRMS state requires pinned staffing and settlement content')
    if (hrms && operations?.hrms) hrms.advanced ??= { policies: [], churnRemainders: [], lastSettledWeek: state.round - 1 }
  }
  const supplyBases: SupplyEffectBases = { processLossPacks: 0, theftLossPacks: 0, expiredLossPacks: 0,
    warehousePickCapacityPacks: 0, otherFulfilmentCapacityPacks: 0, variableFreightVnd: 0, fixedFreightVnd: 0,
    warehouseCostVnd: 0, variableAdminVnd: 0, fixedWagesVnd: 0, adminWorkloadUnits: 0, supplierDelayRiskBps: 0 }
  const supplyEffects = (companyId: string, bases: Partial<SupplyEffectBases>) => applySupplyPassiveEffects({
    effects: effects.get(companyId) ?? [], caps: content.tech!.rules.caps, bases: { ...supplyBases, ...bases } })
  const platformEffects = (companyId: string, bases: Partial<PlatformEffectBases>) => applyPlatformEffects(
    (effects.get(companyId) ?? []).filter(effect => ['retention', 'theft_loss', 'infra_cost', 'sync_latency'].includes(effect.metric)),
    { repeatCustomers: 0, retentionBps: 0, theftLossVnd: 0, digitalInfrastructureCostVnd: 0, syncLatencyUnits: 0, ...bases },
    content.tech!.rules.caps)
  const techStep = (company: Company, step: TechStep) => {
    company.cash = step.cashVnd
    tech.set(company.id, step.company)
    for (const posting of step.postings) post(1, { companyId: company.id, lines: posting.lines }, posting.cause)
  }
  const mandatoryTechUpkeep = new Map<string, number>()
  const fixedChannelOpex = new Map<string, number>()
  const channelRevenue = new Map(state.companies.map(company => [company.id,
    (['GT', 'OWNED_STORE', 'MARKETPLACE', 'D2C'] as const).map(channel => ({ channel, revenueVnd: 0, packs: 0 }))]))
  const channelSale = (companyId: string, kind: 'GT' | 'OWNED_STORE' | 'MARKETPLACE' | 'D2C', revenue: number, packs: number) => {
    const row = channelRevenue.get(companyId)!.find(row => row.channel === kind)!
    row.revenueVnd = checked(row.revenueVnd + revenue); row.packs = checked(row.packs + packs)
  }
  // Channel obligations cannot disappear on downgrade or consume negative cash; shortfalls become ordinary payables.
  const channelEntries = (entries: LedgerEntry[], fixed = false) => {
    for (const item of entries) {
      if (fixed) fixedChannelOpex.set(item.companyId, checked((fixedChannelOpex.get(item.companyId) ?? 0)
        + item.lines.filter(line => line.account === 'channel_fees').reduce((sum, line) => checked(sum + line.debit), 0)))
      const company = companies.get(item.companyId)!
      const cashDelta = item.lines.filter(line => line.account === 'cash').reduce((sum, line) => signed(sum + line.debit - line.credit), 0)
      let shortage = Math.max(0, -cashDelta - company.cash)
      const unpaid = shortage
      const lines = item.lines.map(line => {
        if (line.account !== 'cash' || !line.credit || !shortage) return line
        const deferred = Math.min(shortage, line.credit); shortage -= deferred
        return { ...line, credit: line.credit - deferred }
      }).filter(line => line.debit || line.credit)
      if (unpaid) {
        lines.push({ account: 'payable', debit: 0, credit: unpaid })
        state.payables.push({ id: id('payable'), companyId: company.id, supplierId: 'channel_fees', purchaseOrderId: item.txId,
          amountVnd: unpaid, outstandingVnd: unpaid, dueDay: firstDay + item.day })
      }
      company.cash = checked(company.cash + cashDelta + unpaid)
      post(item.day, { companyId: company.id, lines }, item.cause)
    }
  }
  if (techCtx) for (const row of tech.values()) if (row.shop.week !== state.round) throw new Error('Tech shop week differs from the round')
  const siteBids: { companyId: string; siteId: string; maxWeeklyRentVnd: number }[] = []
  const closeAfterContest = new Set<string>()
  // Independent drafts cannot see rivals' bids; stable company-id priority settles a shared exclusive once.
  const exclusiveRejections = new Map<string, import('@tc/contracts').Alert[]>()
  const lostExclusives = new Set<(typeof commands)[number]>()
  const claimed = new Set(state.dmsState?.companies.flatMap(row => (row.exclusives ?? [])
    .filter(row => row.committedDay <= firstDay && firstDay < row.endDay).map(row => `${row.outletId}:${row.skuId}`)))
  for (const row of commands.filter(row => row.command.type === 'SIGN_DMS_EXCLUSIVE').sort((a, b) => compare(a.companyId, b.companyId))) {
    if (row.command.type !== 'SIGN_DMS_EXCLUSIVE') continue
    const exclusiveId = row.command.exclusiveId
    const term = operations?.dms?.exclusiveTerms?.find(term => term.id === exclusiveId)
    if (!term) continue
    const key = `${term.outletId}:${term.skuId}`
    if (claimed.has(key)) {
      lostExclusives.add(row)
      exclusiveRejections.set(row.companyId, [...(exclusiveRejections.get(row.companyId) ?? []), {
        kind: 'CAPACITY', clusterId: outletsById.get(term.outletId)!.clusterId, skuId: term.skuId,
        message: `SIGN_DMS_EXCLUSIVE ${term.id} rejected: outlet/SKU exclusive already accepted`,
      }])
    } else claimed.add(key)
  }
  const hrmsSpent = new Map<string, number>()
  const payrollReserve = (company: Company) => {
    if (!operations?.hrms || !state.hrmsState?.companies.some(row => row.companyId === company.id)) return undefined
    const preview = applyHrmsDraft({ ...hrmsContext(state, company, content, activeStars(company.id, 'hrms'), operations),
      round: state.round, phase: 'PREPARE', commands: [], reservedCashVnd: 0 })
    return BigInt(preview.payrollReservedVnd) + BigInt(preview.policyReservedVnd ?? 0)
  }
  let fixedChannelsBilled = false
  const spendableCash = (company: Company) => {
    let cash = availableCash(state, company, state.financeState?.companies.find(row => row.companyId === company.id), payrollReserve(company))
    if (state.riskState) {
      const reservationState = fixedChannelsBilled ? { ...state, channelsState: undefined } : state
      cash -= riskFixedReserve(reservationState, company, content)
    }
    return cash
  }
  const riskContext = content.risk && state.riskState ? riskOpening(state, config, content, operations) : undefined
  if (state.riskState && !content.risk) throw new Error('Risk state requires matching risk content')
  if (riskContext) {
    state.riskState = riskContext.state
    for (const company of state.companies) {
      const premium = riskPremium(state, company, content, spendableCash(company), operations)
      state.riskState.companies.find(row => row.companyId === company.id)!.insurance = premium.insurance
      company.cash -= premium.premiumVnd
      post(1, { companyId: company.id, lines: premium.lines }, 'risk.insurance.premium')
    }
  }
  const cardPlays: DisruptionCardPlay[] = []
  const riskVolume = (companyId: string) => riskContext!.companies.find(row => row.companyId === companyId)!.affectedWeeklyVolumePacks.malware
  const riskCash = (company: Company, reserveCards = false) => {
    const reserved = reserveCards ? cardPlays.filter(play => play.attackerCompanyId === company.id)
      .reduce((sum, play) => sum + content.risk!.cards.find(card => card.id === play.command.cardId)!.costVnd, 0) : 0
    const free = spendableCash(company) - BigInt(reserved)
    return { cashVnd: company.cash, mandatoryObligationsVnd: checked(company.cash - Number(free > 0n ? free : 0n)) }
  }
  const riskFee = (companyId: string, amount: number, weekday: number, cause: string) => {
    const company = companies.get(companyId)!
    company.cash = checked(company.cash - amount)
    post(weekday, { companyId, lines: [{ account: 'logistics', debit: amount, credit: 0 },
      { account: 'cash', debit: 0, credit: amount }] }, cause)
  }
  const riskDay = (day: number, resolveCards = false) => {
    if (!state.riskState || !riskContext || !content.risk) return
    const weekday = day - firstDay + 1, zeroDay = day - 1
    const equity = (companyId: string) => {
      const balances = state.ledgerBalances.find(row => row.companyId === companyId)!.balances
      return signed(balances.cash + balances.inventory + balances.receivable + balances.payable
        + (balances.tech_asset ?? 0) + (balances.fixed_asset ?? 0) + (balances.loan ?? 0))
    }
    // Each subsystem owns its RNG namespace; counters are the immutable previous-lock window.
    if (state.riskState.settings.cyberEnabled) {
      if (!operations?.risk?.cyber || !content.tech) throw new Error('Random cyber requires explicit impact/exposure inputs and tech content')
      const rules = operations.risk.cyber
      const cyberCompanies: CyberIncidentInput['companies'] = state.companies.map(company => {
        const opening = riskContext.companies.find(row => row.companyId === company.id)!
        const threats: CyberIncidentInput['companies'][number]['exposedThreats'] = []
        if (opening.exposures.includes('digital_order_channel') || opening.exposures.includes('d2c_web')) threats.push('channel_jam')
        if (opening.exposures.includes('d2c_web')) threats.push('web_break')
        if (opening.exposures.includes('business_endpoints')) threats.push('malware')
        if (opening.exposures.includes('business_network')) threats.push('network_incident')
        if (opening.exposures.includes('vendor_app')) threats.push('data_lock')
        return { companyId: company.id, risk: state.riskState!.companies.find(row => row.companyId === company.id)!,
          equityVnd: equity(company.id), openingCashVnd: opening.openingCashVnd, ...riskCash(company, resolveCards),
          exposureBps: rules.exposureBps, exposedThreats: threats,
          impacts: Object.fromEntries(Object.entries(rules.impacts).map(([threat, impact]) => [threat,
            { ...impact, affectedWeeklyVolumePacks: riskVolume(company.id) }])),
          vendorEffects: effective.get(company.id)?.vendors.flatMap(row => row.effects) ?? [],
          cloudCounterEffects: state.riskState!.companies.find(row => row.companyId === company.id)!.counterWindow.counters.some(row => row.family === 'Cloud')
            ? operations?.risk?.cloudCounterEffects ?? [] : [] }
      })
      const cyber = resolveCyberIncidents({ seed: config.seed, round: state.round, matchWeeks: config.weeks, tutorial: false,
        settings: state.riskState.settings, content: content.risk.cyber, techContent: content.tech, companies: cyberCompanies })
      for (const effect of cyber.effects.filter(row => row.incident.startedDay === zeroDay)) {
        const own = state.riskState.companies.find(row => row.companyId === effect.companyId)!
        own.incidents.push(effect.incident)
        if (effect.majorIncidentRound !== null) own.lastMajorIncidentRound = effect.majorIncidentRound
        riskFee(effect.companyId, effect.recoveryFeeVnd, weekday, 'risk.cyber.recovery')
      }
    }
    const events = state.riskState.hazardSchedule.filter(event => event.startsDay === zeroDay)
    if (state.riskState.settings.hazardsEnabled && !state.riskState.settings.peace && events.length) {
      const hazardCompanies: HazardContext['companies'] = state.companies.map(company => {
        const own = state.riskState!.companies.find(row => row.companyId === company.id)!
        const opening = riskContext.companies.find(row => row.companyId === company.id)!
        const warehouseId = `warehouse_${company.id}`
        const shelves = state.channelsState?.companies.find(row => row.companyId === company.id)?.ownedShelfLots ?? []
        const warehouseLots = state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id
          && lot.location.kind === 'WAREHOUSE' && lot.expiryDay >= day)
        const inventory = [...warehouseLots.map(lot => ({ lotId: lot.id, regionId: lot.location.kind === 'WAREHOUSE' ? lot.location.regionId : company.regionId!,
          warehouseId, storage: content.categories.find(row => row.id === skus.get(lot.skuId)!.categoryId)!.storage,
          qty: lot.qty, costVnd: checked(lot.qty * lot.unitCostVnd + lot.costRemainderVnd), unitCostVnd: lot.unitCostVnd })),
        ...shelves.filter(lot => lot.expiryDay >= day).map(lot => ({ lotId: lot.id,
          regionId: content.channels!.retailSites.find(row => row.id === lot.location.siteId)!.regionId, warehouseId: null,
          storage: content.categories.find(row => row.id === skus.get(lot.skuId)!.categoryId)!.storage,
          qty: lot.qty, costVnd: checked(lot.qty * lot.unitCostVnd + lot.costRemainderVnd), unitCostVnd: lot.unitCostVnd }))]
        return { companyId: company.id, equityVnd: equity(company.id), ...riskCash(company, resolveCards),
          regionIds: [...new Set([company.regionId!, ...content.clusters.filter(cluster => company.partnerOutletIds.some(id =>
            outletsById.get(id)?.clusterId === cluster.id)).map(row => row.regionId), ...inventory.map(row => row.regionId),
            ...(state.channelsState?.companies.find(row => row.companyId === company.id)?.retailSites ?? [])
              .filter(row => row.status === 'OPEN').map(row => content.channels!.retailSites.find(site => site.id === row.siteId)!.regionId)])],
          routes: company.partnerOutletIds.map(id => ({ routeId: id, regionId: content.clusters.find(row => row.id === outletsById.get(id)!.clusterId)!.regionId })),
          warehouses: [{ warehouseId, regionId: company.regionId! }], inventory,
          hasVendorApp: opening.exposures.includes('vendor_app'),
          recoveryEffects: own.counterWindow.counters.filter(row => row.family === 'Backup/DR' || row.family === 'Cloud').map(row => {
            const effect = opening.counterEffects.find(effect => effect.family === row.family && effect.stage === 'recovery')
            if (!effect) throw new Error(`Missing hazard recovery coefficient ${row.family}`)
            return { family: row.family as 'Backup/DR' | 'Cloud', reductionBps: effect.reductionBps }
          }) }
      })
      // Schedules predate seat picks; a warehouse may also have moved before the event starts.
      const scopedEvents = events.filter(event => {
        const scope = event.scope
        return scope.kind !== 'WAREHOUSE' || hazardCompanies.some(company => company.companyId === scope.companyId
          && company.warehouses.some(row => row.warehouseId === scope.warehouseId && row.regionId === scope.regionId))
      })
      const impacts: HazardContext['impacts'] = []
      for (const event of scopedEvents) for (const company of hazardCompanies) {
        const scope = event.scope
        const exposed = scope.kind === 'COMPANY' || scope.kind === 'WAREHOUSE' ? scope.companyId === company.companyId
          : scope.kind === 'REGION' ? company.regionIds.includes(scope.regionId) : company.routes.some(row => row.routeId === scope.routeId)
        if (!exposed) continue
        const impact = operations?.risk?.hazards?.[event.hazardId]
        if (!impact) throw new Error(`Missing explicit hazard impact ${event.hazardId}`)
        impacts.push({ ...impact, eventId: event.id, companyId: company.companyId, affectedWeeklyVolumePacks: riskVolume(company.companyId) })
      }
      const hazards = resolveHazards({ round: state.round, matchWeeks: config.weeks, tutorial: false, content: content.risk.hazards,
        state: { ...state.riskState, hazardSchedule: scopedEvents }, companies: hazardCompanies, impacts })
      hazardSkips.push(...hazards.skipped)
      for (const effect of hazards.effects) {
        for (const loss of effect.stockLosses) {
          const consumed = consume(state.inventoryLots, lot => lot.id === loss.lotId, loss.lostPacks)
          if (!consumed.shortBy) {
            if (consumed.picks.reduce((sum, row) => sum + row.costVnd, 0) !== loss.lostCostVnd) throw new Error('Hazard inventory cost mismatch')
            state.inventoryLots = consumed.lots
          } else {
            const channels = state.channelsState!.companies.find(row => row.companyId === effect.companyId)!
            const lot = channels.ownedShelfLots.find(row => row.id === loss.lotId)!
            if (!lot || lot.qty < loss.lostPacks) throw new Error('Missing hazard stock')
            lot.qty -= loss.lostPacks
            channels.ownedShelfLots = channels.ownedShelfLots.filter(row => row.qty > 0)
          }
        }
        post(weekday, { companyId: effect.companyId, lines: [{ account: 'spoilage', debit: effect.lostStockCostVnd, credit: 0 },
          { account: 'inventory', debit: 0, credit: effect.lostStockCostVnd }] }, 'risk.hazard.stock')
        riskFee(effect.companyId, effect.recoveryFeeVnd, weekday, 'risk.hazard.recovery')
        const own = state.riskState.companies.find(row => row.companyId === effect.companyId)!
        own.incidents.push(RiskIncidentSchema.parse({ id: `hazard_${effect.eventId}_${effect.companyId}`,
          source: { kind: 'HAZARD', hazardId: effect.hazardId, eventId: effect.eventId }, scope: effect.scope,
          startedDay: effect.startedDay, endsDayExclusive: effect.endsDayExclusive, affectedWeeklyVolumePacks: effect.affectedWeeklyVolumePacks,
          lostVolumePacks: mulDivFloor(effect.affectedWeeklyVolumePacks,
            Math.max(effect.routeCapacityCutBps, effect.orderCapacityCutBps, effect.storeHoursCutBps) * (effect.endsDayExclusive - effect.startedDay), 70_000),
          lostStockPacks: effect.lostStockPacks, exposedStockCostVnd: effect.exposedStockCostVnd, lostStockCostVnd: effect.lostStockCostVnd,
          recoveryFeeVnd: effect.recoveryFeeVnd, directLossCapVnd: effect.directLossCapVnd }))
        if (effect.majorIncidentRound !== null) own.lastMajorIncidentRound = effect.majorIncidentRound
        Object.assign(own, openInsuranceClaim({ content: content.risk, risk: own, eventId: effect.eventId, round: state.round }))
      }
    }
    if (resolveCards && cardPlays.length) {
      const context = { ...riskContext, state: state.riskState, companies: riskContext.companies.map(row => ({ ...row,
        vendorEffects: effective.get(row.companyId)?.vendors.flatMap(vendor => vendor.effects) ?? [],
        ...riskCash(companies.get(row.companyId)!) })) }
      const plan = planCardRound(context, config.seed, cardPlays)
      for (const rejection of plan.rejected) {
        const play = cardPlays.find(row => row.id === rejection.id)!
        const cost = content.risk.cards.find(row => row.id === play.command.cardId)!.costVnd
        plan.refunds.push({ id: play.id, round: state.round, attackerCompanyId: play.attackerCompanyId,
          targetCompanyId: play.command.targetCompanyId, cardId: play.command.cardId, outcome: 'REFUNDED',
          chargedVnd: cost, refundedVnd: cost, traced: false })
      }
      const cards = resolveDisruptionCards({ ...context, seed: config.seed, plays: plan.accepted })
      state.riskState = cards.state
      state.riskState.cardResolutions.push(...plan.refunds)
      for (const play of cards.state.cardResolutions.filter(row => row.round === state.round && row.outcome !== 'REFUNDED')) {
        riskFee(play.attackerCompanyId, play.chargedVnd, weekday, 'risk.card.cost')
      }
      for (const effect of cards.effects) {
        const own = state.riskState.companies.find(row => row.companyId === effect.targetCompanyId)!
        const volume = riskVolume(effect.targetCompanyId)
        own.incidents.push(RiskIncidentSchema.parse({ id: effect.playId, source: { kind: 'CARD', cardId: effect.cardId, playId: effect.playId },
          scope: { kind: 'COMPANY', companyId: effect.targetCompanyId }, startedDay: effect.startedDay, endsDayExclusive: effect.endsDayExclusive,
          affectedWeeklyVolumePacks: volume, lostVolumePacks: Math.min(effect.maxLostVolumePacks,
            mulDivFloor(volume, Math.max(effect.throughputCutBps, effect.capacityCutBps) * (effect.endsDayExclusive - effect.startedDay), 70_000)),
          lostStockPacks: 0, exposedStockCostVnd: 0, lostStockCostVnd: 0, recoveryFeeVnd: effect.recoveryFeeVnd, directLossCapVnd: effect.recoveryFeeVnd }))
        riskFee(effect.targetCompanyId, effect.recoveryFeeVnd, weekday, 'risk.card.recovery')
      }
      for (const penalty of cards.tracePenalties) {
        const company = companies.get(penalty.attackerCompanyId)!
        const headroom = riskCash(company)
        const paid = Math.min(penalty.fineVnd, Math.max(0, company.cash - headroom.mandatoryObligationsVnd))
        company.cash -= paid
        const unpaid = penalty.fineVnd - paid
        post(weekday, { companyId: company.id, lines: [{ account: 'logistics', debit: penalty.fineVnd, credit: 0 },
          { account: 'cash', debit: 0, credit: paid }, { account: 'payable', debit: 0, credit: unpaid }].filter(line => line.debit || line.credit) as LedgerEntry['lines'] }, 'risk.card.trace')
        if (unpaid) state.payables.push({ id: id('risk_fine'), companyId: company.id, supplierId: 'risk_fine', purchaseOrderId: penalty.playId,
          amountVnd: unpaid, outstandingVnd: unpaid, dueDay: firstDay + 7 })
      }
    }
    for (const own of state.riskState.companies) {
      const settled = settleDueClaims({ risk: own, day: zeroDay })
      Object.assign(own, settled.risk)
      for (const payment of settled.paid) {
        const company = companies.get(own.companyId)!
        company.cash = checked(company.cash + payment.lines.filter(row => row.account === 'cash').reduce((sum, row) => sum + row.debit, 0))
        post(weekday, { companyId: own.companyId, lines: payment.lines }, 'risk.insurance.payout')
      }
    }
  }
  const sectorAccounting = new Map<string, { revenueVnd: number; contributionVnd: number }>()
  const sectorSale = (companyId: string, skuId: string, revenue: number, cost: number, returned = false) => {
    if (!state.sectorState) return
    const key = `${companyId}|${skus.get(skuId)!.categoryId}`
    const row = sectorAccounting.get(key) ?? { revenueVnd: 0, contributionVnd: 0 }
    row.revenueVnd = checked(row.revenueVnd + (returned ? 0 : revenue))
    row.contributionVnd = signed(row.contributionVnd + (returned ? -1 : 1) * (revenue - cost))
    sectorAccounting.set(key, row)
  }
  const onlineSectorSale = (order: import('@tc/contracts').OnlineOrder, returned = false) => {
    for (const line of order.lines) sectorSale(order.companyId, line.skuId, product(line.qty, line.unitPriceVnd),
      (order.transitLots ?? []).filter(lot => lot.skuId === line.skuId).reduce((sum, lot) => checked(sum + product(lot.qty, lot.unitCostVnd) + lot.costRemainderVnd), 0), returned)
  }
  const sectorWarnings = new Map<string, string[]>()
  const commandIndices = new Map<string, number>()
  for (const row of commands) {
    const { companyId, command } = row
    if (lostExclusives.has(row)) continue
    const commandIndex = commandIndices.get(companyId) ?? 0
    commandIndices.set(companyId, commandIndex + 1)
    const company = companies.get(companyId)
    if (!company) throw new Error('Unknown command company')
    if (command.type === 'SWITCH_SECTOR') {
      const lockInput = sectorLockInput(state, company, command.targetCategoryId, content, config,
        BigInt(company.cash) - BigInt(riskCash(company, true).mandatoryObligationsVnd), operations?.sector)
      const { projectId: _project, regionalFitBps: _fit, returnRetentionBps: _retention, ...preview } = lockInput
      sectorWarnings.set(companyId, validateSectorSwitch(preview).warnings)
      const step = lockSectorSwitch(lockInput)
      Object.assign(company, step.company)
      state.sectorState!.companies = state.sectorState!.companies.map(row => row.companyId === companyId ? step.sector : row)
      state.sectorState!.day = firstDay
      post(1, { companyId, lines: [{ account: 'logistics', debit: step.chargedFeeVnd, credit: 0 },
        { account: 'cash', debit: 0, credit: step.chargedFeeVnd }] }, 'sector.switch')
      continue
    }
    if (isRiskCommand(command)) {
      if (!riskContext || !state.riskState) throw new Error('Risk is not enabled for this match')
      if (command.type === 'SET_INVENTORY_INSURANCE') {
        const own = state.riskState.companies.find(row => row.companyId === companyId)!
        own.insurance = applyInsuranceCommand(own.insurance, command.enabled, state.round, operations)
      } else {
        if (cardPlays.some(row => row.attackerCompanyId === companyId)) throw new Error('DUPLICATE_CARD')
        const play = { id: `card_${companyId}_r${state.round}`, attackerCompanyId: companyId, command }
        const code = getDisruptionCardRejection({ ...riskContext, companies: riskContext.companies.map(row => row.companyId === companyId
          ? { ...row, ...riskCash(company) } : row) }, play)
        if (code) throw new Error(`Risk card rejected: ${code}`)
        cardPlays.push(play)
      }
      continue
    }
    if (isTechCommand(command)) {
      const slice = tech.get(companyId)
      if (!techCtx || !slice) throw new Error('Tech is not enabled for this match')
      if (command.type === 'PAY_TECH_ARREARS') for (const arrear of slice.products.find(row => row.productId === command.productId)?.arrears ?? []) {
        for (const ap of state.payables) if (ap.companyId === companyId && ap.supplierId === TECH_UPKEEP_SUPPLIER && ap.purchaseOrderId === arrear.payableId) ap.outstandingVnd = 0
      }
      techStep(company, applyTechCommand({ ...techCtx, business: business(company) }, slice, command, company.cash))
      continue
    }
    if (isErpCommand(command)) {
      const finance = state.financeState?.companies.find(row => row.companyId === companyId)
      // Due POs are in spendableCash already; cash orders signed at this lock also reserve future receipts.
      const futureCash = state.purchaseOrders.filter(po => po.companyId === companyId && po.etaDay > state.round * 7
        && !input.purchaseOrders.some(old => old.id === po.id) && !finance?.supplierCredits.some(credit => credit.purchaseOrderId === po.id))
        .reduce((sum, po) => sum + BigInt(po.qty) * BigInt(po.unitCostVnd), 0n)
      const dueCash = state.purchaseOrders.filter(po => po.companyId === companyId && po.etaDay
        + (finance?.supplierCredits.find(credit => credit.purchaseOrderId === po.id)?.paymentTermDays ?? 0) <= state.round * 7)
        .reduce((sum, po) => sum + BigInt(po.qty) * BigInt(po.unitCostVnd), 0n)
      const free = BigInt(company.cash) - BigInt(riskCash(company, true).mandatoryObligationsVnd) - futureCash
      const modifier = modifiers.supply.get(`${company.regionId}:${purchaseCategory(company)}`)
      const step = applyErpCommand({ state, company, erp: state.erpState?.companies.find(row => row.companyId === companyId), finance,
        command, content, activeErpStars: activeStars(companyId, 'erp'), purchaseCategoryId: purchaseCategory(company)!,
        week: state.round, id: `erp_${state.round}_${state.companies.indexOf(company)}_${commandIndex}`, cashVnd: free,
        purchaseCashReservedVnd: dueCash + futureCash, facilityEffects: effects.get(companyId),
        supplierCostBps: modifier?.supplierCostBps, supplierLeadTimeBps: modifier?.leadTimeBps,
        enforceWarehouseCapacity: config.stateRules === 'v2' })
      Object.assign(company, step.company)
      state.erpState!.companies = state.erpState!.companies.map(row => row.companyId === companyId ? step.erp : row)
      if (step.finance) {
        state.financeState ??= { companies: [] }
        state.financeState.companies = [...state.financeState.companies.filter(row => row.companyId !== companyId), step.finance]
      }
      state.purchaseOrders = step.purchaseOrders
      for (const item of step.entries) post(1, { companyId, lines: item.lines }, item.cause)
      continue
    }
    if (isFinanceCommand(command)) {
      if (command.type === 'PLACE_CREDIT_PO' && sectorOf(company.id)
        && !canPlaceSectorPurchaseOrder(sectorOf(company.id)!, skus.get(command.skuId)!.categoryId)) throw new Error('SKU does not belong to the purchasing sector')
      const modifier = modifiers.supply.get(`${company.regionId}:${purchaseCategory(company)}`)
      const step = applyFinanceCommand({ state, company, finance: state.financeState?.companies.find(row => row.companyId === companyId),
        command, content, purchaseCategoryId: purchaseCategory(company)!, activeErpStars: activeStars(companyId, 'erp'), week: state.round, day: 1,
        id: `finance_${state.round}_${state.companies.indexOf(company)}_${commandIndex}`, cashVnd: BigInt(company.cash),
        supplierCostBps: modifier?.supplierCostBps, supplierLeadTimeBps: modifier?.leadTimeBps, enforceWarehouseCapacity: config.stateRules === 'v2' })
      const purchase = command.type === 'PLACE_CREDIT_PO' ? step.purchaseOrders.at(-1) : undefined
      const erp = state.erpState?.companies.find(row => row.companyId === companyId)
      if (erp?.budget && purchase && purchase.qty * purchase.unitCostVnd > 0) erp.budget = reserveErpBudget({ budget: erp.budget,
        departmentId: 'purchasing', amountVnd: product(purchase.qty, purchase.unitCostVnd) })
      Object.assign(company, step.company)
      state.financeState ??= { companies: [] }
      state.financeState.companies = [...state.financeState.companies.filter(row => row.companyId !== companyId), step.finance]
      state.purchaseOrders = step.purchaseOrders
      for (const item of step.entries) post(1, { companyId, lines: item.lines }, item.cause)
      continue
    }
    if (isChannelCommand(command)) {
      if (command.type === 'OPEN_RETAIL_SITE') {
        siteBids.push({ companyId, siteId: command.siteId, maxWeeklyRentVnd: command.maxWeeklyRentVnd }); continue
      }
      if (command.type === 'CLOSE_RETAIL_SITE' && siteBids.some(bid => bid.companyId === companyId && bid.siteId === command.siteId)) {
        closeAfterContest.add(`${companyId}:${command.siteId}`); continue
      }
      const step = applyChannelCommand({ company, channels: state.channelsState?.companies.find(row => row.companyId === companyId), command,
        content, week: state.round, activeStars: { DMS: activeStars(companyId, 'dms'), CRM: activeStars(companyId, 'crm'),
          ERP: activeStars(companyId, 'erp'), TMS: activeStars(companyId, 'tms') }, cashVnd: BigInt(company.cash) })
      state.channelsState!.companies = state.channelsState!.companies.map(row => row.companyId === companyId ? step.channels : row)
      channelEntries(step.entries)
      continue
    }
    if (isDmsCommand(command) && state.dmsState) {
      requireDmsMarketContent(command, content)
      const step = applyDmsCommands({ ...dmsContext(company, firstDay), phase: 'PREPARE', commands: [command],
        reservedCashVnd: 0, expansionTerms: [], ...operations?.dms,
        rivalExclusives: state.dmsState.companies.filter(row => row.companyId !== company.id).flatMap(row => row.exclusives ?? []) })
      // Campaign and acquisition fees use logistics because the shared ledger has no marketing account.
      const entries = (step.entries ?? []).map(item => LedgerEntrySchema.parse({ ...item,
        lines: item.lines.map(line => ({ ...line, account: line.account === 'marketing' ? 'logistics' : line.account })) }))
      Object.assign(company, step.company); saveDms(company.id, step.dms)
      for (const item of entries) post(1, { companyId, lines: item.lines }, item.cause)
      const expansionCost = step.chargedCostVnd - entries.flatMap(item => item.lines).filter(line => line.account === 'cash')
        .reduce((sum, line) => sum + line.credit, 0)
      if (expansionCost) post(1, { companyId, lines: [{ account: 'logistics', debit: expansionCost, credit: 0 },
        { account: 'cash', debit: 0, credit: expansionCost }] }, 'dms.expansion')
      continue
    }
    if (isHrmsCommand(command) && (operations?.hrms || !['HIRE', 'LAYOFF'].includes(command.type) || 'regionId' in command)) {
      const step = applyHrmsDraft({ ...hrmsContext(state, company, content, activeStars(companyId, 'hrms'), operations),
        round: state.round, phase: 'PREPARE', commands: [command], reservedCashVnd: 0, weeklySpentVnd: hrmsSpent.get(companyId) ?? 0 })
      hrmsSpent.set(companyId, checked((hrmsSpent.get(companyId) ?? 0) + step.chargedVnd))
      Object.assign(company, hrmsCompany(company, step.state, step.cashVnd))
      state.hrmsState!.companies = state.hrmsState!.companies.map(row => row.companyId === companyId ? step.state : row)
      for (const item of hrmsLockEntries(companyId, state.round, step)) post(1, { companyId, lines: item.lines }, item.cause)
      continue
    }
    switch (command.type) {
      case 'SET_PRICE_INDEX': company.policies.priceIndexBps = command.indexBps; break
      case 'SET_PRICE': {
        if (!content.tech) {
          company.policies.prices = [...company.policies.prices.filter(row => row.skuId !== command.skuId), { skuId: command.skuId, priceVnd: command.priceVnd }]
          break
        }
        const step = applyDmsCommands({ company, content, activeDmsStars: activeStars(companyId, 'dms'), day: firstDay,
          dms: { companyId, salesAssignments: [], discounts: [], expansions: [] }, phase: 'PREPARE',
          commands: [command], reservedCashVnd: 0, expansionTerms: [] })
        Object.assign(company, step.company); break
      }
      case 'SET_GT_DELIVERY_LIMIT': company.policies.deliveryLimits = [...company.policies.deliveryLimits.filter(p => p.skuId !== command.skuId || p.clusterId !== command.clusterId), { clusterId: command.clusterId, skuId: command.skuId, maxPacksPerDay: command.maxPacksPerDay }]; break
      case 'SET_REPLENISHMENT': company.policies.replenishment = [...company.policies.replenishment.filter(p => p.skuId !== command.skuId), ...(command.targetQty === 0 ? [] : [{ skuId: command.skuId, minQty: command.minQty, targetQty: command.targetQty, maxSpendVnd: command.maxSpendVnd }])]; break
      case 'PLACE_PO': placePo(company, command.supplierId, command.skuId, command.qty, firstDay); break
      case 'HIRE': company.workforce.push({ role: command.role, headcount: command.count, weeklyWageVnd: content.roles.find(r => r.role === command.role)!.baseWeeklyWageVnd, effectiveDay: firstDay + 7 }); break
      case 'LAYOFF': { let remaining = command.count; for (const group of company.workforce.filter(g => g.role === command.role)) { const n = Math.min(group.headcount, remaining); group.headcount -= n; remaining -= n } if (remaining) throw new Error('Insufficient workforce'); break }
      case 'SET_WAGE': for (const group of company.workforce.filter(g => g.role === command.role)) group.weeklyWageVnd = command.weeklyVnd; break
      case 'EXPAND_OUTLETS': throw new Error('Outlet expansion pricing is not defined in content')
    }
  }
  riskDay(firstDay, true)
  for (const company of state.companies) {
    const hrms = state.hrmsState?.companies.find(row => row.companyId === company.id)
    if (hrms && !operations?.hrms) Object.assign(hrms, createHrmsState(company))
    if (hrms && operations?.hrms && !manualMode(company.id)) {
      const remaining = spendableCash(company)
      const payroll = payrollReserve(company) ?? 0n
      const nonPayroll = BigInt(company.cash) - remaining - payroll
      const reserved = Math.min(company.cash, Math.max(0, Number(nonPayroll)))
      const step = applyHrmsAutomation({ ...hrmsContext(state, company, content, activeStars(company.id, 'hrms'), operations),
        round: state.round, phase: 'PREPARE', commands: [], reservedCashVnd: checked(reserved), weeklySpentVnd: hrmsSpent.get(company.id) ?? 0 })
      Object.assign(company, hrmsCompany(company, step.state, step.cashVnd)); Object.assign(hrms, step.state)
      for (const item of hrmsLockEntries(company.id, state.round, step)) post(1, { companyId: company.id, lines: item.lines }, item.cause)
    }
    if (state.dmsState) saveDms(company.id, reconcileDmsEntitlements(dmsContext(company, firstDay)))
  }
  // Resolve each site in stable order; per-site gates allow heterogeneous staffing requirements.
  for (const siteId of [...new Set(siteBids.map(bid => bid.siteId))].sort(compare)) {
    if (!content.channels || !state.channelsState) throw new Error('Channels are not enabled')
    const bids = siteBids.filter(bid => bid.siteId === siteId)
    const opened = resolveSiteOpenings({ seed: config.seed, week: state.round, rules: content.channels.openingRules,
      sites: content.channels.retailSites, openRegionIds: content.regions.filter(row => row.open).map(row => row.id),
      state: state.channelsState, bids, companies: bids.map(bid => {
        const company = companies.get(bid.companyId)!
        const gate = siteOpeningGate(content, { ...company, categoryId: purchaseCategory(company) }, state.channelsState!.companies.find(row => row.companyId === company.id)!,
          siteId, state.round, { DMS: activeStars(company.id, 'dms'), ERP: activeStars(company.id, 'erp'), TMS: activeStars(company.id, 'tms') }, BigInt(company.cash))
        // Draft validation already reserved then released this bid's staff; lexical contest order must not reserve them again.
        if (closeAfterContest.has(`${company.id}:${siteId}`)) gate.staffAvailable = Math.max(gate.staffAvailable, gate.staffRequired)
        return gate
      }) })
    state.channelsState = opened.state; channelEntries(opened.entries)
    for (const signed of opened.signed) if (closeAfterContest.has(`${signed.companyId}:${siteId}`)) {
      const closed = closeSite(state.channelsState, signed.companyId, siteId, state.round)
      state.channelsState = closed.state; channelEntries(closed.entries)
    }
  }
  if (techCtx) for (const row of [...tech.values()]) {
    const company = companies.get(row.companyId)!
    const step = lockTechCompany({ ...techCtx, business: business(company) }, row, company.cash)
    mandatoryTechUpkeep.set(company.id, step.postings.flatMap(posting => posting.lines)
      .filter(line => line.account === 'tech_fees').reduce((sum, line) => checked(sum + line.debit), 0))
    techStep(company, step)
    // Unpaid upkeep is an ordinary payable (due next week, like other expenses); the AP loop settles its arrear too.
    for (const { payableId, amountVnd } of step.unpaid) state.payables.push({ id: id('payable'), companyId: company.id, supplierId: TECH_UPKEEP_SUPPLIER,
      purchaseOrderId: payableId, amountVnd, outstandingVnd: amountVnd, dueDay: firstDay + 7 })
  }
  if (content.channels && state.channelsState) {
    channelEntries(weeklySiteCosts(state.channelsState, state.round), true)
    for (const row of state.channelsState.companies) channelEntries(weeklyOnlineFixed(row, channelTerms!.onlineChannels, state.round), true)
  }
  fixedChannelsBilled = true
  for (const company of state.companies) {
    if (state.dmsState && operations?.dms && !manualMode(company.id)) {
      const free = spendableCash(company)
      const step = applyDmsAutoExpansion({ ...dmsContext(company, firstDay), phase: 'PREPARE', ...operations.dms,
        reservedCashVnd: checked(company.cash - Number(free > 0n ? free : 0n)) })
      Object.assign(company, step.company); saveDms(company.id, step.dms)
      if (step.chargedCostVnd) post(1, { companyId: company.id, lines: [
        { account: 'logistics', debit: step.chargedCostVnd, credit: 0 }, { account: 'cash', debit: 0, credit: step.chargedCostVnd }] }, 'dms.auto_expansion')
    }
    const erp = state.erpState?.companies.find(row => row.companyId === company.id)
    if (!erp || activeStars(company.id, 'erp') !== 3) continue
    const finance = state.financeState?.companies.find(row => row.companyId === company.id)
    const free = spendableCash(company)
    if (erp.policies?.autoBudget && erp.budget) {
      // Add back only cash POs also reserved by purchasing; future credit is not extra budget funding.
      const duePurchases = state.purchaseOrders.filter(po => po.companyId === company.id && po.etaDay
        + (finance?.supplierCredits.find(row => row.purchaseOrderId === po.id)?.paymentTermDays ?? 0) <= state.round * 7)
        .reduce((sum, po) => sum + BigInt(po.qty) * BigInt(po.unitCostVnd), 0n)
      const purchasing = BigInt(erp.budget.departments.find(row => row.departmentId === 'purchasing')?.reservedVnd ?? 0)
      const overlap = duePurchases < purchasing ? duePurchases : purchasing
      const reservedBudget = erp.budget.departments.reduce((sum, row) => sum + BigInt(row.reservedVnd), 0n)
      const funded = free + overlap - BigInt(erp.policies.cashFloor?.enabled ? erp.policies.cashFloor.minimumVnd : 0)
      const funding = checked(Number(funded > reservedBudget ? funded : reservedBudget))
      erp.budget = allocateErpAutoBudget({ activeErpStars: 3, policies: { ...erp.policies, cashFloor: undefined },
        budget: erp.budget, availableVnd: funding, reservedCashVnd: 0 })
    }
    const modifier = modifiers.supply.get(`${company.regionId}:${purchaseCategory(company)}`)
    const suppliers = content.suppliers.map(supplier => ({ ...supplier, offers: supplier.offers.map(offer => ({ ...offer,
      unitCostVnd: mulDivFloor(offer.unitCostVnd, modifier?.supplierCostBps ?? 10_000, 10_000),
      leadTimeDays: modifier?.leadTimeBps === undefined || modifier.leadTimeBps === 10_000 ? offer.leadTimeDays
        : Math.max(1, Math.ceil(offer.leadTimeDays * modifier.leadTimeBps / 10_000)),
    })) }))
    for (const sku of content.skus.filter(row => row.categoryId === purchaseCategory(company))) {
      const rule = company.policies.replenishment.find(row => row.skuId === sku.id)
      if (rule && (rule.targetQty === 0 || rule.maxSpendVnd === 0)) continue
      const supplier = suppliers.filter(row => row.offers.some(offer => offer.skuId === sku.id)).sort((a, b) =>
        a.offers.find(row => row.skuId === sku.id)!.unitCostVnd - b.offers.find(row => row.skuId === sku.id)!.unitCostVnd || compare(a.id, b.id))[0]
      const policies = rule && supplier ? { ...erp.policies, autoPo: { enabled: true, supplierId: supplier.id, paymentTermDays: 0 as const,
        minQty: rule.minQty, targetQty: rule.targetQty, maxSpendVnd: rule.maxSpendVnd } } : erp.policies
      if (!policies?.autoPo?.enabled || !suppliers.find(row => row.id === policies.autoPo!.supplierId)?.offers.some(row => row.skuId === sku.id)) continue
      const pendingCreditVnd = state.purchaseOrders.filter(po => po.companyId === company.id && finance?.supplierCredits.some(row => row.purchaseOrderId === po.id))
        .reduce((sum, po) => checked(sum + product(po.qty, po.unitCostVnd)), 0)
      const available = spendableCash(company)
      const planned = planErpAutoPurchase({ companyId: company.id, activeErpStars: 3, policies, skuId: sku.id, id: `auto_po_${company.id}_${state.round}_${sku.id}`,
        placedDay: firstDay, suppliers, limits: finance?.creditLimits ?? { receivableLimitVnd: Number.MAX_SAFE_INTEGER, payableLimitVnd: 0 },
        payables: state.payables, pendingCreditVnd, cashVnd: company.cash, reservedCashVnd: checked(company.cash - Number(available > 0n ? available : 0n)),
        stockQty: state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id && lot.skuId === sku.id
          && lot.location.kind === 'WAREHOUSE' && lot.expiryDay >= firstDay).reduce((sum, lot) => checked(sum + lot.qty), 0),
        inboundQty: state.purchaseOrders.filter(po => po.companyId === company.id && po.skuId === sku.id).reduce((sum, po) => checked(sum + po.qty), 0) })
      if (planned.commitments.some(row => product(row.purchaseOrder.qty, sku.pack.capacityUnits) > company.warehouseCapacityUnits)) continue
      if (erp.budget && planned.totalCostVnd) {
        const department = erp.budget.departments.find(row => row.departmentId === 'purchasing')
        if (!department || planned.totalCostVnd > department.limitVnd - department.reservedVnd) continue
        erp.budget = reserveErpBudget({ budget: erp.budget, departmentId: 'purchasing', amountVnd: planned.totalCostVnd })
      }
      state.purchaseOrders.push(...planned.commitments.map(row => row.purchaseOrder))
      if (planned.supplierCredits.length) {
        if (!finance) throw new Error('ERP credit automation requires finance state')
        finance.supplierCredits.push(...planned.supplierCredits)
      }
    }
  }
  const debtServiceDue = new Map<string, number>()
  // Operating expense: cash first, the unpaid part stays owed as a payable (wages are paid first, see the daily AP loop).
  const expenseHelpers = { wages: payWages, rent: payRent, logistics: payLogistics }
  const expense = (company: Company, account: keyof typeof expenseHelpers, due: number, weekday: number, dueDay: number, cause: string) => {
    const paid = Math.min(company.cash, due), unpaid = due - paid
    company.cash -= paid
    post(weekday, { companyId: company.id, lines: [expenseHelpers[account](company.id, due).lines[0], { account: 'cash', debit: 0, credit: paid }, { account: 'payable', debit: 0, credit: unpaid }].filter(l => l.debit || l.credit) as LedgerEntry['lines'] }, cause)
    if (unpaid) state.payables.push({ id: id('payable'), companyId: company.id, supplierId: account, purchaseOrderId: `${account}_${state.round}_${weekday}`, amountVnd: unpaid, outstandingVnd: unpaid, dueDay })
    return { paid, unpaid }
  }
  const operatingBases = content.techOperatingBases
  const adminExpense = (company: Company, weekday: number, day: number) => {
    if (!operatingBases) return
    // Seconds preserve sub-minute workload savings without rounding a 25% cut into 30%.
    const base = product(operatingBases.adminMinutesPerOrder, 60)
    const seconds = content.tech ? supplyEffects(company.id, { adminWorkloadUnits: base }).adminWorkloadUnits : base
    const variableAdminVnd = mulDivFloor(seconds, operatingBases.variableAdminVndPerMinute, 60)
    const due = content.tech ? supplyEffects(company.id, { variableAdminVnd }).variableAdminVnd : variableAdminVnd
    expense(company, 'logistics', due, weekday, day + 1, 'tech.admin.variable')
  }
  const stockLoss = (companyId: string, lotId: string, qty: number, day: number, cause: string) => {
    if (!qty) return
    const lost = consume(state.inventoryLots, lot => lot.id === lotId && lot.owner.kind === 'COMPANY' && lot.owner.companyId === companyId
      && lot.location.kind === 'WAREHOUSE' && lot.receivedDay <= day && lot.expiryDay >= day, qty)
    state.inventoryLots = lost.lots
    const cost = lost.picks.reduce((sum, pick) => checked(sum + pick.costVnd), 0)
    post(day - firstDay + 1, { companyId, lines: [{ account: 'spoilage', debit: cost, credit: 0 },
      { account: 'inventory', debit: 0, credit: cost }] }, cause)
  }
  const ownerTelemetry = !!content.scoringTargets
  const historyStockouts = config.npcModel === undefined ? undefined : new Map(state.companies.map(company => [company.id, new Set<number>()]))
  const ownStockouts = historyStockouts ?? (ownerTelemetry ? new Map(state.companies.map(company => [company.id, new Set<number>()])) : undefined)
  const openingGtDay1 = new Map<string, NonNullable<WeeklyReport['openingGtDay1']>>(ownerTelemetry && state.round === 1
    ? players.map(company => [company.id, { deliveredPacks: 0, shelfBeforeSalesPacks: 0, shelfAfterSalesPacks: 0,
      demandFulfilledPacks: 0, marketLostDemand: [] }]) : [])
  const totals = new Map<string, { delivered: number; sold: number; value: number; stockout: number }>()
  const row = (companyId: string, clusterId: string, skuId: string) => {
    const key = `${companyId}|${clusterId}|${skuId}`
    let value = totals.get(key); if (!value) { value = { delivered: 0, sold: 0, value: 0, stockout: 0 }; totals.set(key, value) } return value
  }
  const localSupply = content.market?.localSupply ?? []
  const localOutlets = new Map(localSupply.map(row => [row.clusterId, {
    id: `local_${row.clusterId}`, clusterId: row.clusterId, position: { x: 0, y: 0 },
    shelfCapacityPacks: Number.MAX_SAFE_INTEGER, creditLimitVnd: 0,
    storage: content.categories.find(c => c.id === row.categoryId)?.storage ?? 'ambient', receivableDays: 7,
  }]))
  const ownedOutlets = (content.channels?.retailSites ?? []).filter(site => state.channelsState?.companies.some(company => company.retailSites.some(row => row.siteId === site.id && row.status === 'OPEN')))
    .map(site => ({ id: `owned_${site.id}`, clusterId: site.clusterId, position: site.position,
      shelfCapacityPacks: site.shelfCapacityPacks, creditLimitVnd: 0, storage: site.permittedHandling[0]!,
      storageCapabilities: { ambient: site.permittedHandling.includes('ambient'), chilled: site.permittedHandling.includes('chilled'),
        frozen: site.permittedHandling.includes('frozen'), fresh: site.permittedHandling.includes('fresh') }, receivableDays: 7 }))
  for (const outlet of ownedOutlets) {
    if (outletsById.has(outlet.id) || [...localOutlets.values()].some(local => local.id === outlet.id)) throw new Error('Owned market outlet id collision')
    outletsById.set(outlet.id, outlet)
  }
  const marketContent: Content = { ...content, outlets: [...content.outlets, ...localOutlets.values(), ...ownedOutlets] }
  const localShelves: ShelfStock[] = localSupply.flatMap(row => content.skus.filter(s => s.categoryId === row.categoryId).map(sku => ({
    outletId: `local_${row.clusterId}`, skuId: sku.id, supplierCompanyId: 'local', qty: row.dailyPacksPerSku,
    shelfPriceVnd: mulDivFloor(sku.shelfPriceVnd, row.priceBps, 10000),
  })))
  const demand = new Map<string, { sold: number; lost: number }>()
  const demandRow = (clusterId: string, skuId: string) => {
    const key = `${clusterId}|${skuId}`
    let value = demand.get(key); if (!value) { value = { sold: 0, lost: 0 }; demand.set(key, value) } return value
  }
  const knownShelves = new Map<string, ShelfStock>()
  for (const lot of state.inventoryLots) if (lot.location.kind === 'SHELF' && lot.supplierCompanyId) {
    const shelfPriceVnd = lot.shelfPriceVnd ?? skus.get(lot.skuId)!.shelfPriceVnd
    knownShelves.set(`${lot.location.outletId}|${lot.skuId}|${lot.supplierCompanyId}`, { outletId: lot.location.outletId, skuId: lot.skuId, supplierCompanyId: lot.supplierCompanyId, qty: 0, shelfPriceVnd })
  }
  const shelfKey = (outletId: string, skuId: string, companyId: string) => `${outletId}|${skuId}|${companyId}`
  const shelfLots = () => {
    const groups = new Map<string, InventoryLot[]>()
    for (const lot of state.inventoryLots) if (lot.location.kind === 'SHELF' && lot.supplierCompanyId) {
      const key = shelfKey(lot.location.outletId, lot.skuId, lot.supplierCompanyId)
      const group = groups.get(key)
      if (group) group.push(lot)
      else groups.set(key, [lot])
    }
    return groups
  }
  const shelves = (): ShelfStock[] => {
    const groups = shelfLots()
    return [...[...knownShelves.entries()].map(([key, shelf]) => {
      const lots = groups.get(key) ?? []
      const qty = lots.reduce((sum, lot) => checked(sum + lot.qty), 0)
      const first = pickFefo(lots, () => true, 1).picks[0]
      const lot = first && lots.find(l => l.id === first.lotId)
      return { ...shelf, qty, shelfPriceVnd: lot ? lot.shelfPriceVnd ?? skus.get(lot.skuId)!.shelfPriceVnd : shelf.shelfPriceVnd,
        lots: lots.map(({ id, qty, receivedDay, expiryDay }) => ({ id, qty, receivedDay, expiryDay })) }
    }), ...localShelves]
  }
  const reportData = new Map(players.map(company => [company.id, {
    revenue: 0, cashCollected: 0, wages: 0, wageShortfall: 0, activity: new Map<string, AlertActivity>(),
  }]))
  const act = (companyId: string, clusterId: string, skuId: string) => {
    const activity = reportData.get(companyId)!.activity
    const key = `${clusterId}|${skuId}`
    let a = activity.get(key); if (!a) { a = { clusterId, skuId, requestedPacks: 0, deliveryLimitedPacks: 0, capacityLimitedPacks: 0, stockoutOutletCount: 0 }; activity.set(key, a) } return a
  }
  const cancelledPos = new Map<string, { skuId: string; count: number }>()
  const rngSalt = config.rngSalt === undefined ? '' : `:${config.rngSalt}`
  const rng = createRng(seedFor(config.seed, `market${rngSalt}`, state.round))
  let carry: MarketCarry = state.marketCarry ?? {}
  let memory = state.marketMemory
  const history = [...state.recentSales]
  // Quotes and validated DMS readers live only until the day or DMS state moves on.
  const memo = new Map<string, unknown>()
  const once = <T,>(key: string, make: () => T) => (memo.has(key) ? memo.get(key) : memo.set(key, make()).get(key)) as T
  const dmsMarket = (company: Company, day: number) => once(`dms-market|${company.id}|${day}`,
    () => prepareDmsMarket(dmsContext(company, day)))
  const quote = (company: Company, sku: Content['skus'][number], outletId = company.partnerOutletIds[0], day = firstDay) => {
    if (!content.tech || !outletId) return wholesalePrice(company, sku)
    const pricingCompany = state.sectorState && sellingCategory(company, sku.categoryId) ? { ...company, categoryId: sku.categoryId } : company
    const prices = once(`prices|${company.id}|${pricingCompany.categoryId}|${day}`, () => prepareDmsPrices({ ...dmsContext(pricingCompany, day),
      ...(state.round > 1 ? { previousPublicReport } : {}) }))
    return once(`q|${company.id}|${outletId}|${sku.id}|${day}`, () => prices(sku.id, outletId).unitPriceVnd)
  }
  for (let day = firstDay; day < firstDay + 7; day++) {
    const weekday = day - firstDay + 1
    operatingDay = day
    if (content.erpAssetOffers) for (const company of state.companies) {
      const added = state.erpState?.companies.find(row => row.companyId === company.id)?.assets
        ?.filter(asset => asset.purchasedDay + 1 === day).map(asset => asset.warehouseCapacityUnits) ?? []
      company.warehouseCapacityUnits = checked(Number(added.reduce((total, capacity) => total + BigInt(capacity), BigInt(company.warehouseCapacityUnits))))
    }
    if (day !== firstDay) riskDay(day)
    memo.clear()
    if (state.dmsState) for (const company of state.companies) {
      const { dms } = dmsContext(company, day)
      const step = advanceDmsExpansions({ company, dms, day })
      Object.assign(company, step.company); saveDms(company.id, step.dms)
    }
    if (state.financeState) for (const finance of state.financeState.companies) {
      const company = companies.get(finance.companyId)!
      finance.loans = finance.loans.map(loan => {
        const accrued = accrueErpLoanInterest({ loan, throughDay: day, txId: id('interest'), week: state.round, day: weekday })
        for (const item of accrued.entries) post(weekday, { companyId: company.id, lines: item.lines }, item.cause)
        if (day < loan.dueDay) return accrued.loan
        if (day === Math.max(firstDay, loan.dueDay)) debtServiceDue.set(company.id, checked((debtServiceDue.get(company.id) ?? 0)
          + accrued.loan.outstandingPrincipalVnd + accrued.loan.outstandingInterestVnd))
        const interestVnd = Math.min(company.cash, accrued.loan.outstandingInterestVnd)
        const principalVnd = Math.min(company.cash - interestVnd, accrued.loan.outstandingPrincipalVnd)
        if (!interestVnd && !principalVnd) return accrued.loan
        const repaid = repayErpLoan({ company, loan: accrued.loan, principalVnd, interestVnd, txId: id('loan'), week: state.round, day: weekday })
        company.cash = repaid.company.cash
        for (const item of repaid.entries) post(weekday, { companyId: company.id, lines: item.lines }, item.cause)
        return repaid.loan
      })
    }
    if (content.channels && state.channelsState) for (const channels of state.channelsState.companies) {
      channels.onlineOrders = channels.onlineOrders.map(saved => {
        let order = saved
        const terms = channelTerms!.onlineChannels.find(row => row.kind === order.kind)!
        if (order.status === 'IN_TRANSIT') {
          if (terms.fulfilment.deliveryDays === null) throw new Error('Unresolved online content: deliveryDays')
          if (day >= order.dispatchedDay! + terms.fulfilment.deliveryDays) {
            // Invalid legacy transit cannot be silently sold, lost, or advanced beyond match end.
            const delivered = deliverOnlineOrder({ order, channelContent: channelTerms!.onlineChannels, day, seed: config.seed })
            order = delivered.order; channelEntries(delivered.entries)
            if (order.status === 'DELIVERED') {
              onlineSectorSale(order)
              channelSale(channels.companyId, order.kind, order.grossVnd, order.lines.reduce((sum, line) => checked(sum + line.qty), 0))
              const clusterId = content.cohorts.find(row => row.id === order.cohortId)?.clusterId
              if (!clusterId) throw new Error('Online order has an unknown household cohort')
              for (const line of order.lines) {
                const total = row(channels.companyId, clusterId, line.skuId)
                total.delivered = checked(total.delivered + line.qty); total.sold = checked(total.sold + line.qty)
                total.value = checked(total.value + product(line.qty, line.unitPriceVnd))
              }
            }
          }
        }
        const returnDay = plannedReturnDay(order, channelTerms!.onlineChannels, config.seed)
        if (returnDay !== null && day >= returnDay) {
          if (order.status === 'DELIVERED') onlineSectorSale(order, true)
          const returned = returnOnlineOrder({ order, channelContent: channelTerms!.onlineChannels,
            inventoryLots: state.inventoryLots, day, seed: config.seed })
          order = returned.order; state.inventoryLots = returned.inventoryLots; channelEntries(returned.entries)
        }
        const settled = collectOnlineSettlement(order, day)
        channelEntries(settled.entries)
        order = settled.order
        const ar = state.receivables.find(row => row.companyId === channels.companyId && row.invoiceId === order.id && row.outletId === `online_${order.kind}_${channels.companyId}`)
        if (order.settlement) {
          if (ar) ar.outstandingVnd = order.settlement.outstandingVnd
          else if (order.settlement.outstandingVnd) state.receivables.push({ id: id('online_ar'), companyId: channels.companyId,
            outletId: `online_${order.kind}_${channels.companyId}`, invoiceId: order.id, amountVnd: order.settlement.amountVnd,
            outstandingVnd: order.settlement.outstandingVnd, dueDay: order.settlement.dueDay })
        }
        return order
      })
      const expiredOwned = channels.ownedShelfLots.filter(lot => lot.expiryDay < day)
      channels.ownedShelfLots = channels.ownedShelfLots.filter(lot => lot.expiryDay >= day)
      for (const lot of expiredOwned) {
        const amount = checked(product(lot.qty, lot.unitCostVnd) + lot.costRemainderVnd)
        post(weekday, { companyId: channels.companyId, lines: [{ account: 'spoilage', debit: amount, credit: 0 }, { account: 'inventory', debit: 0, credit: amount }] }, 'Hàng hết hạn tại cửa hàng')
      }
    }
    const expired = expire(state.inventoryLots, day)
    state.inventoryLots = expired.lots
    for (const lot of expired.expired) if (lot.owner.kind === 'COMPANY') {
      const amount = checked(product(lot.qty, lot.unitCostVnd) + lot.costRemainderVnd)
      post(weekday, { companyId: lot.owner.companyId, lines: [{ account: 'spoilage', debit: amount, credit: 0 }, { account: 'inventory', debit: 0, credit: amount }] }, 'Hàng hết hạn')
    }
    for (const po of state.purchaseOrders.filter(p => p.etaDay <= day)) {
      const company = companies.get(po.companyId)!, sku = skus.get(po.skuId)!
      if (!company.regionId) throw new Error('Company has no region')
      const used = state.inventoryLots.filter(l => l.location.kind === 'WAREHOUSE' && l.location.companyId === company.id).reduce((s, l) => checked(s + product(l.qty, skus.get(l.skuId)!.pack.capacityUnits)), 0)
      if (config.stateRules === 'v2'
        ? BigInt(used) + BigInt(po.qty) * BigInt(sku.pack.capacityUnits) > BigInt(company.warehouseCapacityUnits)
        : checked(used + product(po.qty, sku.pack.capacityUnits)) > company.warehouseCapacityUnits) {
        // Allow one weekly cycle to free room; POs are unpaid until receipt, so cancellation has no ledger effect.
        if (config.stateRules === 'v2' && day >= po.etaDay + 7) {
          state.purchaseOrders = state.purchaseOrders.filter(p => p !== po)
          const cancelled = cancelledPos.get(company.id)
          cancelledPos.set(company.id, { skuId: cancelled?.skuId ?? po.skuId, count: checked((cancelled?.count ?? 0) + 1) })
        }
        continue
      }
      const amount = product(po.qty, po.unitCostVnd), payableId = id('payable'), receivedLotId = id('lot')
      state.inventoryLots = receive(state.inventoryLots, { id: receivedLotId, skuId: po.skuId, owner: { kind: 'COMPANY', companyId: company.id }, location: { kind: 'WAREHOUSE', companyId: company.id, regionId: company.regionId }, supplierCompanyId: null, qty: po.qty, unitCostVnd: po.unitCostVnd, costRemainderVnd: 0, receivedDay: day, expiryDay: day + sku.expiryDays })
      state.payables.push({ id: payableId, companyId: company.id, supplierId: po.supplierId, purchaseOrderId: po.id, amountVnd: amount, outstandingVnd: amount,
        dueDay: day + (state.financeState?.companies.find(row => row.companyId === company.id)?.supplierCredits.find(row => row.purchaseOrderId === po.id)?.paymentTermDays ?? 0) })
      post(weekday, receiveGoods(company.id, amount), 'Nhận hàng nhà cung cấp')
      if (operatingBases) {
        const processLossPacks = mulDivFloor(po.qty, operatingBases.receivingProcessLossBps, 10_000)
        const loss = content.tech ? supplyEffects(company.id, { processLossPacks }).processLossPacks : processLossPacks
        stockLoss(company.id, receivedLotId, loss, day, 'tech.process.loss')
        adminExpense(company, weekday, day)
      }
      state.purchaseOrders = state.purchaseOrders.filter(p => p !== po)
    }
    // POs/returns arrive first; completion is effective before today's fulfilment and market, never retroactive.
    if (state.sectorState && content.sector) {
      for (const company of state.companies) {
        const sector = sectorOf(company.id)!
        const step = advanceSectorSwitch({ company, sector, content: content.sector, day,
          readiness: sectorReadiness(state, company, content, day) })
        Object.assign(company, step.company)
        state.sectorState.companies = state.sectorState.companies.map(row => row.companyId === company.id ? step.sector : row)
      }
      state.sectorState.day = day
    }
    const logisticsDue = new Map<string, number>()
    const shelfUsed = new Map<string, number>(), creditUsed = new Map<string, number>()
    for (const lot of state.inventoryLots) if (lot.location.kind === 'SHELF') {
      const key = lot.location.outletId
      shelfUsed.set(key, checked((shelfUsed.get(key) ?? 0) + lot.qty))
    }
    for (const ar of state.receivables) creditUsed.set(ar.outletId, checked((creditUsed.get(ar.outletId) ?? 0) + ar.outstandingVnd))
    const staffCapacity = new Map(state.companies.map(company => [company.id, Object.fromEntries((['sales', 'warehouse'] as const).map(role => [role,
      mulDivFloor(product(company.workforce.filter(g => g.role === role && g.effectiveDay <= day).reduce((s, g) => checked(s + g.headcount), 0), content.roles.find(r => r.role === role)!.dailyCapacity),
        modifiers.supply.get(`${company.regionId}:${company.categoryId}`)?.deliveryCapacityBps ?? 10000, 10000),
    ]))]))
    const salesProductivity = new Map<string, ReturnType<typeof getHrmsProductivity>>()
    for (const company of state.companies) {
      const hrms = state.hrmsState?.companies.find(row => row.companyId === company.id)
      if (hrms?.advanced && activeStars(company.id, 'hrms') !== null) {
        const productivity = getHrmsProductivity(hrmsContext(state, company, content, activeStars(company.id, 'hrms'), operations), day)
        salesProductivity.set(company.id, productivity.filter(row => row.role === 'sales'))
        for (const role of ['sales', 'warehouse'] as const) staffCapacity.get(company.id)![role] = mulDivFloor(
          productivity.filter(row => row.role === role).reduce((sum, row) => checked(sum + row.dailyCapacity), 0),
          modifiers.supply.get(`${company.regionId}:${company.categoryId}`)?.deliveryCapacityBps ?? 10_000, 10_000)
      }
    }
    const routeAvailable = (companyId: string, outletId: string, visited: Set<string>) => {
      const capacity = staffCapacity.get(companyId)!
      if (visited.has(outletId)) return true
      if (visited.size >= capacity.sales) return false
      if (!state.dmsState) return true
      const company = companies.get(companyId)!
      const pools = once(`p|${companyId}`, () => getDmsSalesCapacity(dmsContext(company, day)))
      const regionId = content.clusters.find(cluster => cluster.id === outletsById.get(outletId)!.clusterId)!.regionId
      const pool = pools.find(row => row.regionId === null || row.regionId === regionId)
      if (!pool) return false
      const used = pool.regionId === null ? visited.size : [...visited].filter(id => content.clusters.find(cluster =>
        cluster.id === outletsById.get(id)!.clusterId)!.regionId === regionId).length
      const productive = salesProductivity.get(companyId)?.filter(row => pool.regionId === null || row.regionId === pool.regionId)
      const headcount = productive?.reduce((sum, row) => checked(sum + row.activeHeadcount), 0) ?? 0
      const adjusted = productive ? headcount === 0 ? 0 : mulDivFloor(
        productive.reduce((sum, row) => checked(sum + row.dailyCapacity), 0), Math.min(pool.headcount, headcount), headcount) : pool.outletsPerDay
      return used < mulDivFloor(adjusted, modifiers.supply.get(`${company.regionId}:${company.categoryId}`)?.deliveryCapacityBps ?? 10_000, 10_000)
    }
    if (content.channels && state.channelsState) for (const company of state.companies) {
      const committed = state.channelsState.companies.find(row => row.companyId === company.id)!.retailSites
        .filter(row => row.status !== 'CLOSED').reduce((sum, row) => checked(sum + (content.channels!.retailSites.find(site => site.id === row.siteId)?.staffRequired ?? 0)), 0)
      if (committed) {
        const sales = company.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= day).reduce((sum, row) => checked(sum + row.headcount), 0)
        staffCapacity.get(company.id)!.sales = salesProductivity.has(company.id)
          ? sales === 0 ? 0 : mulDivFloor(staffCapacity.get(company.id)!.sales, Math.max(0, sales - committed), sales)
          : mulDivFloor(product(Math.max(0, sales - committed), content.roles.find(row => row.role === 'sales')!.dailyCapacity),
            modifiers.supply.get(`${company.regionId}:${company.categoryId}`)?.deliveryCapacityBps ?? 10_000, 10_000)
      }
    }
    if (content.tech) for (const [companyId, capacity] of staffCapacity) {
      capacity.warehouse = supplyEffects(companyId, { warehousePickCapacityPacks: capacity.warehouse }).warehousePickCapacityPacks
    }
    const riskBudgets: { id: string; companyId: string; scope: NonNullable<MatchState['riskState']>['companies'][number]['incidents'][number]['scope']; digital: boolean; left: number }[] = []
    if (state.riskState) for (const own of state.riskState.companies) {
      const capacity = staffCapacity.get(own.companyId)!
      for (const incident of own.incidents) {
        const elapsed = day - 1 - incident.startedDay, duration = incident.endsDayExclusive - incident.startedDay
        if (elapsed < 0 || elapsed >= duration) continue
        if (incident.source.kind === 'HAZARD' && ['warehouse_flood', 'power_outage'].includes(incident.source.hazardId)) continue
        // Web outages gate new D2C admission below, never unrelated warehouse fulfilment.
        if (incident.source.kind !== 'HAZARD' && (incident.source.kind === 'CARD' ? incident.source.cardId : incident.source.threat) === 'web_break') continue
        const lost = mulDivFloor(incident.lostVolumePacks, elapsed + 1, duration) - mulDivFloor(incident.lostVolumePacks, elapsed, duration)
        const digital = incident.source.kind === 'CARD' ? incident.source.cardId === 'channel_jam'
          : incident.source.kind === 'CYBER' && incident.source.threat === 'channel_jam'
        if (digital || incident.source.kind === 'HAZARD' && incident.source.hazardId === 'storm_flood') {
          riskBudgets.push({ id: incident.id, companyId: own.companyId, scope: incident.scope, digital,
            left: Math.max(0, capacity.warehouse - lost) })
        } else capacity.warehouse = Math.max(0, capacity.warehouse - lost)
      }
    }
    const riskBudget = (companyId: string, outletId?: string, digital = true) => riskBudgets.filter(row => {
      if (row.companyId !== companyId) return false
      if (row.digital) return digital
      if (!outletId) return false
      const regionId = content.clusters.find(cluster => cluster.id === outletsById.get(outletId)?.clusterId)?.regionId
      return row.scope.kind === 'REGION' ? row.scope.regionId === regionId
        : row.scope.kind === 'ROUTE' && row.scope.routeId === outletId && row.scope.regionId === regionId
    })
    const usedLimits = new Map<string, number>(), warehouseUsed = new Map<string, number>(), salesUsed = new Map<string, Set<string>>()
    function* deliveries() {
      const due = state.gtOrders.filter(o => o.deliveryDay <= day && o.remainingQty > 0)
      if (config.capacityRule !== 'neutral') {
        for (const order of due) yield { order, sharedQty: Number.MAX_SAFE_INTEGER }
        return
      }
      const orders = [...due].sort((a, b) => a.deliveryDay - b.deliveryDay || compare(a.outletId, b.outletId)
        || compare(a.skuId, b.skuId) || compare(a.companyId, b.companyId) || compare(a.id, b.id))
      const groups = new Map<string, { indices: number[]; room: number; credit: number; rng: ReturnType<typeof createRng> }>()
      const plannedLimits = new Map(usedLimits), plannedStaff = new Map(warehouseUsed), plannedStock = new Map<string, number>()
      const plannedSales = new Map<string, Set<string>>()
      orders.forEach((order, index) => {
        const outlet = outletsById.get(order.outletId)!
        const group = groups.get(outlet.id) ?? { indices: [],
          room: Math.max(0, outlet.shelfCapacityPacks - (shelfUsed.get(outlet.id) ?? 0)),
          credit: Math.max(0, outlet.creditLimitVnd - (creditUsed.get(outlet.id) ?? 0)),
          rng: createRng(seedFor(config.seed, `capacity:${outlet.id}${rngSalt}`, day)) }
        group.indices.push(index); groups.set(outlet.id, group)
        const key = `${order.companyId}|${order.skuId}`
        if (!plannedStock.has(key)) plannedStock.set(key, state.inventoryLots.filter(l => l.owner.kind === 'COMPANY' && l.owner.companyId === order.companyId
          && l.location.kind === 'WAREHOUSE' && l.location.companyId === order.companyId && l.skuId === order.skuId && l.receivedDay <= day && l.expiryDay >= day)
          .reduce((total, lot) => checked(total + lot.qty), 0))
      })
      const quantities = orders.map(() => 0)
      while (true) {
        const limits = new Map(plannedLimits), staff = new Map(plannedStaff), stock = new Map(plannedStock)
        const visits = new Map([...plannedSales].map(([companyId, visited]) => [companyId, new Set(visited)]))
        // Private capacity keeps oldest-order priority across outlets; only shared capacity is apportioned.
        const requests = orders.map((order, index) => {
          const company = companies.get(order.companyId)!, capacity = staffCapacity.get(company.id)!, group = groups.get(order.outletId)!
          const visited = visits.get(company.id) ?? new Set<string>()
          const limitKey = `${company.id}|${order.clusterId}|${order.skuId}`, stockKey = `${company.id}|${order.skuId}`
          const limit = company.policies.deliveryLimits.find(p => p.clusterId === order.clusterId && p.skuId === order.skuId)?.maxPacksPerDay ?? Number.MAX_SAFE_INTEGER
          const qty = !group.room || order.wholesalePriceVnd > group.credit || !routeAvailable(company.id, order.outletId, visited) ? 0
            : Math.max(0, Math.min(order.remainingQty - quantities[index], stock.get(stockKey)!,
              limit - (limits.get(limitKey) ?? 0), capacity.warehouse - (staff.get(company.id) ?? 0)))
          stock.set(stockKey, stock.get(stockKey)! - qty)
          limits.set(limitKey, checked((limits.get(limitKey) ?? 0) + qty)); staff.set(company.id, checked((staff.get(company.id) ?? 0) + qty))
          if (qty) { visited.add(order.outletId); visits.set(company.id, visited) }
          return { qty, price: order.wholesalePriceVnd }
        })
        let shipped = false
        for (const group of groups.values()) {
          const batch = allocateSharedCapacity(group.indices.map(index => requests[index]), group.room, group.credit, group.rng)
          // Commit only shipped packs; rejected requests release private reservations on the next pass.
          group.indices.forEach((index, i) => {
            const qty = batch[i], order = orders[index]
            if (!qty) return
            shipped = true
            const limitKey = `${order.companyId}|${order.clusterId}|${order.skuId}`, stockKey = `${order.companyId}|${order.skuId}`
            quantities[index] += qty; group.room -= qty; group.credit -= product(qty, order.wholesalePriceVnd)
            plannedStock.set(stockKey, plannedStock.get(stockKey)! - qty)
            plannedLimits.set(limitKey, checked((plannedLimits.get(limitKey) ?? 0) + qty)); plannedStaff.set(order.companyId, checked((plannedStaff.get(order.companyId) ?? 0) + qty))
            const visited = plannedSales.get(order.companyId) ?? new Set<string>()
            visited.add(order.outletId); plannedSales.set(order.companyId, visited)
          })
        }
        if (!shipped) break
      }
      for (const [index, order] of orders.entries()) yield { order, sharedQty: quantities[index] }
    }
    for (const { order, sharedQty } of deliveries()) {
      const company = companies.get(order.companyId)!, outlet = outletsById.get(order.outletId)!
      const limitKey = `${company.id}|${order.clusterId}|${order.skuId}`
      const limit = company.policies.deliveryLimits.find(p => p.clusterId === order.clusterId && p.skuId === order.skuId)?.maxPacksPerDay ?? Number.MAX_SAFE_INTEGER
      const capacity = staffCapacity.get(company.id)!
      const outlets = salesUsed.get(company.id) ?? new Set<string>()
      const seen = reportData.has(company.id) ? act(company.id, order.clusterId, order.skuId) : undefined
      if (seen) seen.requestedPacks = checked(seen.requestedPacks + order.remainingQty)
      if (!routeAvailable(company.id, outlet.id, outlets)) { if (seen) seen.capacityLimitedPacks = checked(seen.capacityLimitedPacks + order.remainingQty); continue }
      const creditQty = order.wholesalePriceVnd ? Math.floor(Math.max(0, outlet.creditLimitVnd - (creditUsed.get(outlet.id) ?? 0)) / order.wholesalePriceVnd) : Number.MAX_SAFE_INTEGER
      const limitLeft = Math.max(0, limit - (usedLimits.get(limitKey) ?? 0)), staffLeft = Math.max(0, capacity.warehouse - (warehouseUsed.get(company.id) ?? 0))
      const roomy = Math.max(0, Math.min(order.remainingQty, outlet.shelfCapacityPacks - (shelfUsed.get(outlet.id) ?? 0), creditQty))
      const riskLimits = riskBudget(company.id, outlet.id, riskContext?.companies.find(row => row.companyId === company.id)?.exposures.includes('digital_order_channel') ?? false)
      const allowed = Math.min(roomy, limitLeft, staffLeft, sharedQty, ...riskLimits.map(row => row.left))
      if (seen) { seen.deliveryLimitedPacks = checked(seen.deliveryLimitedPacks + Math.max(0, Math.min(roomy, staffLeft) - limitLeft)); seen.capacityLimitedPacks = checked(seen.capacityLimitedPacks + Math.max(0, Math.min(roomy, limitLeft) - staffLeft)) }
      const { picks } = pickFefo(state.inventoryLots, l => l.owner.kind === 'COMPANY' && l.owner.companyId === company.id && l.location.kind === 'WAREHOUSE' && l.location.companyId === company.id && l.skuId === order.skuId && l.receivedDay <= day && l.expiryDay >= day, allowed)
      const qty = picks.reduce((s, p) => checked(s + p.qty), 0), cost = picks.reduce((s, p) => checked(s + p.costVnd), 0)
      if (!qty) continue
      for (const budget of riskLimits) budget.left -= qty
      outlets.add(outlet.id); salesUsed.set(company.id, outlets); usedLimits.set(limitKey, checked((usedLimits.get(limitKey) ?? 0) + qty)); warehouseUsed.set(company.id, checked((warehouseUsed.get(company.id) ?? 0) + qty))
      const newShelfIds = new Set<string>()
      state.inventoryLots = moveToShelf(state.inventoryLots, company.id, outlet.id, order.skuId, qty, day, () => {
        const lotId = id('lot'); newShelfIds.add(lotId); return lotId
      }).map(lot => newShelfIds.has(lot.id) ? { ...lot, shelfPriceVnd: order.shelfPriceVnd } : lot)
      knownShelves.set(`${outlet.id}|${order.skuId}|${company.id}`, { outletId: outlet.id, skuId: order.skuId, supplierCompanyId: company.id, qty: 0, shelfPriceVnd: order.shelfPriceVnd })
      order.remainingQty -= qty
      const amount = product(qty, order.wholesalePriceVnd), invoiceId = id('invoice')
      shelfUsed.set(outlet.id, checked((shelfUsed.get(outlet.id) ?? 0) + qty))
      creditUsed.set(outlet.id, checked((creditUsed.get(outlet.id) ?? 0) + amount))
      state.receivables.push({ id: id('ar'), companyId: company.id, outletId: outlet.id, invoiceId, amountVnd: amount, outstandingVnd: amount, dueDay: day + order.receivableDays })
      post(weekday, saleOnCredit(company.id, amount), 'Giao hàng GT'); post(weekday, costOfSale(company.id, cost), 'Giá vốn hàng GT')
      sectorSale(company.id, order.skuId, amount, cost)
      row(company.id, order.clusterId, order.skuId).delivered += qty
      const opening = day === 1 ? openingGtDay1.get(company.id) : undefined
      if (opening) opening.deliveredPacks = checked(opening.deliveredPacks + qty)
      const logisticsRate = mulDivFloor(content.logisticsPerPackVnd ?? LOGISTICS_PER_PACK_VND,
        modifiers.supply.get(`${content.clusters.find(cluster => cluster.id === order.clusterId)!.regionId}:${skus.get(order.skuId)!.categoryId}`)?.logisticsBps ?? 10000, 10000)
      logisticsDue.set(company.id, checked((logisticsDue.get(company.id) ?? 0) + product(qty, logisticsRate)))
      const data = reportData.get(company.id)
      if (data) data.revenue = checked(data.revenue + amount)
      channelSale(company.id, 'GT', amount, qty)
      if (order.remainingQty + qty === order.qty) adminExpense(company, weekday, day)
    }
    for (const [companyId, base] of logisticsDue) {
      const due = content.tech ? supplyEffects(companyId, { variableFreightVnd: base }).variableFreightVnd : base
      expense(companies.get(companyId)!, 'logistics', due, weekday, day + 1, 'Chi phí vận chuyển')
    }
    const ownedShelves: ShelfStock[] = []
    const ownedService = new Map<string, number>()
    const ownedRetail = new Map<string, ReturnType<typeof createOwnedRetailDay>>()
    if (content.channels && state.channelsState) for (const channels of state.channelsState.companies) {
      const company = companies.get(channels.companyId)!
      if (!channels.retailSites.some(site => site.status === 'OPEN' && site.activationWeek <= state.round)) continue
      const retail = createOwnedRetailDay(channels)
      ownedRetail.set(company.id, retail)
      const warehouseStock = new Map<string, number>()
      for (const lot of state.inventoryLots) if (lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id
        && lot.location.kind === 'WAREHOUSE' && lot.expiryDay >= day) {
        warehouseStock.set(lot.skuId, checked((warehouseStock.get(lot.skuId) ?? 0) + lot.qty))
      }
      const shelfStockBySite = new Map<string, number>()
      for (const lot of channels.ownedShelfLots) shelfStockBySite.set(lot.location.siteId,
        checked((shelfStockBySite.get(lot.location.siteId) ?? 0) + lot.qty))
      for (const signed of channels.retailSites.filter(site => site.status === 'OPEN' && site.activationWeek <= state.round)) {
        const site = content.channels.retailSites.find(row => row.id === signed.siteId)!
        for (const sku of content.skus.filter(row => sellingCategory(company, row.categoryId)
          && site.permittedHandling.includes(content.categories.find(category => category.id === row.categoryId)!.storage))) {
          const mix = channels.channelMix.find(row => row.skuId === sku.id)
          if (!mix?.ownedStoreBps) continue
          const stock = warehouseStock.get(sku.id) ?? 0
          const shelfStock = shelfStockBySite.get(site.id) ?? 0
          const left = Math.max(0, staffCapacity.get(company.id)!.warehouse - (warehouseUsed.get(company.id) ?? 0))
          const qty = Math.min(mulDivFloor(stock, mix.ownedStoreBps, 10_000), Math.max(0, site.shelfCapacityPacks - shelfStock), left)
          if (!qty) continue
          const moved = retail.transfer({ site, day, inventoryLots: state.inventoryLots, sku,
            category: content.categories.find(row => row.id === sku.categoryId)!, direction: 'TO_SHELF', warehouseRegionId: company.regionId!,
            qty, pickingRemainingPacks: left, rotation: 'FEFO', movementId: id('owned_move') })
          state.inventoryLots = moved.inventoryLots; channels.ownedShelfLots = moved.channels.ownedShelfLots
          warehouseStock.set(sku.id, stock - qty); shelfStockBySite.set(site.id, checked(shelfStock + qty))
          warehouseUsed.set(company.id, checked((warehouseUsed.get(company.id) ?? 0) + qty))
          row(company.id, site.clusterId, sku.id).delivered = checked(row(company.id, site.clusterId, sku.id).delivered + qty)
        }
        const shelfLotsBySku = new Map<string, typeof channels.ownedShelfLots>()
        for (const lot of channels.ownedShelfLots) if (lot.location.siteId === site.id && lot.receivedDay <= day && lot.expiryDay >= day) {
          const lots = shelfLotsBySku.get(lot.skuId)
          if (lots) lots.push(lot)
          else shelfLotsBySku.set(lot.skuId, [lot])
        }
        const stocks = content.skus.filter(sku => sellingCategory(company, sku.categoryId)).map(sku => ({ sku,
          qty: (shelfLotsBySku.get(sku.id) ?? []).reduce((sum, lot) => checked(sum + lot.qty), 0) }))
        const powerOutage = state.riskState?.companies.find(row => row.companyId === company.id)?.incidents.some(row =>
          row.source.kind === 'HAZARD' && row.source.hazardId === 'power_outage' && row.scope.kind === 'REGION'
          && row.scope.regionId === site.regionId && row.startedDay <= day - 1 && day - 1 < row.endsDayExclusive)
        const serviceCapacity = powerOutage ? mulDivFloor(site.dailyServiceCapacityPacks,
          10_000 - operations!.risk!.hazards!.power_outage!.storeHoursCutBps, 10_000) : site.dailyServiceCapacityPacks
        const allowed = allocateSharedCapacity(stocks.map(stock => ({ qty: stock.qty, price: 0 })), serviceCapacity,
          Number.MAX_SAFE_INTEGER, createRng(seedFor(config.seed, `owned-service:${site.id}`, day)))
        stocks.forEach(({ sku }, index) => {
          let remaining = allowed[index]
          const lots = (shelfLotsBySku.get(sku.id) ?? [])
            .sort((a, b) => a.expiryDay - b.expiryDay || a.receivedDay - b.receivedDay || compare(a.id, b.id))
            .flatMap(lot => {
              const qty = Math.min(remaining, lot.qty)
              remaining -= qty
              return qty ? [{ id: lot.id, qty, receivedDay: lot.receivedDay, expiryDay: lot.expiryDay }] : []
            })
          if (allowed[index]) ownedShelves.push({ outletId: `owned_${site.id}`, skuId: sku.id, supplierCompanyId: company.id,
            qty: allowed[index], shelfPriceVnd: mulDivFloor(sku.shelfPriceVnd, company.policies.priceIndexBps, 10_000), lots })
        })
      }
    }
    // An order still open 2 days after its delivery day will never ship; nothing was invoiced, so dropping it has no ledger effect.
    state.gtOrders = state.gtOrders.filter(o => o.remainingQty > 0 && day < o.deliveryDay + 2)
    const gtShelves = shelves()
    if (day === 1) for (const shelf of gtShelves) {
      const opening = openingGtDay1.get(shelf.supplierCompanyId)
      if (opening) opening.shelfBeforeSalesPacks = checked(opening.shelfBeforeSalesPacks + shelf.qty)
    }
    const dayShelves = [...gtShelves.map(shelf => shelf.supplierCompanyId !== 'local' ? shelf : { ...shelf,
      lots: [{ id: `local_${shelf.outletId}_${shelf.skuId}_${day}`, qty: shelf.qty, receivedDay: day,
        expiryDay: day + skus.get(shelf.skuId)!.expiryDays }] }), ...ownedShelves]
    const playerShelves = new Map<string, ShelfStock[]>()
    for (const shelf of dayShelves) if (reportData.has(shelf.supplierCompanyId)) {
      const key = `${shelf.supplierCompanyId}|${outletsById.get(shelf.outletId)?.clusterId}|${shelf.skuId}`
      const group = playerShelves.get(key)
      if (group) group.push(shelf)
      else playerShelves.set(key, [shelf])
    }
    const stopsD2c = (companyId: string) => state.riskState?.companies.find(row => row.companyId === companyId)?.incidents.some(row =>
      row.startedDay <= day - 1 && day - 1 < row.endsDayExclusive && (row.source.kind === 'CARD' && row.source.cardId === 'web_break'
        || row.source.kind === 'CYBER' && row.source.threat === 'web_break'
        || row.source.kind === 'HAZARD' && row.source.hazardId === 'datacenter_outage')) ?? false
    const onlineOffers: OnlineOffer[] = []
    const onlineStock = new Map<string, number>()
    if (content.channels && state.channelsState) for (const lot of state.inventoryLots) {
      if (lot.owner.kind !== 'COMPANY' || lot.location.kind !== 'WAREHOUSE' || lot.receivedDay > day || lot.expiryDay < day) continue
      const key = `${lot.owner.companyId}|${lot.skuId}`
      onlineStock.set(key, checked((onlineStock.get(key) ?? 0) + lot.qty))
    }
    if (content.channels && state.channelsState) for (const channels of state.channelsState.companies) {
      const company = companies.get(channels.companyId)!
      for (const price of channels.onlinePrices) {
        if (price.kind === 'D2C' && stopsD2c(company.id)) continue
        if (!channels.onlineChannels.some(row => row.kind === price.kind && row.status === 'OPEN' && row.activationWeek <= state.round)
          || !content.channels.onlineSkuEligibility.some(row => row.skuId === price.skuId && row.onlineAllowed)
          || !sellingCategory(company, skus.get(price.skuId)!.categoryId)) continue
        const mix = channels.channelMix.find(row => row.skuId === price.skuId)
        const allocation = price.kind === 'MARKETPLACE' ? mix?.marketplaceBps : mix?.d2cBps
        if (!allocation) continue
        const stock = onlineStock.get(`${company.id}|${price.skuId}`) ?? 0
        const qty = mulDivFloor(stock, allocation, 10_000)
        if (qty) onlineOffers.push({ companyId: company.id, kind: price.kind, skuId: price.skuId, qty, priceVnd: price.priceVnd })
      }
    }
    const dispatchOnline = onlineOffers.length ? createOnlineDispatchDay(state.channelsState!.companies, state.inventoryLots) : undefined
    const online: SellOutInput['online'] = onlineOffers.length ? { offers: onlineOffers, admit: ({ offer, cohortId, demandOriginId, qty }) => {
      const channels = state.channelsState!.companies.find(row => row.companyId === offer.companyId)!
      const company = companies.get(offer.companyId)!
      const digitalBudgets = offer.kind === 'D2C' ? riskBudget(company.id) : []
      const left = Math.min(Math.max(0, staffCapacity.get(company.id)!.warehouse - (warehouseUsed.get(company.id) ?? 0)),
        ...digitalBudgets.map(row => row.left))
      const dispatched = dispatchOnline!.dispatch({ companyId: company.id, channelContent: channelTerms!.onlineChannels,
        eligibility: content.channels!.onlineSkuEligibility, day, matchWeeks: config.weeks, cashVnd: company.cash,
        pickingRemainingPacks: left, rotation: 'FEFO',
        order: { id: demandOriginId, kind: offer.kind, payment: offer.kind === 'MARKETPLACE' ? 'PLATFORM' : 'PREPAID',
          cohortId, demandOriginId, lines: [{ skuId: offer.skuId, qty }] } })
      if (!dispatched.ok) return false
      for (const budget of digitalBudgets) budget.left -= qty
      channels.onlineOrders = dispatched.channels.onlineOrders
      if (dispatched.channels.onlineCustomerKeys !== undefined) channels.onlineCustomerKeys = dispatched.channels.onlineCustomerKeys
      warehouseUsed.set(company.id, checked((warehouseUsed.get(company.id) ?? 0) + qty))
      channelEntries(dispatched.entries)
      adminExpense(company, weekday, day)
      const clusterId = content.cohorts.find(row => row.id === cohortId)!.clusterId
      const demand = demandRow(clusterId, offer.skuId); demand.sold = checked(demand.sold + qty)
      return true
    } } : undefined
    const result = model.sellOutDay({ day, endDay: config.weeks * 7, content: marketContent, shelves: dayShelves, carry, memory, rng, priceMath: config.priceMath, modifiers: modifiers.cohort,
      ...(content.market?.dms ? { campaigns: state.companies.flatMap(company => dmsMarket(company, day).campaigns) } : {}),
      ...(online ? { online } : {}) })
    if (modelId === 'logit-v3r') state.outletStockHistory = recordOutletStockDay(day, state.outletStockHistory ?? [],
      gtShelves, result.sales.filter(sale => !ownedOutlets.some(outlet => outlet.id === sale.outletId)))
    // Rebuild in persisted lot order once, rather than copying all stock on every admit.
    if (dispatchOnline) state.inventoryLots = dispatchOnline.inventoryLots()
    carry = result.carry; memory = result.memory ?? memory
    const missedToday = new Set<string>() // unmet is split by branch; count each cluster x SKU once per day
    for (const miss of result.unmet) {
      if (miss.branch === 'LOST') { const d = demandRow(miss.clusterId, miss.skuId); d.lost = checked(d.lost + miss.qty) }
      for (const player of players) {
        const missKey = `${player.id}|${miss.clusterId}|${miss.skuId}`
        const mine = playerShelves.get(missKey) ?? []
        if (!mine.length) continue
        if (!missedToday.has(missKey)) { missedToday.add(missKey); row(player.id, miss.clusterId, miss.skuId).stockout++ }
        const a = act(player.id, miss.clusterId, miss.skuId); a.stockoutOutletCount = Math.max(a.stockoutOutletCount, mine.filter(s => !s.qty).length || 1)
      }
    }
    const saleLots = shelfLots()
    const consumedLots = new Map<string, InventoryLot | null>()
    for (const sale of result.sales) {
      const d = demandRow(sale.clusterId, sale.skuId); d.sold = checked(d.sold + sale.qty)
      const r = row(sale.supplierCompanyId, sale.clusterId, sale.skuId); r.sold = checked(r.sold + sale.qty); r.value = checked(r.value + sale.shelfValueVnd)
      if (sale.supplierCompanyId === 'local') continue
      if (ownedOutlets.some(outlet => outlet.id === sale.outletId)) {
        const channels = state.channelsState!.companies.find(row => row.companyId === sale.supplierCompanyId)!
        const site = content.channels!.retailSites.find(row => `owned_${row.id}` === sale.outletId)!
        const company = companies.get(sale.supplierCompanyId)!
        const sold = ownedRetail.get(company.id)!.sell({ site, day, skuId: sale.skuId, qty: sale.qty,
          unitPriceVnd: dayShelves.find(row => row.outletId === sale.outletId && row.skuId === sale.skuId && row.supplierCompanyId === company.id)!.shelfPriceVnd,
          cashVnd: company.cash, ledgerBalances: state.ledgerBalances, serviceUsedPacks: ownedService.get(site.id) ?? 0, rotation: 'FEFO', txId: id('owned_sale') })
        channels.ownedShelfLots = sold.channels.ownedShelfLots; ownedService.set(site.id, sold.serviceUsedPacks)
        channelEntries(sold.entries)
        sectorSale(company.id, sale.skuId, sold.revenueVnd, sold.entries.flatMap(row => row.lines)
          .filter(line => line.account === 'cogs').reduce((sum, line) => checked(sum + line.debit), 0))
        channelSale(company.id, 'OWNED_STORE', sold.revenueVnd, sold.qty)
        continue
      }
      const key = shelfKey(sale.outletId, sale.skuId, sale.supplierCompanyId)
      const lots = saleLots.get(key) ?? []
      const consumed = consume(lots, () => true, sale.qty)
      if (consumed.shortBy) throw new Error('Market sold more than shelf stock')
      for (const pick of consumed.picks) consumedLots.set(pick.lotId, null)
      for (const lot of consumed.lots) consumedLots.set(lot.id, lot)
      saleLots.set(key, consumed.lots)
      const opening = day === 1 ? openingGtDay1.get(sale.supplierCompanyId) : undefined
      if (opening) opening.demandFulfilledPacks = checked(opening.demandFulfilledPacks + sale.qty)
      history.push({ day, outletId: sale.outletId, skuId: sale.skuId, supplierCompanyId: sale.supplierCompanyId, qty: sale.qty })
    }
    // Own shelves can exhaust even when rivals satisfy all demand; keep this separate from legacy report stockouts.
    if (ownStockouts) for (const shelf of dayShelves) {
      const days = ownStockouts.get(shelf.supplierCompanyId)
      if (!days) continue
      const stocked = ownedOutlets.some(outlet => outlet.id === shelf.outletId)
        ? state.channelsState?.companies.find(row => row.companyId === shelf.supplierCompanyId)?.ownedShelfLots.some(lot =>
          `owned_${lot.location.siteId}` === shelf.outletId && lot.skuId === shelf.skuId
          && lot.qty > 0 && lot.receivedDay <= day && lot.expiryDay >= day)
        : (saleLots.get(shelfKey(shelf.outletId, shelf.skuId, shelf.supplierCompanyId)) ?? []).some(lot => lot.qty > 0)
      if (!stocked) days.add(day)
    }
    if (day === 1) for (const [companyId, opening] of openingGtDay1) {
      const ownShelves = gtShelves.filter(shelf => shelf.supplierCompanyId === companyId)
      for (const shelf of ownShelves) for (const lot of saleLots.get(shelfKey(shelf.outletId, shelf.skuId, companyId)) ?? []) {
        opening.shelfAfterSalesPacks = checked(opening.shelfAfterSalesPacks + lot.qty)
      }
      for (const miss of result.unmet) {
        if (miss.branch !== 'LOST' || !ownShelves.some(shelf => shelf.skuId === miss.skuId
          && outletsById.get(shelf.outletId)!.clusterId === miss.clusterId)) continue
        const previous = opening.marketLostDemand.find(row => row.clusterId === miss.clusterId && row.skuId === miss.skuId)
        if (previous) previous.lostPacks = checked(previous.lostPacks + miss.qty)
        else opening.marketLostDemand.push({ clusterId: miss.clusterId, skuId: miss.skuId, lostPacks: miss.qty })
      }
    }
    const remainingLots: InventoryLot[] = []
    for (const lot of state.inventoryLots) {
      const updated = consumedLots.get(lot.id)
      if (updated !== null) remainingLots.push(updated ?? lot)
    }
    state.inventoryLots = remainingLots
    // Offer only what the company can ship: warehouse stock, or a PO arriving within 3 days.
    const supply = new Set<string>()
    for (const lot of state.inventoryLots) if (lot.qty > 0 && lot.location.kind === 'WAREHOUSE') supply.add(`${lot.location.companyId}|${lot.skuId}`)
    for (const po of state.purchaseOrders) if (po.etaDay <= day + 3) supply.add(`${po.companyId}|${po.skuId}`)
    const exclusives = state.dmsState?.companies.flatMap(row => row.exclusives ?? []) ?? []
    const offers = state.companies.flatMap(c => {
      const available = content.skus.filter(sku => sellingCategory(c, sku.categoryId) && supply.has(`${c.id}|${sku.id}`))
      return c.partnerOutletIds.filter(outletId => !content.market?.dms || dmsMarket(c, day).allowsOutlet(outletId)).flatMap(outletId => available.flatMap(sku => {
        if (state.sectorState && !sectorOutletAccepts(outletsById.get(outletId)!, content.categories.find(row => row.id === sku.categoryId)!)) return []
        const exclusive = exclusives.length ? resolveDmsExclusiveSupplier({ content, day, outletId, skuId: sku.id, contracts: exclusives }) : null
        return exclusive && exclusive !== c.id ? [] : [{ companyId: c.id, outletId, skuId: sku.id, wholesalePriceVnd: quote(c, sku, outletId, day) }]
      }))
    })
    // shortcut: persisted sales carry no shelf value; the reorder seam only validates it.
    const recentSales: ShelfSale[] = history.filter(s => s.day > day - 7 && !ownedOutlets.some(outlet => outlet.id === s.outletId)).map(s => ({ ...s, clusterId: outletsById.get(s.outletId)!.clusterId, shelfValueVnd: 0 }))
    const reorderContent = { ...content, outlets: content.outlets.map(outlet => ({ ...outlet, creditLimitVnd: Math.max(0, outlet.creditLimitVnd - (creditUsed.get(outlet.id) ?? 0)) })) }
    const reorderMultiplierBps = traceReorderMultipliers(state.riskState, state.round, content)
    const requests = model.outletReorderDay({ day, content: reorderContent, shelves: shelves().filter(s => s.supplierCompanyId !== 'local'), recentSales, openOrders: state.gtOrders, offers, rng, priceMath: config.priceMath,
      ...(modelId === 'logit-v3r' ? { outletStockHistory: state.outletStockHistory } : {}),
      ...(reorderMultiplierBps ? { reorderMultiplierBps } : {}),
    })
    const credit = state.dmsState && requests.length ? createDmsCreditBook({
      contexts: state.companies.filter(company => requests.some(request => request.companyId === company.id)).map(company => ({
        ...dmsContext(company, day), creditLimits: state.financeState?.companies.find(row => row.companyId === company.id)?.creditLimits ?? null,
      })),
      receivables: state.receivables, reservedCredits: state.gtOrders.filter(order => order.remainingQty > 0).map(order => ({
        id: order.id, companyId: order.companyId, outletId: order.outletId, amountVnd: product(order.remainingQty, order.wholesalePriceVnd),
      })),
    }) : undefined
    for (const request of requests) {
      const outlet = outletsById.get(request.outletId)!
      let qty = request.qty
      if (operatingBases && recentSales.some(sale => sale.qty > 0 && sale.supplierCompanyId === request.companyId
        && sale.outletId === request.outletId && sale.skuId === request.skuId)) {
        const retentionBps = content.tech ? platformEffects(request.companyId, {
          repeatCustomers: qty, retentionBps: operatingBases.repeatOrderRetentionBps,
        }).retentionBps : operatingBases.repeatOrderRetentionBps
        // Retain only allocated repeat-order packs; never inflate demand, reallocate losses or reduce first trials.
        qty = mulDivFloor(qty, retentionBps, 10_000)
      }
      if (credit) {
        const headroom = credit.headroom(request.companyId, outlet.id)
        if (request.wholesalePriceVnd) qty = Math.min(qty, Math.floor(headroom / request.wholesalePriceVnd))
      }
      if (qty) {
        const orderId = id('gt')
        credit?.reserve({ id: orderId, companyId: request.companyId, outletId: outlet.id, amountVnd: product(qty, request.wholesalePriceVnd) })
        state.gtOrders.push({ ...request, qty, id: orderId, remainingQty: qty, orderedDay: day, deliveryDay: day + 1, receivableDays: outlet.receivableDays })
      }
    }
    for (const ar of state.receivables.filter(r => r.dueDay <= day && r.outstandingVnd)) {
      const company = companies.get(ar.companyId)!, amount = ar.outstandingVnd
      company.cash = checked(company.cash + amount); ar.outstandingVnd = 0; post(weekday, collect(company.id, amount), 'Thu công nợ GT')
      const data = reportData.get(company.id)
      if (data) data.cashCollected = checked(data.cashCollected + amount)
    }
    // Unpaid wages (supplierId 'wages') are settled before supplier invoices.
    for (const ap of state.payables.filter(p => p.dueDay <= day && p.outstandingVnd).sort((a, b) => +(b.supplierId === 'wages') - +(a.supplierId === 'wages'))) {
      const company = companies.get(ap.companyId)!, amount = Math.min(company.cash, ap.outstandingVnd)
      company.cash -= amount; ap.outstandingVnd -= amount; post(weekday, paySupplier(company.id, amount), 'Trả nhà cung cấp')
      const slice = ap.supplierId === TECH_UPKEEP_SUPPLIER && amount ? tech.get(ap.companyId) : undefined
      // A sold SKU leaves its payable behind (inventory.ts); only a still-owned arrear is settled in the tech slice.
      if (techCtx && slice?.products.some(row => row.arrears.some(arrear => arrear.payableId === ap.purchaseOrderId))) {
        tech.set(ap.companyId, settleTechArrear({ company: slice, content: techCtx.content, durationWeeks: techCtx.durationWeeks, payableId: ap.purchaseOrderId, paidVnd: amount }))
      }
    }
    for (const company of state.companies) {
      if (company.regionId) observe(company.id, company.regionId, 'warehouse', warehouseUsed.get(company.id) ?? 0)
      for (const outletId of salesUsed.get(company.id) ?? []) {
        const regionId = content.clusters.find(cluster => cluster.id === outletsById.get(outletId)!.clusterId)!.regionId
        observe(company.id, regionId, 'sales', 1)
      }
    }
    if (config.stateRules === 'v2') {
      state.receivables = state.receivables.filter(ar => ar.outstandingVnd > 0)
      state.payables = state.payables.filter(ap => ap.outstandingVnd > 0)
    }
  }
  if (operatingBases?.weeklyWarehouseTheftBps) for (const company of state.companies) {
    const day = firstDay + 6
    const eligible = (lot: InventoryLot) => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id
      && lot.location.kind === 'WAREHOUSE' && lot.receivedDay <= day && lot.expiryDay >= day
    const stock = state.inventoryLots.filter(eligible).reduce((sum, lot) => checked(sum + lot.qty), 0)
    const base = pickFefo(state.inventoryLots, eligible, mulDivFloor(stock, operatingBases.weeklyWarehouseTheftBps, 10_000)).picks
    const theftLossVnd = base.reduce((sum, pick) => checked(sum + pick.costVnd), 0)
    let budget = content.tech ? platformEffects(company.id, { theftLossVnd }).theftLossVnd : theftLossVnd
    for (const pick of base) {
      const lot = state.inventoryLots.find(lot => lot.id === pick.lotId)!
      // Whole packs must fit the reduced loss budget, including a fully consumed lot's cost remainder.
      const qty = pick.costVnd <= budget ? pick.qty : Math.min(pick.qty - 1,
        lot.unitCostVnd ? Math.floor(budget / lot.unitCostVnd) : pick.qty - 1)
      if (!qty) break
      const cost = checked(product(qty, lot.unitCostVnd) + (qty === lot.qty ? lot.costRemainderVnd : 0))
      stockLoss(company.id, lot.id, qty, day, 'tech.theft.loss')
      budget -= cost
      if (qty < pick.qty) break
    }
  }
  for (const company of state.companies) {
    const hrms = state.hrmsState?.companies.find(row => row.companyId === company.id)
    let paid: number, unpaid: number
    if (hrms?.advanced) {
      const context = hrmsContext(state, company, content, activeStars(company.id, 'hrms'), operations)
      const settlement = settleHrmsWeek({ ...context, week: state.round, reservedCashVnd: 0,
        observations: context.operatingRegionIds.flatMap(regionId => content.roles.map(({ role }) => ({ regionId, role,
          completedUnits: completedWork.get(`${company.id}:${regionId}:${role}`) ?? 0 }))) })
      Object.assign(hrms, settlement.state)
      Object.assign(company, hrmsCompany(company, hrms, settlement.cashVnd))
      state.payables.push(...settlement.payables)
      for (const item of settlement.entries) post(7, { companyId: company.id, lines: item.lines }, item.cause)
      paid = settlement.chargedVnd; unpaid = settlement.unpaidPayrollVnd
    } else {
      const due = company.workforce.filter(g => g.effectiveDay <= firstDay + 6).reduce((s, g) => checked(s + product(g.headcount, g.weeklyWageVnd)), 0)
      const result = expense(company, 'wages', due, 7, firstDay + 7, 'Trả lương tuần')
      paid = result.paid; unpaid = result.unpaid
    }
    if (state.dmsState) saveDms(company.id, reconcileDmsEntitlements(dmsContext(company, firstDay + 6)))
    const region = content.regions.find(r => r.id === company.regionId)
    if (region) expense(company, 'rent', region.weeklyRentVnd, 7, firstDay + 7, 'Tiền thuê kho tuần')
    const data = reportData.get(company.id)
    if (data) { data.wages = paid; data.wageShortfall = unpaid }
    // M1 has no erp.auto_po entitlement; retain saved rules without executing them.
  }
  if (state.financeState) for (const row of state.financeState.companies) row.supplierCredits = row.supplierCredits.filter(credit => state.purchaseOrders.some(po => po.id === credit.purchaseOrderId && po.companyId === row.companyId))
  state.inventoryLots = state.inventoryLots.filter(l => l.qty > 0)
  state.recentSales = history.filter(s => s.day >= firstDay)
  state.marketCarry = carry
  if (memory) state.marketMemory = memory
  if (state.techState) {
    state.techState = { ...state.techState, companies: state.techState.companies.map(row => tech.get(row.companyId)!) }
    // A sold-out tech_asset can return to 0; drop zero Beta accounts so persisted (parsed) and live states hash alike.
    state.ledgerBalances = state.ledgerBalances.map(row => LedgerBalancesSchema.parse(row))
  }
  if (historyStockouts) {
    state.companyHistory ??= {}
    for (const company of state.companies) {
      const packsSold = [...totals.entries()].filter(([key]) => key.startsWith(`${company.id}|`)).reduce((sum, [, value]) => checked(sum + value.sold), 0)
      const revenueVnd = ledger.filter(item => item.companyId === company.id).flatMap(item => item.lines)
        .filter(line => line.account === 'revenue').reduce((sum, line) => checked(sum + line.credit - (content.channels ? 0 : line.debit)), 0)
      // NPC beliefs read at most 12 weeks; long DWH history belongs in researchState, not hot state.
      const previous = Object.hasOwn(state.companyHistory, company.id) ? state.companyHistory[company.id] : []
      state.companyHistory[company.id] = [...previous, {
        round: state.round, priceIndexBps: company.policies.priceIndexBps, packsSold, revenueVnd,
        stockoutDays: historyStockouts.get(company.id)!.size,
      }].slice(-12)
    }
  }
  const soldValue = (id: string) => [...totals.entries()].filter(([k]) => k.startsWith(`${id}|`)).reduce((s, [, v]) => checked(s + v.value), 0)
  // Share is per category x region: only sellers of the same category in the same region compete.
  const share = (id: string) => {
    const me = state.companies.find(c => c.id === id)!
    if (!me.regionId || !me.categoryId) return null
    if (state.sectorState) {
      const value = (seller?: string) => [...totals.entries()].filter(([key]) => {
        const [owner, clusterId, skuId] = key.split('|')
        return (!seller || owner === seller) && skus.get(skuId)!.categoryId === me.categoryId
          && content.clusters.some(row => row.id === clusterId && row.regionId === me.regionId)
      }).reduce((sum, [, row]) => checked(sum + row.value), 0)
      const total = value()
      return total ? mulDivFloor(value(id), 10000, total) : null
    }
    const localValue = [...totals.entries()].filter(([key]) => {
      const [seller, clusterId, skuId] = key.split('|')
      return seller === 'local' && content.clusters.some(c => c.id === clusterId && c.regionId === me.regionId) && content.skus.some(s => s.id === skuId && s.categoryId === me.categoryId)
    }).reduce((sum, [, t]) => checked(sum + t.value), 0)
    const total = state.companies.filter(c => c.regionId === me.regionId && c.categoryId === me.categoryId).reduce((s, c) => checked(s + soldValue(c.id)), localValue)
    return total ? mulDivFloor(soldValue(id), 10000, total) : null
  }
  memo.clear()
  state.publicSignals = state.companies.map(c => ({ companyId: c.id, name: c.name, regionId: c.regionId, categoryId: c.categoryId, observedPrices: content.skus.filter(s => s.categoryId === c.categoryId).map(s => ({ skuId: s.id, priceVnd: quote(c, s, c.partnerOutletIds[0], firstDay + 6) })), marketShareBps: share(c.id), activeOutletCount: c.partnerOutletIds.length }))
  const lines = (companyId: string) => ledger.filter(e => e.companyId === companyId).flatMap(e => e.lines)
  const profitOf = (companyId: string) => {
    const profit = lines(companyId).reduce((s, l) => PROFIT_ACCOUNTS.includes(l.account) ? s + l.credit - l.debit : s, 0)
    if (!Number.isSafeInteger(profit)) throw new RangeError('Profit overflow')
    return profit
  }
  if (content.research && state.researchState) {
    state.researchState = { ...state.researchState, throughRound: state.round,
      companies: state.researchState.companies.map(research => {
        const company = companies.get(research.companyId)!
        const own = lines(company.id)
        const expense = (account: string) => signed(own.filter(line => line.account === account).reduce((sum, line) => sum + line.debit - line.credit, 0))
        const netRevenue = -expense('revenue')
        const balances = state.ledgerBalances.find(row => row.companyId === company.id)!.balances
        return collectOwnResearchReport(research, { companyId: company.id, round: state.round,
          sectors: state.sectorState ? content.categories.flatMap(category => {
            const accounting = sectorAccounting.get(`${company.id}|${category.id}`)
            const packsSold = [...totals.entries()].filter(([key]) => key.startsWith(`${company.id}|`)
              && skus.get(key.split('|')[2])!.categoryId === category.id).reduce((sum, [, total]) => checked(sum + total.sold), 0)
            return accounting || packsSold ? [{ categoryId: category.id, packsSold, revenueVnd: accounting?.revenueVnd ?? 0,
              contributionVnd: accounting?.contributionVnd ?? 0 }] : []
          }) : company.categoryId ? [{ categoryId: company.categoryId,
            packsSold: [...totals.entries()].filter(([key]) => key.startsWith(`${company.id}|`)).reduce((sum, [, total]) => checked(sum + total.sold), 0),
            revenueVnd: own.filter(line => line.account === 'revenue').reduce((sum, line) => checked(sum + line.credit), 0), contributionVnd: signed(netRevenue - expense('cogs')) }] : [],
          cashVnd: company.cash, inventoryCostVnd: checked(balances.inventory), receivablesVnd: checked(balances.receivable),
          payablesVnd: checked(-balances.payable), wagesVnd: checked(expense('wages')), profitVnd: profitOf(company.id),
        }, activeStars(company.id, 'dwh'))
      }) }
  }
  if (state.riskState) RiskMatchStateSchema.parse(state.riskState)
  if (state.channelsState || state.financeState || state.riskState) state.ledgerBalances = state.ledgerBalances.map(row => LedgerBalancesSchema.parse(row))
  state.version = checked(state.version + 1); state.phase = state.round === config.weeks ? 'FINISHED' : 'REPORT'; state.phaseDeadline = null
  // Frozen content switches scoring on; inputs come from this week's ledger, seats and totals only.
  let week: ScoringWeek | undefined, finalResult: FinalRankedResult | undefined
  if (content.scoringV2 && !content.scoringTargets) throw new Error('Scoring v2 requires scoring targets')
  if (content.scoringTargets) {
    const balance = (companyId: string, account: 'tech_asset' | 'fixed_asset' | 'loan') => state.ledgerBalances.find(b => b.companyId === companyId)?.balances[account] ?? 0
    const previous = state.scoring
    week = { round: state.round, totalMarketSellOutVnd: [...totals.values()].reduce((s, t) => checked(s + t.value), 0),
      companies: state.companies.map(company => {
        const own = lines(company.id), entries = ledger.filter(e => e.companyId === company.id
          && !e.lines.some(l => ['loan', 'interest', 'tech_asset', 'fixed_asset'].includes(l.account)))
        if (content.scoringV2 && (!company.regionId || !company.categoryId)) throw new Error(`Missing scoring v2 seat for ${company.id}`)
        return { companyId: company.id, shelfValueSold: soldValue(company.id), netProfitVnd: profitOf(company.id),
          ...(content.scoringV2 ? { regionId: company.regionId!, categoryId: company.categoryId! } : {}),
          mandatoryOpexVnd: own.filter(l => MANDATORY_OPEX_ACCOUNTS.includes(l.account)).reduce((s, l) => checked(s + l.debit),
            checked((fixedChannelOpex.get(company.id) ?? 0) + (mandatoryTechUpkeep.get(company.id) ?? 0))),
          operatingCashFlowVnd: signed(entries.flatMap(e => e.lines).filter(l => l.account === 'cash').reduce((s, l) => s + l.debit - l.credit, 0)),
          debtServiceDueVnd: debtServiceDue.get(company.id) ?? 0 }
      }) }
    state.scoring = {
      companies: state.companies.map(company => ({ companyId: company.id,
        technologyInvestmentVnd: Math.max(0, balance(company.id, 'tech_asset')), otherAssetsVnd: Math.max(0, balance(company.id, 'fixed_asset')),
        otherLiabilitiesVnd: Math.max(0, -balance(company.id, 'loan')),
        // GDD §4.4: insolvent after two rounds of unpaid obligations (a payable due by last round is still open); the verdict sticks.
        insolvent: (previous?.companies.find(row => row.companyId === company.id)?.insolvent ?? false)
          || state.payables.some(p => p.companyId === company.id && p.outstandingVnd > 0 && p.dueDay < firstDay)
          || (state.financeState?.companies.find(row => row.companyId === company.id)?.loans.some(loan => loan.dueDay < firstDay
            && loan.outstandingPrincipalVnd + loan.outstandingInterestVnd > 0) ?? false) })),
      weeks: [...previous?.weeks ?? [], week],
    }
    if (state.phase === 'FINISHED') finalResult = { round: state.round, rankings: scoreFinalMatch({ state, targets: content.scoringTargets,
      companies: state.scoring.companies, weeks: state.scoring.weeks,
      ...(content.scoringV2 ? { scoringV2: content.scoringV2, startingCashVnd: content.startingCashVnd } : {}) }) }
  }
  if (content.channels) for (const [companyId, data] of reportData) {
    const own = ledger.filter(item => item.companyId === companyId)
    // Reports expose gross receipts; returns remain signed expenses/revenue reversals in profit.
    data.revenue = own.flatMap(item => item.lines).filter(line => line.account === 'revenue').reduce((sum, line) => checked(sum + line.credit), 0)
    data.cashCollected = own.filter(item => item.lines.some(line => line.account === 'receivable' && line.credit > 0)
      || item.lines.some(line => line.account === 'revenue' && line.credit > 0))
      .flatMap(item => item.lines).filter(line => line.account === 'cash').reduce((sum, line) => checked(sum + line.debit), 0)
  }
  const buildReport = (companyId: string): WeeklyReport => {
    const company = companies.get(companyId)!
    const { revenue, cashCollected, wages, wageShortfall, activity } = reportData.get(companyId)!
    const clusterSku = [...totals.entries()].filter(([key]) => key.startsWith(`${companyId}|`)).map(([key, t]) => {
      const [, clusterId, skuId] = key.split('|')
      const d = demandRow(clusterId, skuId), totalDemand = checked(d.sold + d.lost)
      return { clusterId, skuId, demandServedBps: totalDemand ? mulDivFloor(d.sold, 10000, totalDemand) : null, delivered: t.delivered, shelfSold: t.sold, warehouseStock: state.inventoryLots.filter(l => l.location.kind === 'WAREHOUSE' && l.location.companyId === companyId && l.skuId === skuId).reduce((s, l) => checked(s + l.qty), 0), shelfStock: state.inventoryLots.filter(l => l.location.kind === 'SHELF' && l.supplierCompanyId === companyId && l.skuId === skuId && content.outlets.some(o => o.id === (l.location.kind === 'SHELF' ? l.location.outletId : '') && o.clusterId === clusterId)).reduce((s, l) => checked(s + l.qty), 0), stockoutDays: t.stockout }
    })
    const ownedLots = state.channelsState?.companies.find(row => row.companyId === companyId)?.ownedShelfLots ?? []
    for (const lot of ownedLots) {
      const site = content.channels?.retailSites.find(row => row.id === lot.location.siteId)
      const reportRow = clusterSku.find(row => row.clusterId === site?.clusterId && row.skuId === lot.skuId)
      if (reportRow) reportRow.shelfStock = checked(reportRow.shelfStock + lot.qty)
    }
    const stock = checked(state.inventoryLots.filter(l => l.location.kind === 'WAREHOUSE' ? l.location.companyId === companyId : l.supplierCompanyId === companyId).reduce((s, l) => checked(s + l.qty), 0)
      + ownedLots.reduce((sum, lot) => checked(sum + lot.qty), 0))
    const sold = clusterSku.reduce((s, row) => checked(s + row.shelfSold), 0)
    const stockDays = sold ? Math.min(999, mulDivFloor(stock, 7, sold)) : null
    const profit = profitOf(companyId)
    const mine = week?.companies.find(row => row.companyId === companyId)
    // GT alerts require real outlet ids; online settlements have their own order schedule, not a GT outlet.
    const alertState = state.channelsState ? { ...state, receivables: state.receivables.filter(row => outletsById.has(row.outletId)) } : state
    const alerts = [...(exclusiveRejections.get(companyId) ?? []), ...buildAlerts({ state: alertState, content, companyId, day: firstDay + 6, clusterSku, activity: [...activity.values()], wageShortfall, marketEvents: activeNews })]
    const sector = sectorOf(companyId)
    const project = sector?.activeProject
    // Status only while switching or in the week it completes: idle weeks must not use the 8 news slots.
    const sectorNews: WeeklyReport['marketNews'] = sector && (project || (sector.lastCompletedDay ?? -1) >= firstDay - 1) ? [{ kind: 'EVENT', id: `sector_status_${companyId}_w${state.round}`,
      name: 'Chuyển ngành', text: project
        ? `Đang chuẩn bị ${project.fromCategoryId} → ${project.toCategoryId}; sớm nhất ngày ${project.readyDay}; đã trả ${project.chargedFeeVnd} VND. Hàng cũ và nghĩa vụ đã ký tiếp tục.`
        : `Ngành hiện tại ${sector.currentCategoryId}; ${sector.lastCompletedDay === null ? 'chưa chuyển ngành' : `hoàn tất ngày ${sector.lastCompletedDay}`}.`,
      regionIds: company.regionId ? [company.regionId] : [], categoryIds: [sector.currentCategoryId, ...(project ? [project.toCategoryId] : [])],
      weeksLeft: project ? Math.max(0, Math.ceil((project.readyDay - (firstDay + 6)) / 7)) : 0 }] : []
    if (sectorWarnings.get(companyId)?.length) sectorNews!.push({ kind: 'WARNING', id: `sector_warning_${companyId}_w${state.round}`,
      name: 'Lưu ý chuyển ngành', text: sectorWarnings.get(companyId)!.map(warning => warning === 'LATE_SWITCH'
        ? 'Thời gian còn lại có thể không đủ hoàn vốn.' : 'Tiền khả dụng thấp hơn dự toán chi hai tuần.').join(' '),
      regionIds: company.regionId ? [company.regionId] : [], categoryIds: [company.categoryId!], weeksLeft: 0 })
    const ownRisk = state.riskState?.companies.find(row => row.companyId === companyId)
    const riskNews: WeeklyReport['marketNews'] = ownRisk ? [
      ...ownRisk.incidents.filter(row => row.startedDay >= firstDay - 1).map(row => ({ kind: 'EVENT' as const, id: row.id,
        name: 'Sự cố vận hành', text: `Mất ${row.lostStockPacks} gói; chi phí hàng mất ${row.lostStockCostVnd} VND; phục hồi ${row.endsDayExclusive - row.startedDay} ngày.`,
        regionIds: 'regionId' in row.scope ? [row.scope.regionId] : [], categoryIds: company.categoryId ? [company.categoryId] : [], weeksLeft: 0 })),
      ...ownRisk.insurance.claims.filter(row => row.incurredDay >= firstDay - 1 || row.paidDay !== null && row.paidDay >= firstDay - 1).map(row => ({
        kind: 'EVENT' as const, id: row.id, name: 'Bảo hiểm tồn kho', text: `Bồi thường ${row.payoutVnd} VND: ${row.paidDay === null ? 'đang chờ' : 'đã thanh toán'}.`,
        regionIds: company.regionId ? [company.regionId] : [], categoryIds: company.categoryId ? [company.categoryId] : [], weeksLeft: 0 })),
    ] : []
    const cancelled = cancelledPos.get(companyId)
    if (cancelled) alerts.unshift({ kind: 'CAPACITY', skuId: cancelled.skuId,
      clusterId: content.clusters.find(cluster => cluster.regionId === company.regionId)!.id,
      message: `Đã hủy ${cancelled.count} đơn nhập hàng: kho vẫn thiếu chỗ sau 7 ngày quá ETA; chưa thanh toán` })
    return { matchId: state.matchId, companyId, round: state.round, kpi: { cash: company.cash, profitLastWeek: profit, marketShareBps: share(companyId), stockDays }, alerts: alerts.slice(0, 3), marketNews: ownRisk || sector ? [...marketNews, ...riskNews, ...sectorNews] : marketNews, clusterSku, revenue, shelfValueSold: soldValue(companyId), cashCollected, receivablesOpen: state.receivables.filter(r => r.companyId === companyId).reduce((s, r) => checked(s + r.outstandingVnd), 0), wages, competitors: state.publicSignals.filter(s => s.companyId !== companyId),
      ...(mine ? { scoring: { netProfitVnd: mine.netProfitVnd, mandatoryOpexVnd: mine.mandatoryOpexVnd, operatingCashFlowVnd: mine.operatingCashFlowVnd,
        debtServiceDueVnd: mine.debtServiceDueVnd, totalMarketSellOutVnd: week!.totalMarketSellOutVnd } } : {}),
      ...(ownerTelemetry ? { ownStockoutDays: ownStockouts!.get(companyId)!.size } : {}),
      ...(openingGtDay1.has(companyId) ? { openingGtDay1: openingGtDay1.get(companyId)! } : {}),
      ...(state.channelsState ? { channelRevenue: channelRevenue.get(companyId)! } : {}),
      ...(finalResult ? { finalResult } : {}) }
  }
  if (state.riskState) for (const warning of RiskWarningSchema.array().parse(operations?.risk?.warnings ?? [])) {
    if (!state.riskState.settings.hazardsEnabled || state.riskState.settings.peace
      || warning.issuedRound !== state.round || warning.forRound > config.weeks) continue
    if (!content.regions.some(row => row.id === warning.regionId)) throw new Error('Unknown risk warning region')
    marketNews.push({ kind: 'WARNING', id: `risk_warning_${warning.regionId}_${warning.issuedRound}`,
      name: 'Cảnh báo thời tiết', text: `Rủi ro tuần tới: ${warning.band}.`, regionIds: [warning.regionId], categoryIds: [], weeksLeft: 1 })
  }
  if (state.riskState) for (const [index, notice] of traceNotices(state.riskState, state.round)
    .filter(row => row.round === state.round).entries()) {
    const attacker = companies.get(notice.attackerCompanyId)!
    marketNews.push({ kind: 'EVENT', id: `risk_trace_w${state.round}_${index}`,
      name: 'Truy vết thẻ đối kháng', text: `${attacker.name} bị truy vết sử dụng thẻ đối kháng và chịu phạt vào quỹ hệ thống.`,
      regionIds: [], categoryIds: [], weeksLeft: 0 })
  }
  const reports = players.map(company => buildReport(company.id))
  return { state, report: reports[0], reports, ledger, stateHash: hash(state), hazardSkips }
}

export const resolveWeek = makeResolveWeek(marketModels)
