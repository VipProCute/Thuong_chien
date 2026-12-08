import {
  ChannelCommandSchemas, CommandSchema, CompanyChannelStateSchema, CompanyFinanceStateSchema, CompanySchema, FinanceContentSchema,
  IdSchema, LedgerEntrySchema, MoneyVndSchema, QtySchema, RoundSchema, type Command, type Company, type CompanyFinanceState, type Content,
  type ChannelCommand, type CompanyChannelState, type FinanceCommand, type LedgerEntry, type MatchConfig, type MatchState, type PurchaseOrder, type TechEffect, type ValidateCommands,
} from '@tc/contracts'
import { eventSchedule, modifiersFor } from './events/index.ts'
import { canPlaceSectorPurchaseOrder, lockSectorSwitch, sectorLockInput, type SectorRoundTerms } from './sector.ts'
import { getDisruptionCardRejection, type DisruptionCardContext } from './risk/cards.ts'
import { counterWindowFor } from './risk/intelligence.ts'
import { getCyberCounterEffects } from './risk/defenses.ts'
import type { RiskRoundOperationsSchema } from '../../contracts/src/risk.ts'
import type { z } from 'zod'
import { chargeWeeklyPremium, setInventoryInsurance } from './risk/insurance.ts'
import { applyTechCommand, isTechCommand, techEffects } from './tech/lifecycle.ts'
import { reducedTechCost } from './tech/equipment.ts'
import { accrueErpLoanInterest, allocateErpAutoBudget, borrowErpLoan, buyErpWarehouseAsset, erpSpendableCash, planErpPurchases, planErpSourceMix, refinanceErpLoan, repayErpLoan, resellErpWarehouseAsset, reserveErpBudget, setErpBudgets, setErpCreditLimits, signErpSupplyContract } from './tech/erp.ts'
import { ErpStateSchema, type ErpCommandSchemas, type ErpState } from '../../contracts/src/operations.ts'
import { applyDmsCommands, requireDmsMarketContent, validateDmsCommands, type DmsInput } from './tech/dms.ts'
import { applyHrmsDraft, createHrmsState, type HrmsContext, type HrmsDraftResult } from './tech/hrms.ts'

type ErpCommand = z.infer<(typeof ErpCommandSchemas)[number]>

// Optional version-pinned host overrides; otherwise use the replayable content terms.
export type RoundOperations = {
  sector?: SectorRoundTerms
  dms?: Pick<DmsInput, 'expansionTerms' | 'campaignTerms' | 'exclusiveTerms'>
  hrms?: Pick<HrmsContext, 'staffingRules' | 'regionLimits'> & { advancedContent: NonNullable<HrmsContext['advancedContent']> }
  risk?: z.infer<typeof RiskRoundOperationsSchema>
}

export function operationsFromContent(content: Content, state?: MatchState): RoundOperations | undefined {
  if (!content.riskSetup) return content.operations
  return { ...content.operations, risk: { ...content.riskSetup.operations,
    ...(state ? { inventoryAverages: state.companies.map(company => ({ companyId: company.id, round: state.round,
      averageInventoryCostVnd: MoneyVndSchema.parse(state.ledgerBalances.find(row => row.companyId === company.id)!.balances.inventory),
    })) } : {}),
  } }
}

export function riskFixedReserve(state: MatchState, company: Company, content: Content): bigint {
  const channels = state.channelsState?.companies.find(row => row.companyId === company.id)
  const siteFees = channels?.retailSites.filter(row => row.status === 'OPEN' && row.activationWeek <= state.round)
    .reduce((sum, row) => sum + BigInt(row.weeklyFixedCashCostVnd), 0n) ?? 0n
  const onlineFees = channels?.onlineChannels.filter(row => row.status === 'OPEN' && row.activationWeek <= state.round).reduce((sum, row) => {
    const fee = content.channels?.onlineChannels.find(term => term.kind === row.kind)?.weeklyFixedVnd
    if (fee === null || fee === undefined) throw new Error('Unresolved weekly online obligation')
    return sum + BigInt(fee)
  }, 0n) ?? 0n
  const loans = state.financeState?.companies.find(row => row.companyId === company.id)?.loans.filter(row => row.dueDay <= state.round * 7)
    .reduce((sum, row) => sum + BigInt(row.outstandingPrincipalVnd) + BigInt(row.outstandingInterestVnd), 0n) ?? 0n
  return BigInt(content.regions.find(row => row.id === company.regionId)?.weeklyRentVnd ?? 0) + siteFees + onlineFees + loans
}

export function riskManualMode(state: MatchState, companyId: string, day: number): boolean {
  return state.riskState?.companies.find(row => row.companyId === companyId)?.incidents.some(row =>
    row.startedDay <= day - 1 && day - 1 < row.endsDayExclusive
    && (row.source.kind === 'CARD' && row.source.cardId === 'data_lock'
      || row.source.kind === 'CYBER' && row.source.threat === 'data_lock'
      || row.source.kind === 'HAZARD' && row.source.hazardId === 'datacenter_outage')) ?? false
}

export function applyInsuranceCommand(insurance: import('@tc/contracts').RiskCompanyState['insurance'], enabled: boolean,
  round: number, operations?: RoundOperations) {
  if (enabled && !insurance.enabled && !operations?.risk?.inventoryAverages) {
    throw new Error('Insurance enrolment requires a configured inventory averaging input')
  }
  return setInventoryInsurance(insurance, enabled, round)
}

export const isRiskCommand = (command: Command): command is import('@tc/contracts').RiskCommand =>
  command.type === 'PLAY_DISRUPTION_CARD' || command.type === 'SET_INVENTORY_INSURANCE'

/** Same previous-lock snapshot for validation and resolution; the draft can neither add nor remove counters. */
export function riskOpening(state: MatchState, config: MatchConfig, content: Content, operations?: RoundOperations): DisruptionCardContext {
  if (!content.risk || !state.riskState) throw new Error('Risk is not enabled for this match')
  const risk = structuredClone(state.riskState)
  const families = { anti_ddos: 'Anti-DDoS', waf: 'WAF', edr: 'EDR', backup_dr: 'Backup/DR', ngfw: 'NGFW', soc_siem: 'SOC/SIEM', cloud: 'Cloud' } as const
  const rows = state.companies.map(company => {
    const savedChannels = state.channelsState?.companies.find(row => row.companyId === company.id)
    const channels = savedChannels ? activateOnlineChannels(savedChannels, state.round) : undefined
    const tech = state.techState?.companies.find(row => row.companyId === company.id)
    const equipment = tech && content.tech ? techEffects({ seed: config.seed, content: content.tech,
      durationWeeks: config.weeks, business: { company, content, channels },
      research: state.researchState && content.research ? { state: state.researchState, content: content.research } : undefined }, tech) : undefined
    const own = risk.companies.find(row => row.companyId === company.id)!
    own.counterWindow = counterWindowFor(state.round, (equipment?.activeProducts ?? []).flatMap(product => {
      const family = families[product.familyId as keyof typeof families]
      return family ? [{ family, star: product.stars, activeFromRound: state.round }] : []
    }))
    const exposures: DisruptionCardContext['companies'][number]['exposures'] = []
    if (equipment?.activeProducts.some(row => content.tech!.families.find(family => family.id === row.familyId)?.kind === 'ACTIVE')) exposures.push('vendor_app')
    if (equipment?.activeProducts.some(row => row.familyId === 'dms')) exposures.push('digital_order_channel')
    if (channels?.onlineChannels.some(row => row.kind === 'D2C' && row.status === 'OPEN' && row.activationWeek <= state.round)) exposures.push('d2c_web')
    if (company.workforce.some(row => row.role === 'admin' && row.headcount > 0 && row.effectiveDay <= (state.round - 1) * 7 + 1)) exposures.push('business_endpoints', 'business_network')
    const volume = QtySchema.parse(company.workforce.filter(row => row.role === 'warehouse' && row.effectiveDay <= (state.round - 1) * 7 + 1)
      .reduce((sum, row) => sum + row.headcount, 0) * content.roles.find(row => row.role === 'warehouse')!.dailyCapacity * 7)
    const free = availableCash(state, company, state.financeState?.companies.find(row => row.companyId === company.id))
    return { companyId: company.id, openingCashVnd: company.cash, cashVnd: company.cash,
      mandatoryObligationsVnd: MoneyVndSchema.parse(Number(BigInt(company.cash) - (free > 0n ? free : 0n))),
      insolvent: (state.scoring?.companies.find(row => row.companyId === company.id)?.insolvent ?? false)
        || state.payables.some(row => row.companyId === company.id && row.outstandingVnd > 0 && row.dueDay < (state.round - 1) * 7 + 1),
      exposures, affectedWeeklyVolumePacks: { channel_jam: volume, web_break: volume, malware: volume, data_lock: volume },
      counterEffects: content.tech ? getCyberCounterEffects({ round: state.round, content: content.tech,
        counterWindow: own.counterWindow, vendorEffects: equipment?.vendors.flatMap(row => row.effects) ?? [],
        cloudCounterEffects: own.counterWindow.counters.some(row => row.family === 'Cloud') ? operations?.risk?.cloudCounterEffects ?? [] : [] }) : [] }
  })
  return { round: state.round, content: content.risk, state: risk, companies: rows }
}

