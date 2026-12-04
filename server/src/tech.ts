import { ResearchOwnerViewSchema, RiskOwnerProjectionSchema, TechCommandSchema, TechFeatureSchema, TechOwnerProjectionSchema } from '@tc/contracts'
import type { Content, MatchConfig, MatchState, ResearchOwnerView, RiskOwnerProjection, SectorOwnerView, TechOwnerProjection, ValidatedCommand } from '@tc/contracts'
import { applyTechCommand, availableCash, getSectorOwnerView, lockSectorSwitch, operationsFromContent, riskFixedReserve, riskOpening, riskPremium, sectorLockInput, techEffects, type TechContext } from '@tc/sim-core'

function techContext(state: MatchState, config: MatchConfig, content: Content, companyId: string): TechContext {
  const channels = state.channelsState?.companies.find(row => row.companyId === companyId)
  return { seed: config.seed, content: content.tech!, durationWeeks: state.techState!.durationWeeks,
    research: state.researchState && content.research ? { state: state.researchState, content: content.research } : undefined,
    business: { company: state.companies.find(row => row.id === companyId)!, content,
      channels: channels && { companyId,
        // The validator activates signed commitments before checking this week's exposure.
        retailSites: channels.retailSites.map(row => row.status === 'BUILDING' && row.activationWeek <= state.round ? { ...row, status: 'OPEN' as const } : row),
        onlineChannels: channels.onlineChannels.map(row => row.status === 'BUILDING' && row.activationWeek <= state.round ? { ...row, status: 'OPEN' as const } : row),
      },
    },
  }
}

/** Explicit allowlist: no match-wide slices or future engine-only fields cross the owner boundary. */
export function techOwnerProjection(state: MatchState, config: MatchConfig, content: Content, companyId: string): TechOwnerProjection | undefined {
  const own = state.techState?.companies.find(company => company.companyId === companyId)
  if (!own || !content.tech || !state.techState) return undefined
  const company: TechOwnerProjection['company'] = {
    companyId: own.companyId, capacityLevel: own.capacityLevel, capacityUpgradeWeek: own.capacityUpgradeWeek,
    everOwnedActiveFamilies: own.everOwnedActiveFamilies.slice(),
    products: own.products.map(product => ({
      productId: product.productId, familyId: product.familyId, vendorId: product.vendorId, stars: product.stars,
      purchasePaymentsVnd: product.purchasePaymentsVnd.slice(), equipped: product.equipped,
      lastUpkeepWeek: product.lastUpkeepWeek, suspendedFromWeek: product.suspendedFromWeek,
      arrears: product.arrears.map(arrear => ({ payableId: arrear.payableId, week: arrear.week, outstandingVnd: arrear.outstandingVnd })),
    })),
    shop: {
      week: own.shop.week, rerollsUsed: own.shop.rerollsUsed, lockedForWeek: own.shop.lockedForWeek,
      focusProductId: own.shop.focusProductId, focusMisses: own.shop.focusMisses,
      offers: own.shop.offers.map(offer => {
        const generation = { offerId: offer.offerId, slot: offer.slot, generatedWeek: offer.generatedWeek, refreshIndex: offer.refreshIndex }
        return offer.status === 'EMPTY' ? { ...generation, status: offer.status, reason: offer.reason }
          : { ...generation, status: offer.status, productId: offer.productId, targetStars: offer.targetStars, priceVnd: offer.priceVnd }
      }),
    },
  }
  const ctx = techContext(state, config, content, companyId)
  const resolved = techEffects(ctx, company, { receivables: state.receivables, dmsState: state.dmsState, content })
  company.shop.offers = company.shop.offers.map(offer => {
    if (offer.status !== 'AVAILABLE') return offer
    try {
      // Keep unaffordable prices visible; replay only checks eligibility, never spends real cash.
      applyTechCommand(ctx, company, { type: 'BUY_OFFER', offerId: offer.offerId, equip: false }, Number.MAX_SAFE_INTEGER)
      return offer
    } catch {
      return { offerId: offer.offerId, slot: offer.slot, generatedWeek: offer.generatedWeek,
        refreshIndex: offer.refreshIndex, status: 'EMPTY', reason: 'INVALIDATED' }
    }
  })
  return TechOwnerProjectionSchema.parse({ company,
    features: TechFeatureSchema.options.map(feature => ({ feature, enabled:
      ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) || resolved.activeProducts.some(product => {
        const family = content.tech!.families.find(family => family.id === product.familyId)!
        return family.kind === 'ACTIVE' && family.stars.slice(0, product.stars).some(star => star.features.includes(feature))
      }),
    })),
    vendors: resolved.vendors.map(vendor => ({ vendorId: vendor.vendorId, count: vendor.count, activeThreshold: vendor.activeThreshold,
      effects: vendor.effects.map(effect => ({
        metric: effect.metric, scope: effect.scope, operation: effect.operation, value: effect.value, cap: effect.cap, source: effect.source,
        applies: effect.applies, ...(effect.reason ? { reason: effect.reason } : {}),
        requires: { equippedFamilyIds: effect.requires.equippedFamilyIds.map(family => family),
          minHistoryWeeks: effect.requires.minHistoryWeeks, minPaidActiveApps: effect.requires.minPaidActiveApps },
      })),
    })),
  })
}

