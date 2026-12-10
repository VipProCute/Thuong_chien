import { describe, expect, it, vi } from 'vitest'
import {
  ChannelCommandSchemas, RiskCommandSchemas, CommandSchema, CompanyChannelStateSchema, OwnerMatchStateSchema, PublicContentSchema, fixtureBetaContent, fixtureBetaMatchState,
  type Command, type CompanyChannelState, type CompanyProfile, type CommandValidationResult,
} from '@tc/contracts'
import { decideChannelRiskCommands, decideChannelRiskCommandsValidated, type NpcChannelRiskInput, type NpcChannelRiskAccess } from '../src/npc/channel-risk-policy.ts'
import { createRng } from '../src/rng/index.ts'
import { dispatchOnlineOrder, openOnlineChannel } from '../src/channels/online.ts'
import { resolveSiteOpenings } from '../src/channels/sites.ts'
import { getDisruptionCardRejection, type DisruptionCardContext } from '../src/risk/cards.ts'
import { counterWindowFor, legalTargets, planCardRound } from '../src/risk/intelligence.ts'
import { setInventoryInsurance } from '../src/risk/insurance.ts'
import { validateCommands } from '../src/validate.ts'

const profiles = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'SERVICE_CHAMPION', 'BRAND_BUILDER', 'LEAN_OPERATOR', 'BALANCED'] as const
const ids = ['company_player', ...profiles.map((_, index) => `npc${index + 1}`)]
const bandRule = { mediumMinScore: 2, thickMinScore: 5 }
// Synthetic calibration only: production B-8 coefficients and fulfilment costs remain to measure.
const tuning = {
  costThresholdBps: { COST_LEADER: 100_000, COVERAGE_BUILDER: 40_000, DIGITAL_OPTIMIZER: 10_000,
    SERVICE_CHAMPION: 50_000, BRAND_BUILDER: null, LEAN_OPERATOR: 80_000, BALANCED: 60_000 },
  defenseDamageBps: { thin: 10_000, medium: 5000, thick: 1000 },
}
function fixture(companyId = 'npc3', profile: CompanyProfile = 'DIGITAL_OPTIMIZER', round = 8): NpcChannelRiskInput {
  const { cohorts: _cohorts, market: _market, events: _events, eventRules: _eventRules, onlineReach: _reach, ...publicContent } = structuredClone(fixtureBetaContent)
  const content = PublicContentSchema.parse(publicContent)
  content.skus[0]!.shelfPriceVnd = 1_000_000 // Synthetic profitable basket isolates legality/risk tests from the ROI rejection cases below.
  content.channels!.onlineChannels.forEach(row => {
    row.weeklyFixedVnd ??= 0
    row.fulfilment = { packingPerOrderVnd: 3000, sellerShippingPerOrderVnd: 9000, returnHandlingPerOrderVnd: 4000,
      returnRateBps: 0, returnDelayDays: 3, newCustomerMarketingPerOrderVnd: 12_000, deliveryDays: 2 }
  })
  const company = { ...structuredClone(fixtureBetaMatchState.companies[0]!), id: companyId, profile, cash: 500_000_000 }
  const competitors = ids.filter(id => id !== companyId).map(id => ({ companyId: id, name: id,
    regionId: company.regionId, categoryId: company.categoryId, observedPrices: [], marketShareBps: 1250, activeOutletCount: 3 }))
  const risk = {
    companyId, lastCardRound: null, shieldThroughRound: 0, lastMajorIncidentRound: null, counterWindow: counterWindowFor(round - 1, []), incidents: [],
    insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] },
    matchWeeks: 52, asOfRound: round - 1, asOfDay: (round - 1) * 7,
    settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false },
    targets: [], estimates: [], outgoingCards: [], warnings: [], seasonWindows: [], traceNotices: [],
  }
  const state = OwnerMatchStateSchema.parse({
    matchId: fixtureBetaMatchState.matchId, contentVersion: content.contentVersion, round, phase: 'PREPARE', phaseDeadline: 1, version: 0,
    company, competitors, inventoryLots: fixtureBetaMatchState.inventoryLots.map(lot => ({ ...lot,
      owner: { kind: 'COMPANY', companyId }, location: { kind: 'WAREHOUSE', companyId, regionId: company.regionId } })),
    purchaseOrders: [], gtOrders: [], receivables: [], payables: [],
    ledgerBalances: { ...fixtureBetaMatchState.ledgerBalances[0], companyId }, weeks: 52,
    channels: { companyId, retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] }, risk,
  })
  return {
    state, content, cashHeadroomVnd: company.cash, baseCommands: [], cardTuning: structuredClone(tuning),
    previousReport: { matchId: state.matchId, companyId, round: round - 1,
      kpi: { cash: company.cash, profitLastWeek: 0, marketShareBps: 1250 }, alerts: [], clusterSku: [], revenue: 100_000_000,
      shelfValueSold: 100_000_000, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors },
  }
}
function cardContext(input: NpcChannelRiskInput): DisruptionCardContext {
  const state = input.state
  return {
    round: state.round, content: input.content.risk!, state: {
      settings: state.risk!.settings, cardResolutions: [], seasonWindows: [], hazardSchedule: [],
      companies: ids.map(companyId => ({ companyId, lastCardRound: companyId === state.company.id ? state.risk!.lastCardRound : null,
        shieldThroughRound: 0, lastMajorIncidentRound: null, counterWindow: counterWindowFor(state.round, []), incidents: [],
        insurance: { enabled: false, coveredRound: null, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] } })),
    }, companies: ids.map(companyId => ({ companyId, openingCashVnd: state.company.cash, cashVnd: state.company.cash,
      mandatoryObligationsVnd: 0, insolvent: false, exposures: ['digital_order_channel', 'd2c_web', 'vendor_app', 'business_endpoints'],
      affectedWeeklyVolumePacks: { channel_jam: 1000, web_break: 1000, malware: 1000, data_lock: 1000 }, counterEffects: [] })),
  }
}
type Gate = { stars: number; staff: number; requiredHandling: ('ambient' | 'frozen')[] }
const subsystemTypes = new Set<string>([...ChannelCommandSchemas, ...RiskCommandSchemas].map(schema => schema.shape.type.value))
// These pure-policy cases bind subsystem validators; the separate round-gate case tests current host support.
function accessFor(input: NpcChannelRiskInput, ctx = cardContext(input), gate: Gate = { stars: 2, staff: 5, requiredHandling: ['ambient'] }): NpcChannelRiskAccess {
  const companyId = input.state.company.id
  return {
    legalTargets: cardId => legalTargets(ctx, companyId, cardId, bandRule),
    validate: draft => {
      let channels = structuredClone(input.state.channels!) as CompanyChannelState
      let cash = input.state.company.cash
      let played = false
      const result: CommandValidationResult = { accepted: [], rejected: [] }
      const engine = { ...structuredClone(fixtureBetaMatchState), round: input.state.round, phase: 'PREPARE' as const,
        companies: [input.state.company], purchaseOrders: [], payables: [] }
      const fullContent = { ...fixtureBetaContent, channels: input.content.channels, risk: input.content.risk }
      const basic = validateCommands(engine, companyId, draft.filter(command => !subsystemTypes.has(command.type)), fullContent)
      if (basic.rejected.length) return basic
      for (const command of draft) {
        let reason = ''
        if (command.type === 'OPEN_ONLINE_CHANNEL') {
          const opened = openOnlineChannel({ channels, channelContent: input.content.channels!.onlineChannels, kind: command.kind,
            week: input.state.round, activeStars: { DMS: gate.stars, CRM: gate.stars }, cashVnd: cash })
          if (!opened.ok) reason = opened.reason
          else { channels = opened.channels; cash -= input.content.channels!.onlineChannels.find(row => row.kind === command.kind)!.setupVnd }
        } else if (command.type === 'OPEN_RETAIL_SITE') {
          const opening = resolveSiteOpenings({ seed: 1, week: input.state.round, rules: input.content.channels!.openingRules,
            sites: input.content.channels!.retailSites, openRegionIds: input.content.regions.filter(row => row.open).map(row => row.id),
            state: { companies: [channels] }, companies: [{ companyId, cashVnd: cash,
              activeStars: { DMS: gate.stars, ERP: gate.stars, TMS: gate.stars }, staffAvailable: gate.staff, staffRequired: 3, requiredHandling: gate.requiredHandling }],
            bids: [{ companyId, siteId: command.siteId, maxWeeklyRentVnd: command.maxWeeklyRentVnd }] })
          reason = opening.rejected[0]?.reason ?? ''
          if (!reason) { channels = opening.state.companies[0]; cash -= input.content.channels!.retailSites.find(row => row.id === command.siteId)!.openingCostVnd }
        } else if (command.type === 'PLAY_DISRUPTION_CARD') {
          reason = played ? 'DUPLICATE_CARD' : getDisruptionCardRejection({ ...ctx, companies: ctx.companies.map(row => row.companyId === companyId ? { ...row, cashVnd: cash } : row) },
            { id: 'test-card', attackerCompanyId: companyId, command }) ?? ''
          if (!reason) { cash -= input.content.risk!.cards.find(row => row.id === command.cardId)!.costVnd; played = true }
        } else if (command.type === 'SET_CHANNEL_MIX') {
          const online = input.content.channels!.onlineSkuEligibility.some(row => row.skuId === command.skuId && row.onlineAllowed)
          if ((command.ownedStoreBps > 0 && !channels.retailSites.some(row => row.status === 'OPEN' && row.activationWeek <= input.state.round))
            || (command.marketplaceBps > 0 && (!online || !channels.onlineChannels.some(row => row.kind === 'MARKETPLACE' && row.status === 'OPEN')))
            || (command.d2cBps > 0 && (!online || !channels.onlineChannels.some(row => row.kind === 'D2C' && row.status === 'OPEN' && row.activationWeek <= input.state.round)))) reason = 'UNAVAILABLE_CHANNEL'
        } else if (command.type === 'SET_INVENTORY_INSURANCE') {
          setInventoryInsurance(input.state.risk!.insurance, command.enabled, input.state.round)
        } else if (command.type === 'PLACE_PO') {
          cash -= command.qty * fullContent.suppliers.find(row => row.id === command.supplierId)!.offers.find(row => row.skuId === command.skuId)!.unitCostVnd
        }
        if (cash < 0) reason = 'FUNDS'
        if (reason) result.rejected.push({ command, reason })
        else result.accepted.push({ companyId, command })
      }
      return result
    },
  }
}
const decide = (input: NpcChannelRiskInput, seed = 1, access = accessFor(input)) => decideChannelRiskCommands(input, createRng(seed), access)

