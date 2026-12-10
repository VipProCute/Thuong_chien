import {
  CommandSchema, MoneyVndSchema, SignedMoneyVndSchema, OwnerMatchStateSchema, OwnerOnlineOrderSchema, PublicContentSchema, RiskOwnerProjectionSchema,
  type Command, type CommandValidationResult, type Company, type Content, type MatchConfig, type MatchState, type Rng,
} from '@tc/contracts'
import { activateOnlineChannelsValidated as activateOnlineChannels } from '../channels/online.ts'
import { activateSites } from '../channels/sites.ts'
import { applyTechCommand, isTechCommand, techEffects, type TechContext } from '../tech/lifecycle.ts'
import { applySupplyPassiveEffects } from '../tech/supply.ts'
import { accrueErpLoanInterest } from '../tech/erp.ts'
import { applyChannelCommandValidated as applyChannelCommand, availableCash, isChannelCommand, operationsFromContent, riskOpening, validateCommands } from '../validate.ts'
import { legalTargets } from '../risk/intelligence.ts'
import { freezeSnapshot, isImmutableSnapshot } from '../immutable-validation.ts'
import { getSectorOwnerView } from '../sector.ts'
import { publicSeatContribution } from './utility-v3-setup.ts'
import { decideChannelRiskCommandsValidated as decideChannelRiskCommands } from './channel-risk-policy.ts'
import { decideNpcSectorCommands } from './sector-policy.ts'
import { decideNpcTechCommands, type NpcTechPolicyInput } from './tech-policy.ts'
import { npcParams } from './utility-v2.ts'

type NpcProfile = Exclude<Company['profile'], 'PLAYER'>
const money = (value: bigint) => MoneyVndSchema.parse(Number(value))
const publicSnapshots = new WeakMap<Content, ReturnType<typeof PublicContentSchema.parse>>()
function publicProjection(content: Content) {
  const immutable = isImmutableSnapshot(content)
  const cached = immutable ? publicSnapshots.get(content) : undefined
  if (cached) return cached
  // Whitelist rather than spreading content: hidden demand, event definitions and online reach are not policy inputs.
  const parsed = PublicContentSchema.parse(Object.fromEntries(Object.keys(PublicContentSchema.shape)
    .map(key => [key, content[key as keyof Content]])))
  if (immutable) publicSnapshots.set(content, freezeSnapshot(parsed))
  return parsed
}