/** History access follows effective equipment, not merely an owned or unpaid DWH license. */
export function researchOwnerProjection(state: MatchState, config: MatchConfig, content: Content, companyId: string,
  tech: TechOwnerProjection | undefined): ResearchOwnerView | undefined {
  const research = state.researchState?.companies.find(row => row.companyId === companyId)
  if (!research || !state.researchState || !content.research) return undefined
  const dwh = tech && content.tech ? techEffects(techContext(state, config, content, companyId), tech.company)
    .activeProducts.find(product => product.familyId === 'dwh') : undefined
  const windowWeeks = dwh ? content.research.historyWeeksByStar[dwh.stars - 1]! : 1
  return ResearchOwnerViewSchema.parse({
    matchId: state.researchState.matchId, companyId, throughRound: state.researchState.throughRound, windowWeeks,
    history: !dwh && research.latestFreeRow ? [research.latestFreeRow]
      : research.history.filter(row => row.round > state.researchState!.throughRound - windowWeeks),
  })
}

/** Only the requesting company's stored transition and pinned content quotes cross this boundary. */
export function sectorOwnerProjection(state: MatchState, config: MatchConfig, content: Content, companyId: string): SectorOwnerView | undefined {
  const company = state.companies.find(row => row.id === companyId)
  if (!company || !content.sector || !state.sectorState?.companies.some(row => row.companyId === companyId)) return undefined
  let cash = availableCash(state, company, state.financeState?.companies.find(row => row.companyId === companyId))
  if (state.riskState && content.risk && state.phase === 'PREPARE') {
    cash -= riskFixedReserve(state, company, content)
    cash -= BigInt(riskPremium(state, company, content, cash, operationsFromContent(content, state)).premiumVnd)
  }
  const reserved = BigInt(company.cash) - (cash > 0n ? cash : 0n)
  // shortcut: non-tech draft reservations need an engine preview result; this covers stored obligations and previewed cash spending.
  return getSectorOwnerView(state, companyId, content, config, undefined, Number(reserved))
}

/** Never expose the secret hazard schedule, untraced incoming cards or rival private state. */
export function riskOwnerProjection(state: MatchState, config: MatchConfig, content: Content, companyId: string): RiskOwnerProjection | undefined {
  const stored = state.riskState?.companies.find(row => row.companyId === companyId)
  if (!stored || !state.riskState || !content.risk) return undefined
  const operations = operationsFromContent(content, state)
  const own = state.phase === 'PREPARE'
    ? riskOpening(state, config, content, operations).state.companies.find(row => row.companyId === companyId)!
    : stored
  const asOfDay = state.phase === 'SETUP' ? 0 : (state.phase === 'PREPARE' ? state.round - 1 : state.round) * 7
  const resolutions = state.riskState.cardResolutions.filter(row => row.round <= state.round)
  const traced = resolutions.filter(row => row.traced)
  const tracedIds = new Set(traced.map(row => row.id))
  const incidents = own.incidents.map((incident, index) => {
    if (incident.source.kind !== 'CARD' || tracedIds.has(incident.source.playId)) return incident
    // Engine play ids encode the attacker; owner-local references must not identify untraced attempts.
    const id = `incoming_${Math.floor(incident.startedDay / 7) + 1}_${index}`
    return { ...incident, id, source: { ...incident.source, playId: id } }
  })
  return RiskOwnerProjectionSchema.parse({ ...own, incidents,
    matchWeeks: config.weeks, asOfRound: state.round, asOfDay, settings: state.riskState.settings,
    // shortcut: public targets and estimates require calibrated engine projection inputs, not invented defense/risk bands.
    targets: [], estimates: [],
    outgoingCards: resolutions.filter(row => row.attackerCompanyId === companyId),
    warnings: (operations?.risk?.warnings ?? []).filter(row => row.issuedRound === state.round && row.forRound <= config.weeks),
    seasonWindows: state.riskState.seasonWindows,
    traceNotices: traced.map(row => ({ round: row.round, attackerCompanyId: row.attackerCompanyId, cardId: row.cardId })),
  })
}

/** Preview a validated commitment, never preparation days, readiness, settlement or completion. */
export function previewSectorDraft(state: MatchState, config: MatchConfig, content: Content, companyId: string,
  commands: ValidatedCommand[]): MatchState {
  const command = commands.find(row => row.companyId === companyId && row.command.type === 'SWITCH_SECTOR')?.command
  if (command?.type !== 'SWITCH_SECTOR') return state
  const company = state.companies.find(row => row.id === companyId)!
  const step = lockSectorSwitch(sectorLockInput(state, company, command.targetCategoryId, content, config, BigInt(company.cash)))
  return { ...state, companies: state.companies.map(row => row.id === companyId ? step.company : row),
    sectorState: { ...state.sectorState!, day: Math.max(state.sectorState!.day, step.sector.activeProject!.committedDay),
      companies: state.sectorState!.companies.map(row => row.companyId === companyId ? step.sector : row) } }
}

/** Replay only engine-accepted tech actions; reservations validate spending but are not cash payments. */
export function previewTechDraft(state: MatchState, config: MatchConfig, content: Content, companyId: string,
  commands: ValidatedCommand[]): MatchState {
  const own = state.companies.find(company => company.id === companyId)!
  let tech = state.techState?.companies.find(company => company.companyId === companyId)
  if (!tech || !state.techState || !content.tech) return state
  let cash = own.cash
  const ctx = techContext(state, config, content, companyId)
  for (const { command } of commands) {
    const parsed = TechCommandSchema.safeParse(command)
    if (!parsed.success) continue
    const step = applyTechCommand(ctx, tech, parsed.data, cash)
    tech = step.company
    cash = step.cashVnd
  }
  return { ...state, companies: state.companies.map(company => company.id === companyId ? { ...company, cash } : company),
    techState: { ...state.techState, companies: state.techState.companies.map(company => company.companyId === companyId ? tech! : company) } }
}