describe('NPC public channel/risk policy', () => {
  it('ERROR validated policy avoids repeated projections but preserves commands, RNG and envelope checks seed=7 week=8', () => {
    const input = fixture()
    const access: NpcChannelRiskAccess = { legalTargets: () => ({ targets: [], hiddenCount: 0 }),
      validate: draft => ({ accepted: draft.map(command => ({ companyId: input.state.company.id, command })), rejected: [] }) }
    const ownerRun = vi.spyOn(OwnerMatchStateSchema._zod, 'run')
    const contentRun = vi.spyOn(PublicContentSchema._zod, 'run')
    try {
      const publicRng = createRng(7), internalRng = createRng(7)
      const expected = decideChannelRiskCommands(input, publicRng, access)
      expect(ownerRun).toHaveBeenCalledTimes(1)
      expect(contentRun).toHaveBeenCalledTimes(1)
      ownerRun.mockClear(); contentRun.mockClear()
      expect(decideChannelRiskCommandsValidated(input, internalRng, access)).toEqual(expected)
      expect(internalRng.nextU32()).toBe(publicRng.nextU32())
      expect(ownerRun).not.toHaveBeenCalled()
      expect(contentRun).not.toHaveBeenCalled()
      expect(() => decideChannelRiskCommandsValidated({ ...input, cashHeadroomVnd: -1 }, createRng(7), access)).toThrow()
      expect(() => decideChannelRiskCommandsValidated({ ...input, cardObservation: { round: 8,
        shelfValueSold: 0, marketShareBps: 0 } }, createRng(7), access)).toThrow('previous week')
    } finally { vi.restoreAllMocks() }
  })

  it('ERROR public policy revalidates mutated owner/content and rejects hidden inputs seed=7 week=8', () => {
    const input = fixture()
    const access: NpcChannelRiskAccess = { legalTargets: () => ({ targets: [], hiddenCount: 0 }),
      validate: () => ({ accepted: [], rejected: [] }) }
    decideChannelRiskCommands(input, createRng(7), access)
    input.state.ledgerBalances.companyId = 'foreign'
    expect(() => decideChannelRiskCommands(input, createRng(7), access)).toThrow('Foreign company balances')
    input.state.ledgerBalances.companyId = input.state.company.id
    input.content.regions[0]!.weeklyRentVnd = -1
    expect(() => decideChannelRiskCommands(input, createRng(7), access)).toThrow()
    input.content.regions[0]!.weeklyRentVnd = 0
    expect(() => decideChannelRiskCommands({ ...input,
      content: { ...input.content, onlineReach: [] } } as never, createRng(7), access)).toThrow()
  })

  it('ERROR round-gate seed=1 week=8: resolved online mix is supported; site tech and unwired risk still fail closed', () => {
    const input = fixture()
    const companyId = input.state.company.id
    const engine = { ...structuredClone(fixtureBetaMatchState), round: input.state.round, phase: 'PREPARE' as const,
      companies: [input.state.company], purchaseOrders: [], payables: [], channelsState: { companies: [CompanyChannelStateSchema.parse(input.state.channels)] } }
    const content = { ...fixtureBetaContent, channels: input.content.channels, risk: input.content.risk }
    const access: NpcChannelRiskAccess = { legalTargets: accessFor(input).legalTargets,
      validate: draft => validateCommands(engine, companyId, draft, content) }
    const commands = decide(input, 1, access)
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands.some(row => row.type === 'OPEN_RETAIL_SITE' || row.type === 'PLAY_DISRUPTION_CARD'
      || row.type === 'SET_INVENTORY_INSURANCE')).toBe(false)
    expect(commands.some(row => row.type === 'SET_CHANNEL_MIX' && row.marketplaceBps > 0)).toBe(true)
    expect(access.validate(commands).rejected).toEqual([])
    expect(access.validate([{ type: 'OPEN_RETAIL_SITE', siteId: input.content.channels!.retailSites[0].id, maxWeeklyRentVnd: 1_000_000 }]).rejected).toHaveLength(1)
    expect(access.validate([{ type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 5000, ownedStoreBps: 0, marketplaceBps: 5000, d2cBps: 0 }]).rejected).toEqual([])
  })

  it('ERROR opens legal online/sites, prices and mixes only active channels, and enrols insurance seed=1 week=8', () => {
    const input = fixture()
    const commands = decide(input)
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
    expect(commands.some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(true)
    expect(commands).toContainEqual({ type: 'SET_INVENTORY_INSURANCE', enabled: true })
    expect(commands).toContainEqual({ type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 5000, ownedStoreBps: 0, marketplaceBps: 5000, d2cBps: 0 })
    expect(commands.some(row => row.type === 'SET_ONLINE_PRICE' && row.kind === 'D2C')).toBe(false)
    expect(accessFor(input).validate(commands).rejected).toEqual([])
  })

  it('ERROR negative one-pack marketplace economics block opening despite cash seed=1 week=8', () => {
    const input = fixture()
    input.content.skus[0]!.shelfPriceVnd = 6500
    input.content.suppliers[0]!.offers[0]!.unitCostVnd = 3600
    const commands = decide(input)
    expect(commands).not.toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands.some(row => row.type === 'SET_CHANNEL_MIX' && row.marketplaceBps > 0)).toBe(false)
  })

  it('ERROR positive contribution opens but fixed fees and landed freight are not free seed=1 week=8', () => {
    const input = fixture()
    const market = input.content.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
    input.content.skus[0]!.shelfPriceVnd = 30_000
    market.weeklyFixedVnd = 50_000
    // 10 one-pack orders × (30000 - 5400 - 7300 - 12000) = 53000 before fixed fees.
    expect(decide(input)).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    market.weeklyFixedVnd = 53_000
    expect(decide(input)).not.toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    market.weeklyFixedVnd = 0
    input.content.logisticsPerPackVnd = 20_000
    expect(decide(input)).not.toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    input.content.logisticsPerPackVnd = 300
    input.content.skus.push({ ...input.content.skus[0]!, id: 'unsupplied' })
    input.content.channels!.onlineSkuEligibility.push({ ...input.content.channels!.onlineSkuEligibility[0]!, skuId: 'unsupplied' })
    input.content.skus[0]!.shelfPriceVnd = 6500
    expect(decide(input).some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
  })

  it('ERROR own zero sell-out and picking capacity can veto a public-demand opening seed=1 week=8', () => {
    const input = fixture()
    input.previousReport!.clusterSku = [{ clusterId: 'factory_gate', skuId: 'noodle_cup', delivered: 0,
      shelfSold: 0, warehouseStock: 100, shelfStock: 0, stockoutDays: 0 }]
    expect(decide(input).some(row => row.type === 'OPEN_ONLINE_CHANNEL' || row.type === 'OPEN_RETAIL_SITE')).toBe(false)
    input.previousReport!.clusterSku = []
    input.state.company.workforce = input.state.company.workforce.filter(row => row.role !== 'warehouse')
    expect(decide(input).some(row => row.type === 'OPEN_ONLINE_CHANNEL' || row.type === 'OPEN_RETAIL_SITE')).toBe(false)
  })

  it('ERROR channel ROI money overflow is rejected even without risk enabled seed=1 week=8', () => {
    const input = fixture(), access = accessFor(input)
    delete input.state.risk
    input.content.skus[0]!.shelfPriceVnd = 1_000_000_000_000_000
    expect(() => decide(input, 1, access)).toThrow('overflow')
  })

  it('ERROR D2C marketing and returns count against weekly contribution seed=1 week=8', () => {
    const input = fixture()
    input.content.skus[0]!.shelfPriceVnd = 30_000
    const direct = input.content.channels!.onlineChannels.find(row => row.kind === 'D2C')!
    direct.weeklyFixedVnd = 0
    expect(decide(input)).not.toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
    direct.fulfilment.newCustomerMarketingPerOrderVnd = 0
    expect(decide(input)).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
    direct.fulfilment.returnRateBps = 10_000
    expect(decide(input)).not.toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
  })

  it('ERROR owned store needs shelf contribution above its full fixed cash cost seed=1 week=8', () => {
    const input = fixture()
    const site = input.content.channels!.retailSites[0]!
    input.content.skus[0]!.shelfPriceVnd = 120_000
    expect(decide(input).some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(false)
    site.weeklyFixedCashCostVnd = site.weeklyRentVnd
    expect(decide(input).some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(true)
    site.dailyServiceCapacityPacks = 1
    expect(decide(input).some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(false)
  })

  it('ERROR negative expected open channels get zero mix without close commands seed=1 week=8', () => {
    const input = fixture()
    const companyId = input.state.company.id
    const site = input.content.channels!.retailSites[0]!
    input.state.channels!.onlineChannels = [
      { companyId, kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null },
      { companyId, kind: 'D2C', status: 'OPEN', openedWeek: 1, activationWeek: 2, closedWeek: null },
    ]
    input.state.channels!.retailSites = [{ companyId, siteId: site.id, status: 'OPEN', signedWeek: 1, activationWeek: 2,
      closedWeek: null, openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }]
    input.state.channels!.channelMix = [{ skuId: 'noodle_cup', gtBps: 2500, ownedStoreBps: 2500, marketplaceBps: 2500, d2cBps: 2500 }]
    input.content.skus[0]!.shelfPriceVnd = 6500
    const commands = decide(input)
    expect(commands).toContainEqual({ type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 10_000, ownedStoreBps: 0, marketplaceBps: 0, d2cBps: 0 })
    expect(commands.some(row => row.type === 'CLOSE_ONLINE_CHANNEL' || row.type === 'CLOSE_RETAIL_SITE')).toBe(false)
  })

  it('ERROR own dispatched baskets can establish positive economics without assuming large cold-start orders seed=1 week=8', () => {
    const input = fixture()
    input.content.skus[0]!.shelfPriceVnd = 12_000
    const companyId = input.state.company.id
    input.state.channels!.onlineChannels = [{ companyId, kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
    input.state.channels!.onlinePrices = [{ skuId: 'noodle_cup', kind: 'MARKETPLACE', priceVnd: 12_000 }]
    expect(decide(input).some(row => row.type === 'SET_CHANNEL_MIX' && row.marketplaceBps > 0)).toBe(false)
    const dispatched = dispatchOnlineOrder({ channels: CompanyChannelStateSchema.parse(input.state.channels),
      inventoryLots: input.state.inventoryLots, channelContent: input.content.channels!.onlineChannels,
      eligibility: input.content.channels!.onlineSkuEligibility, day: 43, cashVnd: input.state.company.cash,
      pickingRemainingPacks: 1000, rotation: 'FEFO', consumedDemandOriginIds: [],
      order: { id: 'own-order', kind: 'MARKETPLACE', payment: 'PLATFORM', cohortId: 'factory_households',
        demandOriginId: 'own-demand', newCustomer: false, lines: [{ skuId: 'noodle_cup', qty: 10 }] } })
    expect(dispatched.ok).toBe(true)
    if (!dispatched.ok) return
    const { cohortId: _cohort, demandOriginId: _origin, ...ownOrder } = dispatched.order
    input.state.channels!.onlineOrders = [ownOrder]
    expect(decide(input).some(row => row.type === 'SET_CHANNEL_MIX' && row.marketplaceBps > 0)).toBe(true)
  })

  it('ERROR profitable channel never grants a loss-making SKU a share seed=1 week=8', () => {
    const input = fixture()
    input.content.skus.push({ ...input.content.skus[0]!, id: 'bad', shelfPriceVnd: 6500 })
    input.content.suppliers[0]!.offers.push({ ...input.content.suppliers[0]!.offers[0]!, skuId: 'bad' })
    input.content.channels!.onlineSkuEligibility.push({ ...input.content.channels!.onlineSkuEligibility[0]!, skuId: 'bad' })
    const commands = decide(input)
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands).toContainEqual({ type: 'SET_CHANNEL_MIX', skuId: 'bad', gtBps: 10_000, ownedStoreBps: 0, marketplaceBps: 0, d2cBps: 0 })
  })

  it('ERROR manual tech, staff and storage gates are shared, not bypassed seed=2 week=8', () => {
    const input = fixture()
    for (const gate of [{ stars: 0, staff: 5, requiredHandling: ['ambient'] as const },
      { stars: 2, staff: 0, requiredHandling: ['ambient'] as const }, { stars: 2, staff: 5, requiredHandling: ['frozen'] as const }]) {
      const access = accessFor(input, cardContext(input), { ...gate, requiredHandling: [...gate.requiredHandling] })
      const commands = decide(input, 2, access)
      expect(commands.some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(false)
      if (!gate.stars) expect(commands).not.toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
      expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
      expect(access.validate(commands).rejected).toEqual([])
    }
  })

  it('ERROR unresolved online costs and ineligible SKUs never become free online business seed=1 week=8', () => {
    const input = fixture()
    input.content.channels!.onlineChannels.forEach(row => { row.fulfilment.sellerShippingPerOrderVnd = null })
    expect(decide(input).some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    input.content.channels!.onlineSkuEligibility[0].onlineAllowed = false
    input.content.channels!.onlineSkuEligibility[0].categoryId = 'C06'
    const commands = decide(input)
    expect(commands.some(row => row.type === 'OPEN_ONLINE_CHANNEL' || row.type === 'SET_ONLINE_PRICE')).toBe(false)
    expect(commands.find(row => row.type === 'SET_CHANNEL_MIX')).toMatchObject({ gtBps: 10_000, marketplaceBps: 0, d2cBps: 0 })
  })

  it('ERROR zero headroom preserves cash and cumulative base draft rejections cannot slip through seed=1 week=8', () => {
    const input = fixture()
    input.cashHeadroomVnd = 0
    const commands = decide(input)
    expect(commands.some(row => row.type === 'PLAY_DISRUPTION_CARD' || row.type === 'OPEN_RETAIL_SITE')).toBe(false)
    expect(commands).not.toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
    const calls: Command[][] = []
    input.baseCommands = [{ type: 'SET_PRICE_INDEX', indexBps: 10_000 }]
    const access = accessFor(input)
    const rejecting: NpcChannelRiskAccess = { ...access, validate: draft => {
      calls.push(draft)
      return { accepted: [], rejected: [{ command: draft[0], reason: 'base no longer legal' }] }
    } }
    expect(decide(input, 1, rejecting)).toEqual([])
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every(draft => draft[0].type === 'SET_PRICE_INDEX')).toBe(true)
  })

  it('ERROR profile aggression uses expected damage, public bands, overlap and no human preference seed=7 week=8', () => {
    const input = fixture()
    expect(decide(input, 7).filter(row => row.type === 'PLAY_DISRUPTION_CARD')).toHaveLength(1)
    input.state.company.profile = 'BRAND_BUILDER'
    expect(decide(input, 7).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    input.state.company.profile = 'COST_LEADER'
    expect(decide(input, 7).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    input.state.company.profile = 'DIGITAL_OPTIMIZER'
    input.cardTuning!.defenseDamageBps = { thin: 0, medium: 0, thick: 0 }
    expect(decide(input, 7).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    input.cardTuning = structuredClone(tuning)
    input.state.competitors.forEach(row => { row.regionId = 'other' })
    expect(decide(input, 7).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    input.state.competitors[0].regionId = input.state.company.regionId
    const play = decide(input, 7).find(row => row.type === 'PLAY_DISRUPTION_CARD')
    expect(play).toMatchObject({ targetCompanyId: input.state.competitors[0].companyId })
    input.state.competitors[0].name = 'An NPC, not a human'
    expect(decide(input, 7).find(row => row.type === 'PLAY_DISRUPTION_CARD')).toEqual(play)
  })

  it('ERROR legalTargets shields/exposures/insolvency and card cooldowns are respected seed=1 week=8', () => {
    const input = fixture()
    const ctx = cardContext(input)
    ctx.state.companies.forEach(row => { if (row.companyId !== input.state.company.id) row.shieldThroughRound = 8 })
    expect(decide(input, 1, accessFor(input, ctx)).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    ctx.state.companies.forEach(row => { row.shieldThroughRound = 0 })
    ctx.companies.forEach(row => { if (row.companyId !== input.state.company.id) row.insolvent = true })
    expect(decide(input, 1, accessFor(input, ctx)).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    const later = fixture('npc3', 'DIGITAL_OPTIMIZER', 9)
    later.state.risk!.lastCardRound = 8
    expect(decide(later).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    const early = fixture('npc3', 'DIGITAL_OPTIMIZER', 7)
    expect(decide(early).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
  })

  it('ERROR insurance is next-week enrolment, never repeated, never late or in peace mode seed=1 week=8', () => {
    const input = fixture()
    input.state.risk!.settings.peace = true
    expect(decide(input).some(row => row.type === 'SET_INVENTORY_INSURANCE' || row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    input.state.risk!.settings.peace = false
    input.state.risk!.insurance = setInventoryInsurance(input.state.risk!.insurance, true, 7)
    expect(decide(input).some(row => row.type === 'SET_INVENTORY_INSURANCE')).toBe(false)
    const last = fixture('npc3', 'DIGITAL_OPTIMIZER', 52)
    expect(decide(last).some(row => row.type === 'SET_INVENTORY_INSURANCE' || row.type === 'OPEN_RETAIL_SITE'
      || (row.type === 'OPEN_ONLINE_CHANNEL' && row.kind === 'D2C'))).toBe(false)
  })

  it('ERROR pure replay ignores public array ordering and rejects private/future input seed=7 week=8', () => {
    const input = fixture()
    const copy = structuredClone(input)
    const expected = decide(input, 7)
    expect(input).toEqual(copy)
    input.state.competitors.reverse()
    input.content.channels!.onlineChannels.reverse()
    input.content.channels!.retailSites.reverse()
    input.content.skus.reverse()
    expect(decide(input, 7)).toEqual(expected)
    expect(() => decide({ ...copy, cashHeadroomVnd: Number.MAX_SAFE_INTEGER + 1 })).toThrow()
    expect(() => decide({ ...copy, state: { ...copy.state, hazardSchedule: [] } } as never)).toThrow()
    copy.previousReport!.round = 8
    expect(() => decide(copy)).toThrow('previous week')
  })

  it('ERROR downgrade preserves active channels/site mix and exact integer allocation seed=1 week=8', () => {
    const input = fixture()
    const companyId = input.state.company.id
    input.state.channels!.retailSites = [{ companyId, siteId: input.content.channels!.retailSites[0].id,
      status: 'OPEN', signedWeek: 1, activationWeek: 2, closedWeek: null, openingCostVnd: 60_000_000,
      weeklyRentVnd: 1_000_000, weeklyFixedCashCostVnd: 6_000_000 }]
    input.state.channels!.onlineChannels = [
      { companyId, kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null },
      { companyId, kind: 'D2C', status: 'OPEN', openedWeek: 1, activationWeek: 2, closedWeek: null },
    ]
    const access = accessFor(input, cardContext(input), { stars: 0, staff: 0, requiredHandling: ['ambient'] })
    const commands = decide(input, 1, access)
    expect(commands.some(row => row.type === 'OPEN_ONLINE_CHANNEL' || row.type === 'CLOSE_ONLINE_CHANNEL' || row.type === 'CLOSE_RETAIL_SITE')).toBe(false)
    expect(commands).toContainEqual({ type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 2500, ownedStoreBps: 2500, marketplaceBps: 2500, d2cBps: 2500 })
    expect(access.validate(commands).rejected).toEqual([])
    input.state.channels!.retailSites = []
    const three = decide(input, 1, accessFor(input)).find(row => row.type === 'SET_CHANNEL_MIX')
    expect(three).toMatchObject({ gtBps: 3334, ownedStoreBps: 0, marketplaceBps: 3333, d2cBps: 3333 })
  })

  it('ERROR command cap, duplicate drafts and no calibration/legacy opt-out seed=1 week=8', () => {
    const input = fixture()
    input.baseCommands = Array.from({ length: 50 }, () => ({ type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }))
    expect(decide(input)).toEqual([])
    input.baseCommands = [{ type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'npc1' }]
    expect(decide(input).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    input.baseCommands = []
    delete input.cardTuning
    expect(decide(input).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
    const access = accessFor(input)
    delete input.state.risk
    delete input.state.channels
    expect(decide(input, 1, access)).toEqual([])
  })

  it('ERROR aggregate inventory money overflow is rejected, not rounded seed=1 week=8', () => {
    const input = fixture()
    const template = input.state.inventoryLots[0]
    input.state.inventoryLots = [1, 2].map(id => ({ ...template, id: `huge-${id}`, qty: 1,
      unitCostVnd: Number.MAX_SAFE_INTEGER, costRemainderVnd: 0 }))
    expect(() => decide(input)).toThrow('overflow')
  })

  it('ERROR public target exposure filtering and opening-cash cap cannot be overridden by profit estimates seed=1 week=8', () => {
    const input = fixture()
    const ctx = cardContext(input)
    ctx.companies.forEach(row => { row.exposures = [] })
    const commands = decide(input, 1, accessFor(input, ctx))
    expect(commands.find(row => row.type === 'PLAY_DISRUPTION_CARD')).toMatchObject({ cardId: 'malware' })
    input.state.company.cash = 59_999_999
    expect(decide(input).some(row => row.type === 'PLAY_DISRUPTION_CARD')).toBe(false)
  })

  for (const seed of [1, 7, 0xffffffff]) for (const round of [8, 13, 52]) {
    it(`ERROR adverse all seven seats stay legal without coordinated target selection seed=${seed} week=${round}`, () => {
      const plays = []
      for (const [index, profile] of profiles.entries()) {
        const input = fixture(`npc${index + 1}`, profile, round)
        if (seed === 7) { input.state.company.cash = 8_000_000; input.cashHeadroomVnd = 0 }
        if (seed === 0xffffffff) input.state.risk!.settings.peace = true
        const ctx = cardContext(input)
        const access = accessFor(input, ctx, { stars: seed === 7 ? 0 : 2, staff: seed === 7 ? 0 : 5, requiredHandling: ['ambient'] })
        const commands = decide(input, seed, access)
        expect(commands.every(row => CommandSchema.safeParse(row).success)).toBe(true)
        expect(access.validate(commands).rejected).toEqual([])
        expect(commands.length + input.baseCommands.length).toBeLessThanOrEqual(50)
        const card = commands.find(row => row.type === 'PLAY_DISRUPTION_CARD')
        if (card?.type === 'PLAY_DISRUPTION_CARD') {
          expect(card.targetCompanyId).not.toBe(input.state.company.id)
          plays.push({ id: `play-${index}`, attackerCompanyId: input.state.company.id, command: card })
        }
      }
      const ctx = cardContext(fixture('npc3', 'DIGITAL_OPTIMIZER', round))
      const plan = planCardRound(ctx, seed, plays)
      expect(plan.rejected).toEqual([])
      expect(new Set(plan.accepted.map(row => row.command.targetCompanyId)).size).toBe(plan.accepted.length)
      expect(plan.refunds.every(row => row.refundedVnd === row.chargedVnd)).toBe(true)
    })
  }
})