/** Host samples win; content may explicitly select the opening owned-stock cost proxy. */
export function riskPremium(state: MatchState, company: Company, content: Content, headroom: bigint, operations?: RoundOperations) {
  const insurance = state.riskState!.companies.find(row => row.companyId === company.id)!.insurance
  const sample = operations?.risk?.inventoryAverages?.filter(row => row.companyId === company.id && row.round === state.round) ?? []
  if (insurance.enabled && insurance.coveredRound !== null && insurance.coveredRound < state.round && sample.length !== 1) {
    throw new Error('Insurance requires one authoritative weekly inventory average')
  }
  const averageInventoryCostVnd = sample[0]?.averageInventoryCostVnd ?? 0
  return chargeWeeklyPremium({ content: content.risk!, round: state.round, insurance,
    averageInventoryCostVnd,
    headroomVnd: MoneyVndSchema.parse(Number(headroom > 0n ? headroom : 0n)) })
}

export const isDmsCommand = (command: Command): command is import('@tc/contracts').DmsCommand =>
  command.type === 'SET_PRICE' || command.type === 'EXPAND_OUTLETS'
  || ['SET_SALES_ASSIGNMENT', 'SET_DISCOUNT', 'SET_REGION_PRICE', 'SET_TARGET_SEGMENT', 'SET_SEGMENT_PRICE',
    'SET_DMS_AUTO_PRICE', 'SET_COMPETITOR_RULE', 'SET_DMS_AUTO_EXPAND', 'SIGN_DMS_EXCLUSIVE',
    'SET_DMS_CREDIT_POLICY', 'RUN_PROMOTION', 'RUN_MARKETING'].includes(command.type)
export const isHrmsCommand = (command: Command): command is import('@tc/contracts').HrmsCommand =>
  ['HIRE', 'LAYOFF', 'SET_WAGE', 'TRANSFER_STAFF', 'HIRE_EXPERT', 'TRAIN_STAFF', 'APPOINT_MANAGER', 'SET_KPI',
    'SET_RETENTION', 'HIRE_EXECUTIVE', 'SET_HRMS_BUDGET', 'SET_AUTO_HIRE', 'SET_AUTO_ALLOCATION', 'SET_HRMS_DELEGATION'].includes(command.type)

export function hrmsContext(state: MatchState, company: Company, content: Content,
  activeHrmsStars: HrmsContext['activeHrmsStars'], operations?: RoundOperations): HrmsContext {
  operations ??= operationsFromContent(content, state)
  if (!operations?.hrms) throw new Error('Authoritative HRMS staffing rules are not configured')
  const regionIds = new Set([company.regionId!, ...content.clusters.filter(cluster => content.outlets.some(outlet =>
    outlet.clusterId === cluster.id && company.partnerOutletIds.includes(outlet.id))).map(cluster => cluster.regionId),
  ...(state.channelsState?.companies.find(row => row.companyId === company.id)?.retailSites.filter(row => row.status !== 'CLOSED')
    .flatMap(row => content.channels?.retailSites.find(site => site.id === row.siteId)?.regionId ?? []) ?? [])])
  return { company, state: state.hrmsState?.companies.find(row => row.companyId === company.id) ?? createHrmsState(company),
    regions: content.regions, roles: content.roles, operatingRegionIds: [...regionIds].sort(), activeHrmsStars, ...operations.hrms,
    regionLimits: operations.hrms.regionLimits.filter(row => regionIds.has(row.regionId)) }
}

export function hrmsCompany(company: Company, state: HrmsContext['state'], cash = company.cash): Company {
  return CompanySchema.parse({ ...company, cash, workforce: state.groups.map(({ role, headcount, weeklyWageVnd, effectiveDay }) =>
    ({ role, headcount, weeklyWageVnd, effectiveDay })) })
}

export function hrmsLockEntries(companyId: string, week: number, result: HrmsDraftResult): LedgerEntry[] {
  return result.entries ?? (result.chargedVnd ? [{ companyId, txId: `hrms_lock_${companyId}_w${week}`, week, day: 1, cause: 'hrms.lock',
    lines: [{ account: 'hiring', debit: result.hiringVnd, credit: 0 }, { account: 'logistics', debit: result.transferVnd, credit: 0 },
      { account: 'severance', debit: result.severanceVnd, credit: 0 }, { account: 'cash', debit: 0, credit: result.chargedVnd }]
      .filter(line => line.debit || line.credit) as LedgerEntry['lines'] }] : [])
}
import { activateOnlineChannels, activateOnlineChannelsValidated, closeOnlineChannel, closeOnlineChannelValidated, openOnlineChannel, openOnlineChannelValidated } from './channels/online.ts'
import { activateSites, closeSite, closeSiteValidated, resolveSiteOpenings, resolveSiteOpeningsValidated } from './channels/sites.ts'

export function siteOpeningGate(content: Content, company: Company, channels: CompanyChannelState, siteId: string,
  week: number, activeStars: { DMS: number | null; ERP: number | null; TMS: number | null }, cashVnd: bigint) {
  const site = content.channels?.retailSites.find(row => row.id === siteId)
  if (site?.staffRequired === undefined) throw new Error('Site staffing requirements are not defined in content')
  const committed = channels.retailSites.filter(row => row.status !== 'CLOSED').reduce((sum, row) => {
    const required = content.channels!.retailSites.find(site => site.id === row.siteId)?.staffRequired
    if (required === undefined) throw new Error('Signed site staffing requirements are not defined in content')
    return QtySchema.parse(sum + required)
  }, 0)
  const sales = company.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= (week - 1) * 7 + 1)
    .reduce((sum, row) => QtySchema.parse(sum + row.headcount), 0)
  return { companyId: company.id, activeStars, cashVnd: MoneyVndSchema.parse(Number(cashVnd > 0n ? cashVnd : 0n)),
    staffAvailable: Math.max(0, sales - committed), staffRequired: site.staffRequired,
    requiredHandling: content.categories.filter(row => row.id === company.categoryId).map(row => row.storage) }
}

export const isFinanceCommand = (command: Command): command is FinanceCommand =>
  command.type === 'BORROW_LOAN' || command.type === 'REPAY_LOAN' || command.type === 'SET_CREDIT_LIMITS' || command.type === 'PLACE_CREDIT_PO'
const channelTypes = new Set<string>(ChannelCommandSchemas.map(schema => schema.shape.type.value))
export const isChannelCommand = (command: Command): command is ChannelCommand => channelTypes.has(command.type)

type ChannelCommandInput = {
  channels?: CompanyChannelState; company: Company; command: ChannelCommand; content: Content; week: number;
  activeStars: { DMS: number | null; CRM: number | null; ERP: number | null; TMS: number | null }; cashVnd: bigint
  sitesState?: MatchState['channelsState']; seed?: number
}
const channelTransitions = { resolveSiteOpenings, closeSite, openOnlineChannel, closeOnlineChannel }
const validatedChannelTransitions = {
  resolveSiteOpenings: resolveSiteOpeningsValidated, closeSite: closeSiteValidated,
  openOnlineChannel: openOnlineChannelValidated, closeOnlineChannel: closeOnlineChannelValidated,
}

/** Shared draft transition; site bids project a win to reserve cash and staff until the lock's contest. */
export function applyChannelCommand(input: ChannelCommandInput) {
  const command = CommandSchema.parse(input.command)
  if (!isChannelCommand(command) || !input.content.channels || !input.channels) throw new Error('Channels are not enabled')
  const channels = CompanyChannelStateSchema.parse(input.channels)
  const result = channelCommand({ ...input, command, channels }, channelTransitions)
  return { ...result, channels: CompanyChannelStateSchema.parse(result.channels) }
}