/** Compose only public/owner estimates; the human validator remains the final authority on every cumulative draft. */
export function composeV3(state: MatchState, companyId: string, content: Content, rng: Rng,
  baseCommands: Command[], config?: MatchConfig, profileOverride?: NpcProfile): Command[] {
  const original = state.companies.find(row => row.id === companyId)
  const profile = profileOverride ?? original?.profile
  if (!original || !profile || profile === 'PLAYER' || state.phase !== 'PREPARE'
    || !original.regionId || !original.categoryId) return []
  const company = { ...original, profile }
  const params = npcParams(profile)
  const publicContent = publicProjection(content)
  const savedChannels = state.channelsState?.companies.find(row => row.companyId === companyId)
  const openingChannels = savedChannels && content.channels
    ? activateOnlineChannels(activateSites({ companies: [savedChannels] }, state.round).companies[0]!, state.round) : undefined
  const openingTech = content.tech && config ? state.techState?.companies.find(row => row.companyId === companyId) : undefined
  const ownResearch = state.researchState?.companies.find(row => row.companyId === companyId)
  const techContext: TechContext | undefined = openingTech && content.tech && config && state.techState ? {
    seed: config.seed, content: content.tech, durationWeeks: state.techState.durationWeeks,
    business: { company: original, content: publicContent, channels: openingChannels },
    research: ownResearch && state.researchState && content.research ? { content: content.research,
      state: { ...state.researchState, companies: [ownResearch] } } : undefined,
  } : undefined
  const active = openingTech && techContext ? techEffects(techContext, openingTech).activeProducts : []
  const stars = (familyId: string) => active.find(row => row.familyId === familyId)?.stars ?? null
  const rent = publicContent.regions.find(row => row.id === company.regionId)?.weeklyRentVnd ?? 0
  const pending = state.purchaseOrders.filter(row => row.companyId === companyId)
  // Keep the operational policy's conservative arrival-day reservation, even when owner credit could defer payment.
  const loanDue = state.financeState?.companies.find(row => row.companyId === companyId)?.loans
    .filter(row => row.dueDay <= state.round * 7).reduce((sum, loan) => {
      const accrued = accrueErpLoanInterest({ loan, throughDay: state.round * 7,
        week: state.round, day: 7, txId: 'npc_loan_reservation' }).loan
      return sum + BigInt(accrued.outstandingPrincipalVnd) + BigInt(accrued.outstandingInterestVnd)
    }, 0n) ?? 0n
  const openingCash = availableCash(state, original) - BigInt(rent) - loanDue
    - pending.filter(row => row.etaDay > state.round * 7)
      .reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd), 0n)
  // shortcut: reserve the public modifier upper bound without inspecting hidden events; use owner supplier quotes when contracted.
  const costBps = config?.events === 'on' ? publicContent.modifierClampBps?.max ?? 20_000 : 10_000

  let switchQuotes: ReturnType<typeof getSectorOwnerView>['quotes'] | undefined
  const sectorQuotes = () => switchQuotes ??= content.sector && state.sectorState && config
    ? getSectorOwnerView(state, companyId, content, config, undefined, 0).quotes : []
  const reservations = new Map<string, { cash: bigint; tech: typeof openingTech; channels: typeof openingChannels; count: number }>()
  function replay(commands: Command[]) {
    const key = JSON.stringify(commands)
    // Candidate drafts usually append one command; reuse the immutable transition prefix, before weekly fees.
    const saved = reservations.get(key) ?? reservations.get(JSON.stringify(commands.slice(0, -1)))
    let cash = saved?.cash ?? openingCash
    let tech = saved ? saved.tech : openingTech
    let channels = saved ? saved.channels : openingChannels
    for (const command of commands.slice(saved?.count ?? 0)) {
      if (isTechCommand(command)) {
        if (!tech || !techContext) throw new Error('Missing tech slice')
        const arrears = command.type === 'PAY_TECH_ARREARS'
          ? tech.products.find(row => row.productId === command.productId)?.arrears ?? [] : []
        cash += arrears.reduce((sum, arrear) => sum + state.payables.filter(row => row.companyId === companyId
          && row.id === arrear.payableId && row.dueDay <= state.round * 7)
          .reduce((total, row) => total + BigInt(Math.min(row.outstandingVnd, arrear.outstandingVnd)), 0n), 0n)
        const step = applyTechCommand(techContext, tech, command, money(cash > 0n ? cash : 0n))
        cash += BigInt(step.cashVnd) - (cash > 0n ? cash : 0n)
        tech = step.company
      } else if (isChannelCommand(command)) {
        const parsed = CommandSchema.parse(command)
        if (!isChannelCommand(parsed)) throw new Error('Channels are not enabled')
        const step = applyChannelCommand({ channels, company, command: parsed, content, week: state.round,
          activeStars: { DMS: stars('dms'), CRM: stars('crm'), ERP: stars('erp'), TMS: stars('tms') },
          cashVnd: cash, sitesState: state.channelsState, seed: config?.seed })
        channels = step.channels
        cash += BigInt(step.cashDeltaVnd)
      } else if (command.type === 'PLACE_PO') {
        const offer = publicContent.suppliers.find(row => row.id === command.supplierId)?.offers.find(row => row.skuId === command.skuId)
        if (!offer) throw new Error('Missing supplier offer')
        cash -= BigInt(command.qty) * (BigInt(offer.unitCostVnd) * BigInt(costBps) / 10_000n)
      } else if (command.type === 'HIRE') {
        const role = publicContent.roles.find(row => row.role === command.role)
        if (!role || command.regionId) throw new Error('Missing authoritative staffing terms')
        cash -= BigInt(command.count) * BigInt(role.baseWeeklyWageVnd) * BigInt(params.paybackWeeks)
      } else if (content.npcCardTuning && command.type === 'PLAY_DISRUPTION_CARD') {
        const card = content.risk?.cards.find(row => row.id === command.cardId)
        if (!card) throw new Error('Missing card terms')
        cash -= BigInt(card.costVnd)
      } else if (command.type === 'SWITCH_SECTOR') {
        const quote = sectorQuotes().find(row => row.toCategoryId === command.targetCategoryId)
        if (!quote) throw new Error('Missing authoritative sector quote')
        cash -= BigInt(quote.switchFeeVnd) + BigInt(quote.refitVnd) + BigInt(quote.storageVnd)
      } else if (!['SET_PRICE_INDEX', 'SET_PRICE', 'SET_GT_DELIVERY_LIMIT'].includes(command.type)) {
        // shortcut: unknown spenders (including insurance) fail closed until their authoritative transition is integrated.
        throw new Error('No authoritative reservation for command')
      }
      if (cash < 0n) throw new Error('Shared cash reservation exhausted')
    }
    reservations.set(key, { cash, tech, channels, count: commands.length })
    if (tech && techContext && state.round < techContext.durationWeeks) {
      cash -= tech.products.filter(row => row.equipped && row.lastUpkeepWeek < state.round
        && (row.arrears.length === 0 || row.suspendedFromWeek === null || row.suspendedFromWeek > state.round))
        .reduce((sum, row) => sum + BigInt(techContext.content.families.find(family => family.id === row.familyId)!
          .stars[row.stars - 1]!.weeklyFeeVnd), 0n)
    }
    for (const site of channels?.retailSites ?? []) {
      if (site.status !== 'CLOSED') cash -= BigInt(site.weeklyFixedCashCostVnd)
    }
    for (const channel of channels?.onlineChannels ?? []) {
      if (channel.status !== 'OPEN' || channel.activationWeek > state.round) continue
      const fixed = publicContent.channels?.onlineChannels.find(row => row.kind === channel.kind)?.weeklyFixedVnd
      if (fixed == null) throw new Error('Unresolved channel fixed cost')
      cash -= BigInt(fixed)
    }
    return { cash, tech }
  }

  // The channel policy and composer validate the same draft against the same opening snapshot.
  const validations = new Map<string, CommandValidationResult>()
  const validate = (commands: Command[]): CommandValidationResult => {
    const key = JSON.stringify(commands)
    const cached = validations.get(key)
    if (cached) return cached
    let valid = false
    // A reservation failure already rejects the whole draft; do not run the human validator for it too.
    if (commands.length <= 50) {
      try { valid = replay(commands).cash >= 0n } catch { /* Reservation failures reject the whole candidate. */ }
    }
    let result: CommandValidationResult = valid ? validateCommands(state, companyId, commands, content, config) : { accepted: [], rejected: [] }
    valid = valid && !result.rejected.length && result.accepted.length === commands.length
    if (!valid) result = { accepted: [], rejected: commands.map(command => ({ command, reason: 'NPC cumulative reservation or human validation failed' })) }
    validations.set(key, result)
    return result
  }
  let commands: Command[] = []
  const offer = (additions: Command[]) => {
    if (!additions.length || commands.length + additions.length > 50) return
    const draft = [...commands, ...additions]
    if (!validate(draft).rejected.length) commands = draft
  }
  const base = baseCommands.slice(0, 50)
  // Prices/limits cannot release cash or change fees, so a fully valid PO-only spend also validates every prefix.
  if (base.length && base.every(command => ['SET_PRICE_INDEX', 'SET_PRICE', 'SET_GT_DELIVERY_LIMIT', 'PLACE_PO'].includes(command.type))
    && !validate(base).rejected.length) commands = base
  else for (const command of base) offer([command])
  let budget: ReturnType<typeof replay>
  try { budget = replay(commands) } catch { return commands }
  if (budget.cash < 0n) return commands

  if (techContext && budget.tech) {
    const estimates = techEstimates(state, company, publicContent)
    offer(decideNpcTechCommands(techContext, { company: budget.tech, cashVnd: money(budget.cash), profile, estimates }))
  }
  try { budget = replay(commands) } catch { return commands }
  const ownRisk = content.risk && state.riskState?.companies.find(row => row.companyId === companyId)
  const risk = ownRisk && state.riskState ? RiskOwnerProjectionSchema.safeParse({ ...ownRisk,
    settings: state.riskState.settings, matchWeeks: config?.weeks ?? 12,
    asOfRound: Math.max(0, state.round - 1), asOfDay: (state.round - 1) * 7,
    targets: [], estimates: [], outgoingCards: [], warnings: [], seasonWindows: [], traceNotices: [],
  }) : undefined
  if (openingChannels || risk?.success) {
    const balances = state.ledgerBalances.find(row => row.companyId === companyId)
    if (balances) {
      const price = commands.filter(row => row.type === 'SET_PRICE_INDEX').at(-1)
      const { onlineCustomerKeys: _customerKeys, ...ownerChannels } = openingChannels ?? {}
      const owner = OwnerMatchStateSchema.parse({ matchId: state.matchId, contentVersion: state.contentVersion,
        round: state.round, phase: state.phase, phaseDeadline: state.phaseDeadline, version: state.version,
        company: { ...company, policies: { ...company.policies, priceIndexBps: price?.indexBps ?? company.policies.priceIndexBps } },
        competitors: state.publicSignals.filter(row => row.companyId !== companyId), weeks: config?.weeks,
        inventoryLots: state.inventoryLots.filter(row => row.owner.kind === 'COMPANY'
          ? row.owner.companyId === companyId : row.supplierCompanyId === companyId),
        purchaseOrders: pending, gtOrders: state.gtOrders.filter(row => row.companyId === companyId),
        receivables: state.receivables.filter(row => row.companyId === companyId),
        payables: state.payables.filter(row => row.companyId === companyId), ledgerBalances: balances,
        channels: openingChannels && { ...ownerChannels, onlineOrders: openingChannels.onlineOrders.map(order =>
          Object.fromEntries(Object.keys(OwnerOnlineOrderSchema.shape).map(key => [key, order[key as keyof typeof order]]))) },
        risk: risk?.success ? risk.data : undefined,
      })
      const tuning = content.npcCardTuning
      const previous = tuning && state.scoring?.weeks.find(row => row.round === state.round - 1)?.companies
        .find(row => row.companyId === companyId)
      const share = state.publicSignals.find(row => row.companyId === companyId)?.marketShareBps
      // Only our completed sell-out and public share cross the boundary, never another company's scoring inputs.
      const cardObservation = previous && share != null ? { round: state.round - 1,
        shelfValueSold: previous.shelfValueSold, marketShareBps: share } : undefined
      let opening: ReturnType<typeof riskOpening> | undefined
      offer(decideChannelRiskCommands({ state: owner, content: publicContent, baseCommands: commands,
        cashHeadroomVnd: money(budget.cash), cardTuning: tuning, cardObservation }, rng, { validate,
        legalTargets: cardId => {
          if (!tuning || !config || !content.risk || !state.riskState) return { targets: [], hiddenCount: 0 }
          opening ??= riskOpening(state, config, content, operationsFromContent(content, state))
          return legalTargets(opening, companyId, cardId, tuning.defenseBandThresholds)
        } }))
    }
  }
  const sector = content.sector && state.sectorState?.companies.find(row => row.companyId === companyId)
  const weeksRemaining = (config?.weeks ?? 12) - state.round + 1
  if (sector && content.sector && config && state.round % 4 === 0 && weeksRemaining >= 12) {
    const day = (state.round - 1) * 7 + 1
    const history = state.scoring?.weeks.filter(row => row.round >= state.round - 4 && row.round < state.round)
      .flatMap(row => row.companies.filter(own => own.companyId === companyId)) ?? []
    if (!history.length) return commands
    // shortcut: own report profit proxies operating contribution; split recurring/one-off costs when owner report lines exist.
    const stay = SignedMoneyVndSchema.parse(Number(history.reduce((sum, row) => sum + BigInt(row.netProfitVnd), 0n) / BigInt(history.length)))
    const ownProxy = publicSeatContribution(publicContent, company.regionId!, company.categoryId!)
    if (ownProxy === null || ownProxy <= 0) return commands
    // Floor 0.5 without an investment margin measured ~1 pivot/match and 21.4% sensible wins (16 seeds × 7 rotations, 52 weeks).
    const calibration = Math.max(0.5, Math.min(1, stay / ownProxy))
    // shortcut: full book value of owner-held stock is the liquidation-loss ceiling; refine when owner recovery quotes exist.
    const liquidationLossVnd = money([...state.inventoryLots.filter(row => row.owner.kind === 'COMPANY' && row.owner.companyId === companyId),
      ...(openingChannels?.ownedShelfLots ?? [])].reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd) + BigInt(row.costRemainderVnd), 0n))
    const headroom = replay(commands).cash
    offer(decideNpcSectorCommands({ company, sector, content: content.sector, day,
      reservedCashVnd: money(BigInt(company.cash) - (headroom > 0n ? headroom : 0n)),
      weeksRemaining, evaluationWeeks: params.paybackWeeks,
      publicFacts: { regionId: company.regionId!, observedDay: day, stayWeeklyContributionVnd: stay,
        candidates: sectorQuotes().flatMap(quote => {
          // Target = SETUP's fit-weighted public audience × catalogue margin, capacity/life-bounded, less starter wages and rent.
          const estimate = publicSeatContribution(publicContent, company.regionId!, quote.toCategoryId)
          if (estimate === null) return []
          return [{ targetCategoryId: quote.toCategoryId, targetStorageAvailable: true,
            costs: { refitVnd: quote.refitVnd, storageVnd: quote.storageVnd,
              openingStockVnd: quote.openingStockVnd, twoWeekOperatingVnd: quote.twoWeekOperatingVnd },
            weeklyContributionVnd: SignedMoneyVndSchema.parse(Math.floor(estimate * calibration)), liquidationLossVnd }]
        }) } }))
  }
  return commands
}