/** Internal draft transition for parsed commands and engine-owned content/channel state. */
export function applyChannelCommandValidated(input: ChannelCommandInput) {
  return channelCommand(input, validatedChannelTransitions)
}

function channelCommand(input: ChannelCommandInput, transitions: typeof channelTransitions): { channels: CompanyChannelState; entries: LedgerEntry[]; cashDeltaVnd: number } {
  const command = input.command
  if (!isChannelCommand(command) || !input.content.channels || !input.channels) throw new Error('Channels are not enabled')
  let channels = input.channels
  if (channels.companyId !== input.company.id) throw new Error('Channel state belongs to another company')
  let entries: LedgerEntry[] = []
  switch (command.type) {
    case 'OPEN_RETAIL_SITE': {
      const gate = siteOpeningGate(input.content, input.company, channels, command.siteId, input.week,
        { DMS: input.activeStars.DMS, ERP: input.activeStars.ERP, TMS: input.activeStars.TMS }, input.cashVnd)
      const opened = transitions.resolveSiteOpenings({ seed: input.seed ?? 0, week: input.week, rules: input.content.channels.openingRules,
        sites: input.content.channels.retailSites, openRegionIds: input.content.regions.filter(row => row.open).map(row => row.id),
        state: { companies: [...(input.sitesState?.companies ?? []).filter(row => row.companyId !== channels.companyId), channels] },
        companies: [gate], bids: [{ companyId: channels.companyId, siteId: command.siteId, maxWeeklyRentVnd: command.maxWeeklyRentVnd }] })
      if (!opened.signed.length) throw new Error(`Site opening rejected: ${opened.rejected[0]?.reason}`)
      channels = opened.state.companies.find(row => row.companyId === channels.companyId)!
      entries = opened.entries; break
    }
    case 'CLOSE_RETAIL_SITE': {
      const closed = transitions.closeSite({ companies: [channels] }, input.company.id, command.siteId, input.week)
      channels = closed.state.companies[0]!; entries = closed.entries; break
    }
    case 'OPEN_ONLINE_CHANNEL': {
      const opened = transitions.openOnlineChannel({ channels, channelContent: input.content.channels.onlineChannels,
        kind: command.kind, week: input.week, activeStars: { DMS: input.activeStars.DMS, CRM: input.activeStars.CRM },
        cashVnd: Number(input.cashVnd > 0n ? input.cashVnd : 0n) })
      if (!opened.ok) throw new Error(`Online opening rejected: ${opened.reason}`)
      channels = opened.channels; entries = opened.entries; break
    }
    case 'CLOSE_ONLINE_CHANNEL': channels = transitions.closeOnlineChannel(channels, command.kind, input.week); break
    case 'SET_CHANNEL_MIX': {
      if (!input.content.skus.some(sku => sku.id === command.skuId && sku.categoryId === input.company.categoryId)) throw new Error('SKU does not belong to the company sector')
      for (const kind of ['MARKETPLACE', 'D2C'] as const) {
        if (!(kind === 'MARKETPLACE' ? command.marketplaceBps : command.d2cBps)) continue
        const terms = input.content.channels.onlineChannels.find(row => row.kind === kind)!
        if (terms.weeklyFixedVnd === null || Object.values(terms.fulfilment).some(value => value === null)) {
          throw new Error('Online fulfilment content is unresolved')
        }
      }
      const mix = { skuId: command.skuId, gtBps: command.gtBps, ownedStoreBps: command.ownedStoreBps,
        marketplaceBps: command.marketplaceBps, d2cBps: command.d2cBps }
      channels = { ...channels, channelMix: [...channels.channelMix.filter(row => row.skuId !== mix.skuId), mix] }; break
    }
    case 'SET_ONLINE_PRICE': {
      if (!input.content.skus.some(sku => sku.id === command.skuId && sku.categoryId === input.company.categoryId)
        || !input.content.channels.onlineSkuEligibility.some(row => row.skuId === command.skuId && row.onlineAllowed)) throw new Error('Online-ineligible SKU')
      if (!channels.onlineChannels.some(row => row.kind === command.kind && row.status !== 'CLOSED')) throw new Error('Online channel is not open')
      const price = { skuId: command.skuId, kind: command.kind, priceVnd: command.priceVnd }
      channels = { ...channels, onlinePrices: [...channels.onlinePrices.filter(row => row.skuId !== price.skuId || row.kind !== price.kind), price] }; break
    }
  }
  const cashDeltaVnd = entries.flatMap(entry => entry.lines).filter(line => line.account === 'cash').reduce((sum, line) => sum + line.debit - line.credit, 0)
  if (channels.channelMix.length > 100 || channels.onlinePrices.length > 200) CompanyChannelStateSchema.parse(channels)
  return { channels, entries, cashDeltaVnd }
}
const legacyTypes = new Set<string>(CommandSchema.options.slice(0, 9).map(schema => schema.shape.type.value))

/** One lock command; cashVnd is the shared draft counter after reservations, never the company's ledger cash. */
export function applyFinanceCommand(input: {
  state: Pick<MatchState, 'purchaseOrders' | 'payables'>; company: Company; finance?: CompanyFinanceState;
  command: FinanceCommand; content: Content; activeErpStars: 1 | 2 | 3 | null;
  week: number; day: number; id: string; cashVnd: bigint; supplierCostBps?: number; supplierLeadTimeBps?: number; enforceWarehouseCapacity?: boolean
  purchaseCategoryId?: string
}): { company: Company; finance: CompanyFinanceState; purchaseOrders: PurchaseOrder[]; entries: LedgerEntry[]; reservedPurchaseCashVnd: number } {
  const command = CommandSchema.parse(input.command)
  if (!isFinanceCommand(command)) throw new Error('Expected finance command')
  const company = CompanySchema.parse(input.company)
  const finance = CompanyFinanceStateSchema.parse(input.finance ?? {
    companyId: company.id, creditLimits: null, loans: [], supplierCredits: [],
  })
  if (finance.companyId !== company.id) throw new Error('Finance state belongs to another company')
  const id = IdSchema.parse(input.id)
  const context = { week: RoundSchema.parse(input.week), day: QtySchema.min(1).max(7).parse(input.day), txId: id }
  const today = (input.week - 1) * 7 + input.day
  let nextCompany = company
  let nextFinance = finance
  let purchaseOrders = input.state.purchaseOrders
  let entries: LedgerEntry[] = []
  let reservedPurchaseCashVnd = 0
  if (command.type === 'REPAY_LOAN') {
    const loan = finance.loans.find(row => row.id === command.loanId)
    if (!loan) throw new Error('Unknown or foreign ERP loan')
    const amount = BigInt(command.principalVnd) + BigInt(command.interestVnd)
    if (amount > input.cashVnd) throw new Error('Insufficient reserved cash for ERP repayment')
    const accrued = accrueErpLoanInterest({ ...context, txId: `${id}_interest`, loan, throughDay: today })
    const paid = repayErpLoan({ ...context, company, loan: accrued.loan,
      principalVnd: command.principalVnd, interestVnd: command.interestVnd })
    nextCompany = paid.company
    nextFinance = { ...finance, loans: finance.loans.map(row => row.id === loan.id ? paid.loan : row) }
    entries = [...accrued.entries, ...paid.entries]
  } else {
    if (!input.content.finance) throw new Error('Finance content is not enabled')
    const content = FinanceContentSchema.parse(input.content.finance)
    if (command.type === 'SET_CREDIT_LIMITS') {
      nextFinance = { ...finance, creditLimits: setErpCreditLimits({ activeErpStars: input.activeErpStars,
        limits: { receivableLimitVnd: command.receivableLimitVnd, payableLimitVnd: command.payableLimitVnd } }) }
    } else if (command.type === 'BORROW_LOAN') {
      const offer = content.loanOffers.find(row => row.id === command.offerId)
      if (!offer) throw new Error('Unknown ERP loan offer')
      const borrowed = borrowErpLoan({ ...context, company, activeErpStars: input.activeErpStars, loans: finance.loans,
        maxOutstandingPrincipalVnd: offer.maxPrincipalVnd,
        terms: { id, lenderId: offer.lenderId, principalVnd: command.principalVnd, rateBpsPerPeriod: offer.rateBpsPerPeriod,
          periodDays: offer.periodDays, openedDay: today, dueDay: today + offer.termDays } })
      nextCompany = borrowed.company
      nextFinance = { ...finance, loans: borrowed.loans }
      entries = borrowed.entries
    } else {
      const sku = input.content.skus.find(row => row.id === command.skuId && row.categoryId === (input.purchaseCategoryId ?? company.categoryId))
      if (!sku) throw new Error('SKU does not belong to the company sector')
      const term = content.supplierCreditTerms.find(row => row.supplierId === command.supplierId)
      if (!term || command.paymentTermDays > term.maxPaymentTermDays) throw new Error('Unsupported supplier credit term')
      if (!finance.creditLimits) throw new Error('Set ERP credit limits before purchasing on credit')
      if (purchaseOrders.some(row => row.id === id)) throw new Error('Duplicate ERP purchase order id')
      if (input.enforceWarehouseCapacity && BigInt(command.qty) * BigInt(sku.pack.capacityUnits) > BigInt(company.warehouseCapacityUnits)) {
        throw new Error('ERP purchase exceeds total warehouse capacity')
      }
      const costBps = QtySchema.parse(input.supplierCostBps ?? 10_000)
      const supplier = input.content.suppliers.find(row => row.id === command.supplierId)
      if (!supplier) throw new Error('Unknown ERP supplier')
      const leadTimeBps = QtySchema.parse(input.supplierLeadTimeBps ?? 10_000)
      const suppliers = [{ ...supplier, offers: supplier.offers.map(row => row.skuId !== command.skuId ? row : ({ ...row,
        unitCostVnd: MoneyVndSchema.parse(Number(BigInt(row.unitCostVnd) * BigInt(costBps) / 10_000n)),
        leadTimeDays: leadTimeBps === 10_000 ? row.leadTimeDays : Math.max(1, Number((BigInt(row.leadTimeDays) * BigInt(leadTimeBps) + 9999n) / 10_000n)),
      })) }]
      const pendingCreditVnd = MoneyVndSchema.parse(Number(purchaseOrders.filter(row => row.companyId === company.id && row.payableId === null
        && finance.supplierCredits.some(credit => credit.purchaseOrderId === row.id))
        .reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd), 0n)))
      const planned = planErpPurchases({ companyId: company.id, activeErpStars: input.activeErpStars, skuId: command.skuId,
        placedDay: today, suppliers, limits: finance.creditLimits, payables: input.state.payables, pendingCreditVnd,
        allocations: [{ id, supplierId: command.supplierId, qty: command.qty, paymentTermDays: command.paymentTermDays }] })
      reservedPurchaseCashVnd = planned.commitments[0]!.purchaseOrder.etaDay + command.paymentTermDays <= input.week * 7 ? planned.totalCostVnd : 0
      purchaseOrders = [...purchaseOrders, ...planned.commitments.map(row => row.purchaseOrder)]
      nextFinance = { ...finance, supplierCredits: [...finance.supplierCredits, ...planned.supplierCredits] }
    }
  }
  return { company: CompanySchema.parse(nextCompany), finance: CompanyFinanceStateSchema.parse(nextFinance), purchaseOrders, entries, reservedPurchaseCashVnd }
}

class ErpCommandError extends Error {}

export const isErpCommand = (command: Command): command is ErpCommand =>
  ['SET_ERP_BUDGET', 'BUY_ERP_ASSET', 'SELL_ERP_ASSET', 'SIGN_ERP_CONTRACT', 'SET_ERP_SOURCE_MIX', 'SET_ERP_INVESTMENT_PLAN',
    'REFINANCE_ERP_LOAN', 'SET_ERP_CASH_FLOOR', 'SET_ERP_AUTO_BUDGET'].includes(command.type)

export function erpCommandCash(cashVnd: bigint, activeErpStars: 1 | 2 | 3 | null, erp?: ErpState): number {
  return erpSpendableCash({ activeErpStars, cashVnd: MoneyVndSchema.parse(Number(cashVnd > 0n ? cashVnd : 0n)),
    reservedCashVnd: 0, cashFloor: erp?.policies?.cashFloor })
}

function duePurchaseCash(purchaseOrders: PurchaseOrder[], companyId: string, week: number, finance?: CompanyFinanceState): bigint {
  return purchaseOrders.filter(po => po.companyId === companyId && po.etaDay
    + (finance?.supplierCredits.find(row => row.purchaseOrderId === po.id)?.paymentTermDays ?? 0) <= week * 7)
    .reduce((sum, po) => sum + BigInt(po.qty) * BigInt(po.unitCostVnd), 0n)
}