function techEstimates(state: MatchState, company: Company,
  content: ReturnType<typeof PublicContentSchema.parse>): NpcTechPolicyInput['estimates'] {
  if (!content.tech) return []
  const sales = state.recentSales.filter(row => row.supplierCompanyId === company.id
    && row.day > (state.round - 2) * 7 && row.day <= (state.round - 1) * 7)
  const freight = money(sales.reduce((sum, row) => sum + BigInt(row.qty) * BigInt(content.logisticsPerPackVnd ?? 300), 0n))
  const orders = state.gtOrders.filter(row => row.companyId === company.id && company.partnerOutletIds.includes(row.outletId))
  const stock = state.inventoryLots.filter(row => row.owner.kind === 'COMPANY' && row.owner.companyId === company.id
    && row.expiryDay >= (state.round - 1) * 7 + 1 && orders.some(order => order.skuId === row.skuId))
  const requests = orders.reduce((sum, row) => sum + BigInt(row.remainingQty), 0n)
  const stocked = stock.reduce((sum, row) => sum + BigInt(row.qty), 0n)
  const pick = money(company.workforce.filter(row => row.role === 'warehouse' && row.effectiveDay <= (state.round - 1) * 7 + 1)
    .reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(content.roles.find(role => role.role === 'warehouse')!.dailyCapacity) * 7n, 0n))
  const salesCapacity = company.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= (state.round - 1) * 7 + 1)
    .reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(content.roles.find(role => role.role === 'sales')!.dailyCapacity), 0n)
  const reachable = company.partnerOutletIds.length ? requests * salesCapacity / BigInt(company.partnerOutletIds.length) : 0n
  const demand = money([requests, stocked, reachable].reduce((min, value) => value < min ? value : min))
  const contribution = orders.reduce((sum, order) => {
    const offers = content.suppliers.flatMap(row => row.offers).filter(row => row.skuId === order.skuId)
    if (!offers.length) return sum
    const cost = Math.min(...offers.map(row => row.unitCostVnd)) + (content.logisticsPerPackVnd ?? 300)
    return sum + BigInt(order.remainingQty) * BigInt(Math.max(0, order.wholesalePriceVnd - cost))
  }, 0n)
  return content.tech.products.flatMap(product => {
    const family = content.tech!.families.find(row => row.id === product.familyId)!
    if (family.kind !== 'PASSIVE' || !['wms', 'tms'].includes(family.id)) return []
    const benefits = family.stars.map(star => {
      const after = applySupplyPassiveEffects({ effects: star.effects.filter(row => row.metric === 'pick_capacity' || row.metric === 'transport_cost'),
        caps: content.tech!.rules.caps, bases: { processLossPacks: 0, theftLossPacks: 0, expiredLossPacks: 0,
          warehousePickCapacityPacks: pick, otherFulfilmentCapacityPacks: demand, variableFreightVnd: freight,
          fixedFreightVnd: 0, warehouseCostVnd: 0, variableAdminVnd: 0, fixedWagesVnd: 0, adminWorkloadUnits: 0, supplierDelayRiskBps: 0 } })
      const extra = Math.max(0, after.fulfilmentCapacityPacks - Math.min(pick, demand))
      return money(BigInt(freight - after.variableFreightVnd) + (requests ? contribution * BigInt(extra) / requests : 0n))
    }) as [number, number, number]
    return [{ productId: product.id, grossWeeklyBenefitVnd: benefits }]
  })
}