/** Validator and lock share authoritative prices, generated ids and atomic family/finance transitions. */
export function applyErpCommand(input: {
  state: Pick<MatchState, 'purchaseOrders' | 'payables'> & Partial<Pick<MatchState, 'inventoryLots'>>; company: Company; erp?: ErpState; finance?: CompanyFinanceState;
  command: ErpCommand; content: Content; activeErpStars: 1 | 2 | 3 | null; week: number; id: string; cashVnd: bigint;
  purchaseCategoryId?: string; supplierCostBps?: number; supplierLeadTimeBps?: number; enforceWarehouseCapacity?: boolean
  purchaseCashReservedVnd?: bigint; facilityEffects?: TechEffect[]
}): { company: Company; erp: ErpState; finance?: CompanyFinanceState; purchaseOrders: PurchaseOrder[];
  entries: LedgerEntry[]; reservedPurchaseCashVnd: number } {
  const command = CommandSchema.parse(input.command)
  if (!isErpCommand(command)) throw new Error('Lệnh ERP không hợp lệ')
  const threeStars = ['SET_ERP_INVESTMENT_PLAN', 'REFINANCE_ERP_LOAN', 'SET_ERP_CASH_FLOOR', 'SET_ERP_AUTO_BUDGET'].includes(command.type)
  if (command.type !== 'SELL_ERP_ASSET' && (input.activeErpStars ?? 0) < (threeStars ? 3 : 2)) throw new ErpCommandError(threeStars ? 'Cần ERP 3★ để dùng tính năng này' : 'Cần ERP 2★ để dùng tính năng này')
  if (!input.erp || input.erp.companyId !== input.company.id) throw new Error('Không có dữ liệu ERP của công ty')
  let erp = ErpStateSchema.parse(input.erp)
  let finance = input.finance && CompanyFinanceStateSchema.parse(input.finance)
  if (finance && finance.companyId !== input.company.id) throw new Error('Dữ liệu tài chính không thuộc công ty')
  let company = CompanySchema.parse(input.company)
  let purchaseOrders = input.state.purchaseOrders
  let entries: LedgerEntry[] = []
  let reservedPurchaseCashVnd = 0
  const available = erpCommandCash(input.cashVnd, input.activeErpStars, erp)
  const today = (input.week - 1) * 7 + 1
  const budget = erp.budget ?? { companyId: company.id, departments: [] }
  // shortcut: lock infers only due POs; pass the draft total to revise budgets after future cash orders too.
  const purchaseCash = input.purchaseCashReservedVnd ?? duePurchaseCash(purchaseOrders, company.id, input.week, finance)
  const purchasing = BigInt(budget.departments.find(row => row.departmentId === 'purchasing')?.reservedVnd ?? 0)
  // A budget cap includes purchases already deducted from the shared cash counter, but not future credit or historical spending.
  const budgetCash = input.cashVnd + (purchaseCash < purchasing ? purchaseCash : purchasing)
  switch (command.type) {
    case 'SET_ERP_BUDGET':
      erp.budget = setErpBudgets({ activeErpStars: input.activeErpStars, budget, limits: command.limits,
        availableVnd: erpCommandCash(budgetCash, input.activeErpStars, erp) })
      break
    case 'BUY_ERP_ASSET': {
      if (!input.content.erpAssetOffers?.length) throw new ErpCommandError('Chưa có chào bán tài sản kho trong nội dung')
      const offer = input.content.erpAssetOffers.find(row => row.offerId === command.offerId)
      if (!offer || offer.regionId && offer.regionId !== company.regionId) throw new ErpCommandError('Không tìm thấy chào bán tài sản kho phù hợp')
      const discounts = (input.facilityEffects ?? []).filter(effect =>
        effect.metric === 'facility_expansion_cost' && effect.scope === 'facility_investment')
      const costVnd = reducedTechCost(offer.costVnd, discounts, input.content.tech?.rules.caps.costReductionBps ?? 0)
      if (costVnd > available) throw new ErpCommandError('Không đủ tiền sau khi giữ lại nghĩa vụ đã ký và sàn tiền mặt')
      if (erp.budget) erp.budget = reserveErpBudget({ budget: erp.budget, departmentId: 'assets', amountVnd: costVnd })
      const result = buyErpWarehouseAsset({ company, activeErpStars: input.activeErpStars, assets: erp.assets ?? [],
        assetId: input.id, offer: { id: offer.offerId, purchasePriceVnd: costVnd, warehouseCapacityUnits: offer.warehouseCapacityUnits },
        capacityNextDay: true, txId: input.id, week: input.week, day: 1 })
      company = result.company; erp.assets = result.assets; entries = result.entries
      break
    }
    case 'SELL_ERP_ASSET': {
      const asset = erp.assets?.find(row => row.id === command.assetId)
      if (!asset) throw new ErpCommandError('Không tìm thấy tài sản kho của công ty')
      if (asset.purchasedDay >= today) throw new ErpCommandError('Chỉ được bán tài sản kho đã hoàn tất mua từ tuần trước')
      if (!input.state.inventoryLots) throw new ErpCommandError('Thiếu dữ liệu tồn kho để bán tài sản kho')
      const result = resellErpWarehouseAsset({ company, erp, assetId: command.assetId, offers: input.content.erpAssetOffers ?? [],
        inventoryLots: input.state.inventoryLots, skus: input.content.skus, week: input.week, phase: 'PREPARE', txId: input.id })
      company = result.company; erp = result.erp; entries = result.entries
      break
    }
    case 'SET_ERP_INVESTMENT_PLAN': {
      if (command.enabled || command.schedule.length) throw new ErpCommandError('Chưa có chào bán tài sản kho để lập kế hoạch đầu tư')
      erp.policies = { ...erp.policies, investmentPlan: { enabled: false, maxSpendVnd: command.maxSpendVnd, schedule: [] } }
      break
    }
    case 'SET_ERP_CASH_FLOOR': {
      if (command.enabled && BigInt(command.minimumVnd) > (input.cashVnd > 0n ? input.cashVnd : 0n)) throw new ErpCommandError('Không đủ tiền sau khi giữ lại nghĩa vụ đã ký')
      const { type: _type, ...cashFloor } = command
      erp.policies = { ...erp.policies, cashFloor }
      break
    }
    case 'SET_ERP_AUTO_BUDGET': {
      const { type: _type, ...autoBudget } = command
      autoBudget.shares.sort((a, b) => a.departmentId < b.departmentId ? -1 : a.departmentId > b.departmentId ? 1 : 0)
      const policies = { ...erp.policies, autoBudget }
      // Check reserved departments/funding now; the existing round allocator funds the policy after lock.
      allocateErpAutoBudget({ activeErpStars: input.activeErpStars, policies, budget,
        availableVnd: MoneyVndSchema.parse(Number(budgetCash > 0n ? budgetCash : 0n)), reservedCashVnd: 0 })
      erp = { ...erp, ...(command.enabled ? { budget } : {}), policies }
      break
    }
    case 'REFINANCE_ERP_LOAN': {
      if (!input.content.finance?.loanOffers.length) throw new ErpCommandError('Chưa có điều khoản tái cấp vốn trong nội dung')
      const offer = input.content.finance.loanOffers.find(row => row.id === command.offerId)
      if (!offer) throw new Error('Không tìm thấy chào vay tái cấp vốn')
      if (!finance?.loans.some(row => row.id === command.loanId && row.companyId === company.id)) throw new Error('Không tìm thấy khoản vay của công ty')
      const result = refinanceErpLoan({ company, activeErpStars: input.activeErpStars, loans: finance.loans,
        loanId: command.loanId, newLoanId: input.id, offer, maxOutstandingPrincipalVnd: offer.maxPrincipalVnd,
        maxCashContributionVnd: command.maxCashContributionVnd,
        reservedCashVnd: MoneyVndSchema.parse(Number(BigInt(company.cash) - (input.cashVnd > 0n ? input.cashVnd : 0n))),
        cashFloor: erp.policies?.cashFloor, txIds: { accrual: `${input.id}_interest`, draw: `${input.id}_draw`, repayment: `${input.id}_repay` },
        week: input.week, day: 1 })
      company = result.company; finance = { ...finance, loans: result.loans }; entries = result.entries
      break
    }
    case 'SIGN_ERP_CONTRACT':
    case 'SET_ERP_SOURCE_MIX': {
      const sku = input.content.skus.find(row => row.id === command.skuId && row.categoryId === (input.purchaseCategoryId ?? company.categoryId))
      if (!sku) throw new Error('SKU không thuộc ngành nhập hàng của công ty')
      const rows = command.type === 'SIGN_ERP_CONTRACT' ? command.deliveries.map(row => ({ ...row, supplierId: command.supplierId })) : command.sources
      for (const row of rows) {
        if (!input.content.suppliers.some(supplier => supplier.id === row.supplierId && supplier.offers.some(offer => offer.skuId === sku.id))) throw new Error('Nhà cung cấp không bán SKU này')
        if (row.paymentTermDays > 0 && (!finance?.creditLimits || !input.content.finance?.supplierCreditTerms.some(term =>
          term.supplierId === row.supplierId && term.maxPaymentTermDays >= row.paymentTermDays))) throw new Error('Chưa có hạn mức hoặc điều khoản tín dụng nhà cung cấp')
      }
      if (command.type === 'SIGN_ERP_CONTRACT' && command.deliveries.some(row => row.placedDay < today)) throw new Error('Lịch giao hàng không được trước ngày ký')
      const selected = new Set(rows.map(row => row.supplierId))
      const suppliers = input.content.suppliers.filter(supplier => selected.has(supplier.id))
        .map(supplier => ({ ...supplier, offers: supplier.offers.filter(offer => offer.skuId === sku.id).map(offer => ({ ...offer,
        unitCostVnd: MoneyVndSchema.parse(Number(BigInt(offer.unitCostVnd) * BigInt(input.supplierCostBps ?? 10_000) / 10_000n)),
        leadTimeDays: input.supplierLeadTimeBps === undefined || input.supplierLeadTimeBps === 10_000 ? offer.leadTimeDays
          : Math.max(1, Number((BigInt(offer.leadTimeDays) * BigInt(input.supplierLeadTimeBps) + 9999n) / 10_000n)),
      })) }))
      const pendingCreditVnd = MoneyVndSchema.parse(Number(purchaseOrders.filter(row => row.companyId === company.id && row.payableId === null
        && finance?.supplierCredits.some(credit => credit.purchaseOrderId === row.id))
        .reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd), 0n)))
      const common = { companyId: company.id, activeErpStars: input.activeErpStars, skuId: sku.id,
        limits: finance?.creditLimits ?? { receivableLimitVnd: 0, payableLimitVnd: 0 }, payables: input.state.payables, pendingCreditVnd }
      const planned = command.type === 'SIGN_ERP_CONTRACT'
        ? signErpSupplyContract({ ...common, id: input.id, signedDay: today, supplier: suppliers.find(row => row.id === command.supplierId)!,
          deliveries: command.deliveries.map((row, i) => ({ ...row, id: `${input.id}_po${i}` })) })
        : planErpSourceMix({ ...common, placedDay: today, qty: command.qty, suppliers,
          sources: command.sources.map((row, i) => ({ ...row, id: `${input.id}_po${i}` })) })
      if (planned.commitments.some(row => purchaseOrders.some(po => po.id === row.purchaseOrder.id))) throw new Error('Đơn ERP đã được ký')
      if (input.enforceWarehouseCapacity && planned.commitments.some(row => BigInt(row.purchaseOrder.qty) * BigInt(sku.pack.capacityUnits) > BigInt(company.warehouseCapacityUnits))) throw new Error('Số lượng đơn hàng vượt tổng sức chứa kho')
      const reserved = planned.commitments.filter(row => row.paymentTermDays === 0 || row.purchaseOrder.etaDay + row.paymentTermDays <= input.week * 7)
        .reduce((sum, row) => sum + BigInt(row.purchaseOrder.qty) * BigInt(row.purchaseOrder.unitCostVnd), 0n)
      reservedPurchaseCashVnd = MoneyVndSchema.parse(Number(reserved))
      if (reservedPurchaseCashVnd > available) throw new ErpCommandError('Không đủ tiền sau khi giữ lại nghĩa vụ đã ký và sàn tiền mặt')
      if (erp.budget && planned.totalCostVnd > 0) erp.budget = reserveErpBudget({ budget: erp.budget, departmentId: 'purchasing', amountVnd: planned.totalCostVnd })
      purchaseOrders = [...purchaseOrders, ...planned.commitments.map(row => row.purchaseOrder)]
      if (planned.supplierCredits.length) finance = { ...finance!, supplierCredits: [...finance!.supplierCredits, ...planned.supplierCredits] }
      break
    }
  }
  return { company, erp: ErpStateSchema.parse(erp), finance: finance && CompanyFinanceStateSchema.parse(finance), purchaseOrders, entries, reservedPurchaseCashVnd }
}

// Cash a draft may spend = cash minus what this round already owes: due payables, POs arriving, wages (GDD §2.1, §4.4).
export const availableCash = (state: MatchState, company: Company, finance?: CompanyFinanceState, payrollReservedVnd?: bigint): bigint => {
  const lastDay = state.round * 7
  return [
    ...state.payables.filter(p => p.companyId === company.id && p.dueDay <= lastDay).map(p => BigInt(p.outstandingVnd)),
    ...state.purchaseOrders.filter(p => {
      const term = finance?.companyId === company.id ? finance.supplierCredits.find(row => row.purchaseOrderId === p.id)?.paymentTermDays ?? 0 : 0
      return p.companyId === company.id && p.etaDay + term <= lastDay
    }).map(p => BigInt(p.qty) * BigInt(p.unitCostVnd)),
    payrollReservedVnd ?? company.workforce.filter(g => g.effectiveDay <= lastDay)
      .reduce((sum, g) => sum + BigInt(g.headcount) * BigInt(g.weeklyWageVnd), 0n),
  ].reduce((cash, owed) => cash - owed, BigInt(company.cash))
}

// Legacy callers omit config; event-aware callers must supply it to reserve modified PO costs.
export const validateCommands = (state: MatchState, companyId: string, commands: Command[], content: Content, config?: MatchConfig, operations?: RoundOperations): ReturnType<ValidateCommands> => {
  operations ??= operationsFromContent(content, state)
  if (state.phase !== 'PREPARE') return { accepted: [], rejected: commands.map(command => ({ command,
    reason: CommandSchema.safeParse(command).success ? 'Không trong giai đoạn chuẩn bị' : 'Lệnh không hợp lệ' })) }
  const accepted: ReturnType<ValidateCommands>['accepted'] = []
  const rejected: ReturnType<ValidateCommands>['rejected'] = []
  const company = state.companies.find(item => item.id === companyId)
  let cash = company ? availableCash(state, company, state.financeState?.companies.find(row => row.companyId === companyId)) : 0n
  const supply = config ? modifiersFor(config, content, eventSchedule(config, content), state.round).supply : undefined
  const workforce = new Map<string, number>()
  for (const group of company?.workforce ?? []) workforce.set(group.role, (workforce.get(group.role) ?? 0) + group.headcount)
  // Tech commands replay in draft order on a copy of the slice, spending the same reserved cash as POs: no double-spend.
  let tech = state.techState?.companies.find(row => row.companyId === companyId)
  // Rerolls draw from the match seed, so tech needs the config (every engine caller passes it).
  const savedChannels = state.channelsState?.companies.find(row => row.companyId === companyId)
  const activeChannels = savedChannels && state.round >= 1 ? activateOnlineChannelsValidated(activateSites({ companies: [savedChannels] }, state.round).companies[0]!, state.round) : savedChannels
  const techCtx = state.techState && content.tech && config && company ? {
    seed: config.seed, content: content.tech, durationWeeks: state.techState.durationWeeks,
    business: { company, content, channels: activeChannels },
    research: state.researchState && content.research ? { state: state.researchState, content: content.research } : undefined,
  } : undefined
  const equipment = tech && techCtx ? techEffects(techCtx, tech) : undefined
  const effectiveProducts = (equipment?.activeProducts ?? []).filter(row =>
    !riskManualMode(state, companyId, (state.round - 1) * 7 + 1) || !['dms', 'erp', 'hrms'].includes(row.familyId))
  const activeErpStars = effectiveProducts.find(row => row.familyId === 'erp')?.stars ?? null
  const activeDmsStars = effectiveProducts.find(row => row.familyId === 'dms')?.stars ?? null
  let draftCompany = company
  let sector = state.sectorState?.companies.find(row => row.companyId === companyId)
  let finance = state.financeState?.companies.find(row => row.companyId === companyId)
  let purchaseOrders = state.purchaseOrders
  let channels = activeChannels
  let erp = state.erpState?.companies.find(row => row.companyId === companyId)
  let budget = erp?.budget
  let purchaseCashReserved = duePurchaseCash(purchaseOrders, companyId, state.round, finance)
  const checkDiscretionarySpend = (amount: bigint) => {
    if (activeErpStars === 3 && erp?.policies?.cashFloor?.enabled && amount > 0n
      && amount > BigInt(erpCommandCash(cash, activeErpStars, erp))) throw new Error('Không đủ tiền sau khi giữ lại sàn tiền mặt')
  }
  const activeCrmStars = effectiveProducts.find(row => row.familyId === 'crm')?.stars ?? null
  const activeHrmsStars = effectiveProducts.find(row => row.familyId === 'hrms')?.stars ?? null
  let dms = state.dmsState?.companies.find(row => row.companyId === companyId)
  let hrms = state.hrmsState?.companies.find(row => row.companyId === companyId)
  let hrmsSpentVnd = 0
  let payrollReserved = company?.workforce.filter(row => row.effectiveDay <= state.round * 7)
    .reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n) ?? 0n
  if (company && hrms && operations?.hrms && state.round >= 1) {
    const preview = applyHrmsDraft({ ...hrmsContext(state, company, content, activeHrmsStars, operations),
      round: state.round, phase: 'PREPARE', commands: [], reservedCashVnd: 0 })
    const next = BigInt(preview.payrollReservedVnd) + BigInt(preview.policyReservedVnd ?? 0)
    cash += payrollReserved - next; payrollReserved = next
  }

  let riskContext: DisruptionCardContext | undefined
  const riskEnabled = !!(config && content.risk && state.riskState)
  let insurance = state.riskState?.companies.find(row => row.companyId === companyId)?.insurance
  if (company && riskEnabled) {
    cash -= riskFixedReserve(state, company, content)
    cash -= BigInt(riskPremium(state, company, content, cash, operations).premiumVnd)
  }
  let playedCard = false
  for (const command of commands) {
    let reason = ''
    const parsed = CommandSchema.safeParse(command)
    if (!parsed.success) reason = 'Lệnh không hợp lệ'
    else if (state.phase !== 'PREPARE') reason = 'Không trong giai đoạn chuẩn bị'
    else if (!company) reason = 'Không tìm thấy công ty'
    else if (sector && 'skuId' in command && command.skuId !== null && !content.skus.some(sku => sku.id === command.skuId
      && (['PLACE_PO', 'PLACE_CREDIT_PO', 'SET_REPLENISHMENT', 'SIGN_ERP_CONTRACT', 'SET_ERP_SOURCE_MIX'].includes(command.type)
        ? canPlaceSectorPurchaseOrder(sector!, sku.categoryId) : sku.categoryId === company.categoryId))) reason = 'SKU không thuộc ngành công ty'
    else if (command.type === 'SWITCH_SECTOR') {
      try {
        if (!config || !sector) throw new Error('Sector switching is not enabled for this match')
        const draftState = { ...state, sectorState: { ...state.sectorState!, companies: [sector] },
          channelsState: channels ? { companies: [channels] } : undefined }
        const step = lockSectorSwitch(sectorLockInput(draftState, draftCompany!, command.targetCategoryId, content, config, cash, operations?.sector))
        checkDiscretionarySpend(BigInt(step.chargedFeeVnd))
        cash -= BigInt(step.chargedFeeVnd); draftCompany = step.company; sector = step.sector
      } catch (error) {
        reason = `Lệnh chuyển ngành bị từ chối: ${error instanceof Error ? error.message : String(error)}`
      }
    }
    else if (isRiskCommand(command)) {
      try {
        if (!riskEnabled || !insurance) throw new Error('Risk is not enabled for this match')
        if (command.type === 'SET_INVENTORY_INSURANCE') insurance = applyInsuranceCommand(insurance, command.enabled, state.round, operations)
        else {
          riskContext ??= riskOpening(state, config!, content, operations)
          if (playedCard) throw new Error('DUPLICATE_CARD')
          const context = { ...riskContext, companies: riskContext.companies.map(row => row.companyId === companyId ? { ...row,
            cashVnd: draftCompany!.cash, mandatoryObligationsVnd: MoneyVndSchema.parse(Number(BigInt(draftCompany!.cash) - (cash > 0n ? cash : 0n))) } : row) }
          const code = getDisruptionCardRejection(context, { id: 'draft', attackerCompanyId: companyId, command })
          if (code) throw new Error(code)
          const cost = BigInt(content.risk!.cards.find(row => row.id === command.cardId)!.costVnd)
          checkDiscretionarySpend(cost)
          cash -= cost
          playedCard = true
        }
      } catch (error) {
        reason = `Lệnh rủi ro bị từ chối: ${error instanceof Error ? error.message : String(error)}`
      }
    }
    else if (isTechCommand(command)) {
      if (!tech || !techCtx) reason = 'Trận này chưa mở cửa hàng công nghệ'
      else {
        // Paying arrears also settles payables availableCash already reserved; release that reservation first.
        const reserved = command.type === 'PAY_TECH_ARREARS'
          ? tech.products.find(row => row.productId === command.productId)?.arrears.reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n) ?? 0n : 0n
        const released = cash + reserved
        try {
          const start = MoneyVndSchema.parse(Number(released > 0n ? released : 0n))
          const step = applyTechCommand(techCtx, tech, command, start)
          const delta = step.cashVnd - start
          if (command.type !== 'PAY_TECH_ARREARS') checkDiscretionarySpend(-BigInt(delta))
          const nextCompany = CompanySchema.parse({ ...draftCompany!, cash: draftCompany!.cash + delta })
          cash += reserved + BigInt(delta)
          draftCompany = nextCompany
          tech = step.company
        } catch (error) {
          reason = `Lệnh công nghệ bị từ chối: ${error instanceof Error ? error.message : String(error)}`
        }
      }
    } else if (isErpCommand(command)) {
      try {
        const purchaseCategoryId = sector?.activeProject?.toCategoryId ?? company.categoryId!
        const modifier = supply?.get(`${company.regionId}:${purchaseCategoryId}`)
        const step = applyErpCommand({ state: { purchaseOrders, payables: state.payables, inventoryLots: state.inventoryLots }, company: draftCompany!,
          erp: erp && { ...erp, ...(budget ? { budget } : {}) }, finance, command, content, activeErpStars, purchaseCategoryId,
          week: state.round, id: `erp_${state.round}_${state.companies.indexOf(company)}_${accepted.length}`, cashVnd: cash,
          purchaseCashReservedVnd: purchaseCashReserved, facilityEffects: equipment?.vendors.flatMap(row => row.effects),
          supplierCostBps: modifier?.supplierCostBps, supplierLeadTimeBps: modifier?.leadTimeBps,
          enforceWarehouseCapacity: config?.stateRules === 'v2' })
        cash += BigInt(step.company.cash) - BigInt(draftCompany!.cash) - BigInt(step.reservedPurchaseCashVnd)
        purchaseCashReserved += BigInt(step.reservedPurchaseCashVnd)
        draftCompany = step.company; erp = step.erp; budget = erp.budget; finance = step.finance; purchaseOrders = step.purchaseOrders
      } catch (error) {
        reason = error instanceof ErpCommandError ? error.message : 'Lệnh ERP không hợp lệ: vượt hạn mức, tràn số hoặc sai dữ liệu tham chiếu'
      }
    } else if (isFinanceCommand(command)) {
      try {
        const purchaseCategoryId = sector?.activeProject?.toCategoryId ?? company.categoryId!
        const modifier = supply?.get(`${company.regionId}:${purchaseCategoryId}`)
        const step = applyFinanceCommand({ state: { purchaseOrders, payables: state.payables }, company: draftCompany!, finance,
          command, content, activeErpStars, purchaseCategoryId, week: state.round, day: 1,
          id: `finance_${state.round}_${state.companies.indexOf(company)}_${accepted.length}`, cashVnd: cash,
          supplierCostBps: modifier?.supplierCostBps, supplierLeadTimeBps: modifier?.leadTimeBps,
          enforceWarehouseCapacity: config?.stateRules === 'v2' })
        if (erp?.policies?.cashFloor?.enabled && step.reservedPurchaseCashVnd > erpCommandCash(cash, activeErpStars, erp)) {
          throw new Error('Không đủ tiền sau khi giữ lại sàn tiền mặt')
        }
        const purchase = command.type === 'PLACE_CREDIT_PO' ? step.purchaseOrders.at(-1) : undefined
        const nextBudget = budget && purchase && purchase.qty * purchase.unitCostVnd > 0
          ? reserveErpBudget({ budget, departmentId: 'purchasing', amountVnd: purchase.qty * purchase.unitCostVnd }) : budget
        budget = nextBudget
        purchaseCashReserved += BigInt(step.reservedPurchaseCashVnd)
        cash += BigInt(step.company.cash) - BigInt(draftCompany!.cash) - BigInt(step.reservedPurchaseCashVnd)
        draftCompany = step.company
        finance = step.finance
        purchaseOrders = step.purchaseOrders
      } catch (error) {
        reason = `Lệnh tài chính bị từ chối: ${error instanceof Error ? error.message : String(error)}`
      }
    } else if (isChannelCommand(command)) {
      try {
        if (command.type === 'OPEN_RETAIL_SITE' && accepted.some(row => row.command.type === 'OPEN_RETAIL_SITE' && row.command.siteId === command.siteId)) {
          throw new Error('Duplicate site bid at this lock')
        }
        const step = applyChannelCommandValidated({ channels, company: command.type === 'OPEN_RETAIL_SITE' && sector?.activeProject
          ? { ...draftCompany!, categoryId: sector.activeProject.toCategoryId } : draftCompany!, command: parsed.data as ChannelCommand, content, week: state.round,
          activeStars: { DMS: activeDmsStars, CRM: activeCrmStars, ERP: activeErpStars,
            TMS: effectiveProducts.find(row => row.familyId === 'tms')?.stars ?? null }, cashVnd: cash,
          sitesState: state.channelsState, seed: config?.seed })
        checkDiscretionarySpend(-BigInt(step.cashDeltaVnd))
        const nextCompany = CompanySchema.parse({ ...draftCompany!, cash: draftCompany!.cash + step.cashDeltaVnd })
        channels = step.channels; cash += BigInt(step.cashDeltaVnd); draftCompany = nextCompany
      } catch (error) {
        reason = `Lệnh kênh bán bị từ chối: ${error instanceof Error ? error.message : String(error)}`
      }
    } else if (command.type === 'SET_PRICE' && activeDmsStars === null) {
      reason = 'Cần DMS 1★ để đặt giá riêng từng SKU'
    } else if (command.type === 'SET_WAGE' && activeHrmsStars === null) {
      reason = 'Cần HRMS 1★ để đổi lương'
    } else if (isDmsCommand(command) && (dms || command.type !== 'EXPAND_OUTLETS')) {
      try {
        if (!dms && command.type !== 'SET_PRICE') throw new Error('Advanced DMS state is not enabled')
        const input: DmsInput = { company: draftCompany!, content, activeDmsStars, day: (state.round - 1) * 7 + 1,
          dms: dms ?? { companyId, salesAssignments: [], discounts: [], expansions: [] }, phase: state.phase,
          commands: [command], reservedCashVnd: MoneyVndSchema.parse(Number(BigInt(draftCompany!.cash) - (cash > 0n ? cash : 0n))),
          expansionTerms: [], ...operations?.dms,
          rivalExclusives: state.dmsState?.companies.filter(row => row.companyId !== companyId).flatMap(row => row.exclusives ?? []) }
        const validation = validateDmsCommands(input)
        if (validation.rejected.length) throw new Error(validation.rejected[0]!.reason)
        requireDmsMarketContent(command, content)
        const step = applyDmsCommands(input)
        // Use the same contracted expense adapter as lock for campaigns and acquisition fees.
        for (const item of step.entries ?? []) LedgerEntrySchema.parse({ ...item,
          lines: item.lines.map(line => ({ ...line, account: line.account === 'marketing' ? 'logistics' : line.account })) })
        const committed = channels?.retailSites.filter(row => row.status !== 'CLOSED').reduce((sum, row) =>
          sum + (content.channels!.retailSites.find(site => site.id === row.siteId)!.staffRequired ?? 0), 0) ?? 0
        if (command.type === 'SET_SALES_ASSIGNMENT' && step.dms.salesAssignments.reduce((sum, row) => sum + row.headcount, 0)
          > draftCompany!.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= (state.round - 1) * 7 + 1)
            .reduce((sum, row) => sum + row.headcount, 0) - committed) throw new Error('Sales staff are committed to stores')
        checkDiscretionarySpend(BigInt(step.chargedCostVnd))
        cash -= BigInt(step.chargedCostVnd); draftCompany = step.company
        if (dms) dms = step.dms
      } catch (error) {
        reason = `Lệnh DMS bị từ chối: ${error instanceof Error ? error.message : String(error)}`
      }
    } else if (isHrmsCommand(command) && (operations?.hrms || !['HIRE', 'LAYOFF'].includes(command.type) || 'regionId' in command)) {
      try {
        if (!hrms) throw new Error('Advanced HRMS state is not enabled')
        const nonPayroll = BigInt(draftCompany!.cash) - cash - payrollReserved
        const step = applyHrmsDraft({ ...hrmsContext({ ...state, hrmsState: { companies: [hrms] },
          // A bid is not an operating site until the shared contest signs it; closures apply immediately.
          channelsState: channels ? { companies: [{ ...channels, retailSites: channels.retailSites.filter(row =>
            activeChannels?.retailSites.some(site => site.siteId === row.siteId && site.status !== 'CLOSED')) }] } : undefined },
        draftCompany!, content, activeHrmsStars, operations),
          round: state.round, phase: state.phase, commands: [command], weeklySpentVnd: hrmsSpentVnd,
          reservedCashVnd: MoneyVndSchema.parse(Number(nonPayroll > 0n ? nonPayroll : 0n)) })
        const nextCompany = hrmsCompany(draftCompany!, step.state, step.cashVnd)
        const committed = channels?.retailSites.filter(row => row.status !== 'CLOSED').reduce((sum, row) =>
          sum + (content.channels!.retailSites.find(site => site.id === row.siteId)!.staffRequired ?? 0), 0) ?? 0
        if (nextCompany.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= (state.round - 1) * 7 + 1)
          .reduce((sum, row) => sum + row.headcount, 0) < committed) throw new Error('Sales staff are committed to stores')
        const nextPayroll = BigInt(step.payrollReservedVnd) + BigInt(step.policyReservedVnd ?? 0)
        checkDiscretionarySpend(BigInt(step.chargedVnd) + nextPayroll - payrollReserved)
        cash += BigInt(step.cashVnd) - BigInt(draftCompany!.cash) + payrollReserved - nextPayroll
        hrmsSpentVnd = MoneyVndSchema.parse(hrmsSpentVnd + step.chargedVnd)
        payrollReserved = nextPayroll; draftCompany = nextCompany; hrms = step.state
      } catch (error) {
        reason = `Lệnh HRMS bị từ chối: ${error instanceof Error ? error.message : String(error)}`
      }
    } else if (!legacyTypes.has(command.type)) {
      reason = 'Lệnh Beta chưa được tích hợp'
    } else {
      if ('skuId' in command) {
        const sku = content.skus.find(item => item.id === command.skuId)
        if (!sku || (sector && (command.type === 'PLACE_PO' || command.type === 'SET_REPLENISHMENT')
          ? !canPlaceSectorPurchaseOrder(sector, sku.categoryId) : sku.categoryId !== company.categoryId)) reason = 'SKU không thuộc ngành công ty'
      }
      if (!reason && command.type === 'SET_REPLENISHMENT' && (activeErpStars !== 3 || !state.erpState)) reason = 'Cần ERP 3★ để tự nhập theo min/target'
      if (!reason && command.type === 'SET_GT_DELIVERY_LIMIT') {
        const cluster = content.clusters.find(item => item.id === command.clusterId)
        if (!cluster || cluster.regionId !== company.regionId || !content.outlets.some(outlet => outlet.clusterId === cluster.id && company.partnerOutletIds.includes(outlet.id))) {
          reason = 'Cụm không có điểm đối tác'
        } else {
          const requested = state.gtOrders.filter(order => order.companyId === companyId && order.clusterId === cluster.id && order.skuId === command.skuId && company.partnerOutletIds.includes(order.outletId))
            .reduce((sum, order) => sum + BigInt(order.remainingQty), 0n)
          if (BigInt(command.maxPacksPerDay) > requested) reason = `Cụm đối tác chỉ đề nghị mua tối đa ${requested} gói`
        }
      }
      if (!reason && command.type === 'EXPAND_OUTLETS') {
        const region = content.regions.find(item => item.id === command.regionId)
        if (command.regionId !== company.regionId && activeDmsStars === null) reason = 'Cần DMS 1★ để mở vùng khác'
        else if (!region || !region.open) reason = 'Địa bàn không hợp lệ'
        else reason = 'Chưa có chi phí mở điểm bán'
      }
      if (!reason && command.type === 'PLACE_PO') {
        const offer = content.suppliers.find(item => item.id === command.supplierId)?.offers.find(item => item.skuId === command.skuId)
        if (!offer) reason = 'Nhà cung cấp không bán SKU này'
        else if (command.qty < offer.moq) reason = 'Chưa đạt số lượng tối thiểu'
        else if (config?.stateRules === 'v2' && BigInt(command.qty) * BigInt(content.skus.find(sku => sku.id === command.skuId)!.pack.capacityUnits) > BigInt(company.warehouseCapacityUnits)) reason = 'Số lượng đơn hàng vượt tổng sức chứa kho'
        else {
          const categoryId = content.skus.find(sku => sku.id === command.skuId)!.categoryId
          const costBps = supply?.get(`${company.regionId}:${categoryId}`)?.supplierCostBps ?? 10000
          const unitCost = BigInt(offer.unitCostVnd) * BigInt(costBps) / 10000n
          const cost = BigInt(command.qty) * unitCost
          if (cost > BigInt(Number.MAX_SAFE_INTEGER)) reason = 'Giá trị đơn hàng quá lớn'
          else if (activeErpStars === 3 && erp?.policies?.cashFloor?.enabled && cost > BigInt(erpCommandCash(cash, activeErpStars, erp))) reason = 'Không đủ tiền sau khi giữ lại sàn tiền mặt'
          else if (cost > cash) reason = `Không đủ tiền: thiếu ${cost - (cash > 0n ? cash : 0n)} VND sau khi giữ lại lương, công nợ đến hạn và đơn đã đặt`
          else {
            try {
              if (budget && cost > 0n) budget = reserveErpBudget({ budget, departmentId: 'purchasing', amountVnd: Number(cost) })
              cash -= cost
              purchaseCashReserved += cost
            } catch (error) {
              reason = `Lệnh ngân sách bị từ chối: ${error instanceof Error ? error.message : String(error)}`
            }
          }
        }
      }
      if (!reason && (command.type === 'HIRE' || command.type === 'LAYOFF' || command.type === 'SET_WAGE')) {
        if (!content.roles.some(item => item.role === command.role)) reason = 'Vai trò không hợp lệ'
        else if (command.type !== 'SET_WAGE') {
          const count = (workforce.get(command.role) ?? 0) + (command.type === 'HIRE' ? command.count : -command.count)
          const committed = command.role === 'sales' ? channels?.retailSites.filter(row => row.status !== 'CLOSED')
            .reduce((sum, row) => sum + (content.channels?.retailSites.find(site => site.id === row.siteId)?.staffRequired ?? 0), 0) ?? 0 : 0
          if (count < 0 || count > 10_000) reason = 'Số nhân viên không hợp lệ'
          else if (command.type === 'LAYOFF' && count < committed) reason = 'Nhân viên đang được giữ cho cửa hàng'
          else {
            let remaining = command.count
            const nextWorkforce = command.type === 'HIRE' ? [...draftCompany!.workforce, { role: command.role, headcount: command.count,
              weeklyWageVnd: content.roles.find(row => row.role === command.role)!.baseWeeklyWageVnd, effectiveDay: (state.round - 1) * 7 + 8 }]
              : draftCompany!.workforce.map(row => {
                if (row.role !== command.role) return row
                const take = Math.min(remaining, row.headcount); remaining -= take
                return { ...row, headcount: row.headcount - take }
              })
            const active = nextWorkforce.filter(row => row.role === 'sales' && row.effectiveDay <= (state.round - 1) * 7 + 1)
              .reduce((sum, row) => sum + row.headcount, 0)
            if (committed > active) reason = 'Nhân viên đang được giữ cho cửa hàng'
            else { workforce.set(command.role, count); draftCompany = { ...draftCompany!, workforce: nextWorkforce } }
          }
        }
      }
    }
    if (reason) rejected.push({ command, reason })
    else accepted.push({ companyId, command })
  }
  return { accepted, rejected }
}
