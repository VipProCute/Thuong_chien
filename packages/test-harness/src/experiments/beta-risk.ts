import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { appendFileSync, closeSync, fsyncSync, openSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, MoneyVndSchema, SeedSchema, type Command, type Content, type MatchConfig, type MatchState, type ValidatedCommand, type WeeklyReport } from '@tc/contracts'
import { applyTechCommand, createInitialState, createRng, resolveWeek, riskSetupFromContent, roundCommands, seedFor, startMatch, validateCommands } from '@tc/sim-core'
import { operationsFromContent, riskOpening } from '../../../sim-core/src/validate.ts'
import { legalTargets } from '../../../sim-core/src/risk/intelligence.ts'
import { BETA_PRESET, matchConfig } from '../match.ts'
import { median } from '../experiment.ts'
import { experimentContent, playerPolicy, profiles, safeSum, type BetaMetadata } from './beta-common.ts'

export const riskArmNames = ['base', 'cards-off', 'defense-1', 'defense-visible', 'defense-hidden', 'security-price-half', 'security-price-one-half',
  'aggression-low', 'aggression-base', 'aggression-high', 'hazards-off', 'dr-0', 'dr-1', 'dr-2', 'dr-3', 'insurance-on', 'insurance-off'] as const
const armNameSchema = z.enum(riskArmNames)
type RiskArm = z.infer<typeof armNameSchema>
const optionsSchema = z.strictObject({
  seeds: z.number().int().positive().max(10_000).default(1), seedFrom: SeedSchema.default(1),
  weeks: z.union([z.literal(26), z.literal(52)]).default(26), seats: z.union([z.literal(4), z.literal(8)]).default(4),
  cards: z.enum(['off', 'on']).default('on'),
  // T377 B-8 tuning: match-wide content scales, so every arm and its base pair see the same cards and prices.
  cardFeeX: z.number().int().min(1).max(8).default(1), securityCostBps: z.number().int().min(500).max(10_000).default(10_000),
  rerollCostVnd: z.number().int().min(1).max(5_000_000).optional(),
  arms: z.array(armNameSchema).min(1).refine(names => new Set(names).size === names.length, 'Duplicate arms').optional(),
}).refine(value => value.seedFrom + value.seeds - 1 <= 0xffff_ffff, 'Seed range exceeds uint32')
  .refine(value => !value.arms || value.cards === 'on', '--arms requires cards-on base; select cards-off as an arm')
export const createExperiment = (input: z.input<typeof optionsSchema> = {}) => optionsSchema.parse(input)
const arm = { id: 'p100-c14', priceIndexBps: 10000, coverDays: 14, player: 'service2' } as const
const playerSeat = { regionId: 'industrial', categoryId: 'C07' }
type Event = NonNullable<MatchState['riskState']>['hazardSchedule'][number]
type Interval = [number, number] | null
export type RiskRow = {
  arm: 'off' | 'on' | RiskArm; seed: number; week: number; companyId: string; profile: string; regionId: string; categoryId: string
  publicRank: number; overlappingNpcs: number; npcAttackWeeks: number
  expectedTargets: number; npcCardsSubmitted: number; informativeTrials: number; informativeHumanNpcTrials: number; finalRank: number | ''
  targets: number; succeeded: number; failed: number; refunded: number
  hazardOpportunities: number; declaredHazards: number; scheduledHazards: number; hazards: number
  earlyProtectedExpected: number; unrealizedHazards: number; earlyViolations: number
  earlyProtectionSkips: number; alreadyResolvedSkips: number; cooldownSkips: number; activeIncidentSkips: number; noVendorAppSkips: number
  hazardDiagnosticErrors: number; cooldownViolations: number
  majorEvents: number; majorGaps: string; spacingViolations: number; stateHash: string
  finalScoreBps?: number | ''; purchaseStatus?: string; purchaseWeek?: number | ''; requestedStars?: number; achievedStars?: number
  defensePurchaseVnd?: number; techFeesVnd?: number; operatingProfitVnd?: number
  directRiskLossVnd?: number; lostVolumePacks?: number; openingCashVnd?: number; maxHazardLossPct?: number | ''
  hazardCashDenominatorMissing?: number; hazardInsolvencyTransitions?: number; insolvent?: number
  insurancePremiumVnd?: number; insurancePayoutVnd?: number; insuranceClaimsVnd?: number; insuranceEnabled?: number; insuranceCovered?: number
}

export function wilson(hits: number, trials: number): Interval {
  if (!Number.isSafeInteger(hits) || !Number.isSafeInteger(trials) || hits < 0 || trials < hits) throw new Error('Invalid binomial counts')
  if (!trials) return null
  const p = hits / trials, z2 = 1.959963984540054 ** 2, denominator = 1 + z2 / trials
  const center = (p + z2 / (2 * trials)) / denominator
  const half = Math.sqrt(z2 * (p * (1 - p) / trials + z2 / (4 * trials ** 2))) / denominator
  return [Math.max(0, center - half), Math.min(1, center + half)]
}

// Resample entire seeds, never correlated companies, weeks or shared regional rolls independently.
export function seedInterval(values: number[], stream: string, denominators = values.map(() => 1)): Interval {
  if (denominators.length !== values.length) throw new Error('Mismatched seed denominators')
  if (values.length < 2) return null
  const rng = createRng(seedFor(336, stream, 0)), means: number[] = []
  for (let sample = 0; sample < 2000; sample++) {
    let sum = 0, denominator = 0
    for (let index = 0; index < values.length; index++) {
      const chosen = rng.nextInt(values.length)
      sum += values[chosen]; denominator += denominators[chosen]
    }
    if (!denominator) return null
    means.push(sum / denominator)
  }
  means.sort((a, b) => a - b)
  return [means[49], means[1949]]
}

function exposed(event: Event, company: MatchState['companies'][number], state: MatchState, content: Content): boolean {
  const scope = event.scope
  if (scope.kind === 'COMPANY') return scope.companyId === company.id
  if (scope.kind === 'WAREHOUSE') return scope.companyId === company.id && scope.regionId === company.regionId
  if (scope.kind === 'ROUTE') return company.partnerOutletIds.includes(scope.routeId)
  const regions = new Set([company.regionId, ...content.clusters.filter(cluster => company.partnerOutletIds.some(id =>
    content.outlets.some(outlet => outlet.id === id && outlet.clusterId === cluster.id))).map(cluster => cluster.regionId),
  ...state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id && lot.location.kind === 'WAREHOUSE')
    .map(lot => lot.location.kind === 'WAREHOUSE' ? lot.location.regionId : ''),
  ...(state.channelsState?.companies.find(row => row.companyId === company.id)?.retailSites.filter(site => site.status === 'OPEN')
    .map(site => content.channels!.retailSites.find(row => row.id === site.siteId)!.regionId) ?? [])])
  return regions.has(scope.regionId)
}

function publicRank(state: MatchState, companyId: string): number {
  const share = state.publicSignals.find(row => row.companyId === companyId)?.marketShareBps ?? 0
  return 1 + state.companies.filter(company => (state.publicSignals.find(row => row.companyId === company.id)?.marketShareBps ?? 0) > share).length
}

/** Conditional tie null, not an unconditional uniform-target model or a copy of production scoring. */
export function targetExpectations(state: MatchState, config: MatchConfig, content: Content, commands: ValidatedCommand[]) {
  const totals = new Map(state.companies.map(company => [company.id,
    { expectedTargets: 0, npcCardsSubmitted: 0, informativeTrials: 0, informativeHumanNpcTrials: 0 }]))
  const submissions = commands.filter(row => row.command.type === 'PLAY_DISRUPTION_CARD'
    && state.companies.find(company => company.id === row.companyId)?.profile !== 'PLAYER')
  if (!submissions.length) return totals
  if (!content.npcCardTuning) throw new Error(`ERROR beta-risk-tuning seed=${config.seed} week=${state.round}`)
  const opening = riskOpening(state, config, content, operationsFromContent(content, state))
  for (const { companyId, command } of submissions) {
    if (command.type !== 'PLAY_DISRUPTION_CARD') continue
    const attacker = state.companies.find(company => company.id === companyId)!
    const alternatives = legalTargets(opening, companyId, command.cardId, content.npcCardTuning.defenseBandThresholds).targets
    const chosen = alternatives.find(target => target.companyId === command.targetCompanyId)
    if (!chosen) throw new Error(`ERROR beta-risk-illegal-target seed=${config.seed} week=${state.round} attacker=${companyId} target=${command.targetCompanyId}`)
    const overlap = (id: string) => {
      const rival = state.companies.find(company => company.id === id)!
      return rival.regionId === attacker.regionId && rival.categoryId === attacker.categoryId
    }
    const stratum = alternatives.filter(target => publicRank(state, target.companyId) === publicRank(state, chosen.companyId)
      && overlap(target.companyId) === overlap(chosen.companyId) && target.defenseBand === chosen.defenseBand)
    const informative = stratum.length > 1
    const humanNpc = informative && stratum.some(target => state.companies.find(company => company.id === target.companyId)!.profile === 'PLAYER')
      && stratum.some(target => state.companies.find(company => company.id === target.companyId)!.profile !== 'PLAYER')
    const own = totals.get(companyId)!
    own.npcCardsSubmitted++; own.informativeTrials += Number(informative); own.informativeHumanNpcTrials += Number(humanNpc)
    for (const target of stratum) totals.get(target.companyId)!.expectedTargets += 1 / stratum.length
  }
  return totals
}

export function riskContent(base: Content, scale: { cardFeeX?: number; securityCostBps?: number; rerollCostVnd?: number } = {}): Content {
  const parsed = ContentSchema.parse(base)
  if (!parsed.risk || !parsed.riskSetup) throw new Error('Beta risk content/setup required')
  const { cardFeeX = 1, securityCostBps = 10_000 } = scale
  for (const card of parsed.risk.cards) card.recoveryFeeVnd *= cardFeeX
  if (scale.rerollCostVnd !== undefined && parsed.tech) parsed.tech.rules.rerollCostVnd = scale.rerollCostVnd
  for (const family of parsed.tech?.families.filter(row => securityFamilies.has(row.id)) ?? []) {
    family.basePriceVnd = Math.round(family.basePriceVnd * securityCostBps / 10_000)
    for (const star of family.stars) star.weeklyFeeVnd = Math.round(star.weeklyFeeVnd * securityCostBps / 10_000)
  }
  // Enable only existing versioned scenario terms; keep baseline market events off, without inventing aggression/rates.
  return ContentSchema.parse({ ...experimentContent(parsed), risk: parsed.risk,
    riskSetup: { ...parsed.riskSetup, settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false } } })
}

const securityFamilies = new Set(['anti_ddos', 'waf', 'edr', 'backup_dr', 'ngfw', 'soc_siem'])

export function applyRiskArm(base: Content, name: RiskArm): Content {
  const content = ContentSchema.parse(base)
  if (!content.riskSetup || !content.tech || !content.npcCardTuning) throw new Error('Risk arms require setup, tech and NPC tuning')
  if (name === 'cards-off') content.riskSetup.settings.disruptionEnabled = false
  if (name === 'hazards-off') content.riskSetup.settings.hazardsEnabled = false
  if (name === 'defense-hidden') {
    // Hide only the scorer's band information, not the actual equipped counters.
    content.npcCardTuning.defenseBandThresholds = { mediumMinScore: 1000, thickMinScore: 1001 }
  }
  if (name === 'security-price-half' || name === 'security-price-one-half') {
    const multiplier = name === 'security-price-half' ? 0.5 : 1.5
    for (const family of content.tech.families.filter(row => securityFamilies.has(row.id))) family.basePriceVnd *= multiplier
  }
  if (name === 'aggression-low' || name === 'aggression-high') {
    // T340's existing cautious/aggressive endpoints bracket thresholds without inventing new aggression rates.
    for (const profile of profiles) {
      const threshold = content.npcCardTuning.costThresholdBps[profile]
      if (threshold !== null) content.npcCardTuning.costThresholdBps[profile] = name === 'aggression-low'
        ? Math.max(threshold, 80_000) : Math.min(threshold, 5_000)
    }
  }
  return ContentSchema.parse(content)
}

const purchaseDeadlineWeek = 13

export function riskArmPolicy(name: RiskArm, state: MatchState, content: Content, config: MatchConfig, previous?: WeeklyReport) {
  const player = state.companies.find(row => row.profile === 'PLAYER')!
  const familyId = name.startsWith('dr-') ? 'backup_dr' : ['defense-1', 'defense-visible', 'defense-hidden', 'security-price-half', 'security-price-one-half', 'aggression-low', 'aggression-base', 'aggression-high'].includes(name) ? 'edr' : undefined
  const requestedStars = familyId === 'backup_dr' ? Number(name.slice(-1)) : familyId ? 1 : 0
  let purchaseStatus = requestedStars ? 'UNAVAILABLE' : 'NOT_REQUESTED', operationalState = state
  const prefix: Command[] = []
  if (requestedStars) {
    let tech = state.techState!.companies.find(row => row.companyId === player.id)!, cash = player.cash
    let owned = tech.products.find(row => row.familyId === familyId)
    const ctx = { seed: config.seed, durationWeeks: config.weeks, content: content.tech!,
      business: { company: player, content, channels: state.channelsState?.companies.find(row => row.companyId === player.id) } }
    const apply = (command: Parameters<typeof applyTechCommand>[2]) => {
      const next = applyTechCommand(ctx, tech, command, cash)
      tech = next.company; cash = next.cashVnd; prefix.push(command)
      owned = tech.products.find(row => row.familyId === familyId)
    }
    let rerolled = tech.shop.rerollsUsed > 0
    while (true) {
      if (owned?.stars === requestedStars) { purchaseStatus = owned.equipped ? 'BOUGHT' : 'NOT_EQUIPPED'; break }
      if (state.round > purchaseDeadlineWeek) { purchaseStatus = 'DEADLINE'; break }
      if (owned?.stars === 2 && state.round < content.tech!.rules.star3MinWeek.weeks26And52) { purchaseStatus = 'WEEK_GATE'; break }
      if (owned && !owned.equipped || !owned && tech.products.filter(row => row.equipped).length >= content.tech!.rules.capacitySlots[tech.capacityLevel - 1]!) {
        purchaseStatus = 'NOT_EQUIPPED'; break
      }
      const offers = tech.shop.offers.filter(row => row.status === 'AVAILABLE').filter(row => owned ? row.productId === owned.productId
        : content.tech!.products.some(product => product.id === row.productId && product.familyId === familyId))
      // Prefer same-product duplicates so a complete legal build is not delayed by choosing a singleton vendor.
      const offer = offers.sort((a, b) => offers.filter(row => row.productId === b.productId).length - offers.filter(row => row.productId === a.productId).length)[0]
      if (offer) {
        if (cash < offer.priceVnd) { purchaseStatus = 'UNAFFORDABLE'; break }
        apply({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
        continue
      }
      if (rerolled) break
      if (cash < content.tech!.rules.rerollCostVnd) { purchaseStatus = 'UNAFFORDABLE'; break }
      apply({ type: 'REROLL_SHOP' }); rerolled = true
    }
    operationalState = { ...state, companies: state.companies.map(row => row.id === player.id ? { ...row, cash } : row),
      techState: { ...state.techState!, companies: state.techState!.companies.map(row => row.companyId === player.id ? tech : row) } }
  }
  if (state.round === 1 && (name === 'insurance-on' || name === 'insurance-off')) {
    prefix.push({ type: 'SET_INVENTORY_INSURANCE', enabled: name === 'insurance-on' })
    if (name === 'insurance-on') {
      const inventory = state.ledgerBalances.find(row => row.companyId === player.id)!.balances.inventory
      const premium = Number(BigInt(inventory) * 30n / 10000n)
      operationalState = { ...operationalState, companies: operationalState.companies.map(row => row.id === player.id
        ? { ...row, cash: Math.max(0, row.cash - premium) } : row) }
    }
  }
  const commands = [...prefix, ...playerPolicy(arm, operationalState, content, config, previous)]
  const validated = validateCommands(state, player.id, commands, content, config)
  if (validated.rejected.length) throw new Error(`ERROR beta-risk-player seed=${config.seed} week=${state.round}: ${validated.rejected.map(row => row.reason).join('; ')}`)
  return { commands, requestedStars, purchaseStatus }
}

export function runRiskExperiment(input: z.input<typeof optionsSchema>, base: Content, metadata: BetaMetadata,
  test: { testWeeks?: number; onMatch?: (rows: RiskRow[]) => void } = {}) {
  const options = createExperiment(input), enabledContent = riskContent(base, options)
  const arms: RiskRow['arm'][] = options.arms ? [...new Set<RiskArm>(['base', ...options.arms])]
    : options.cards === 'on' ? ['on', 'off'] : ['off']
  if (enabledContent.contentVersion !== loadContent('an-phu-beta').contentVersion) throw new Error('Expected current Beta content')
  const weeks = z.number().int().min(1).max(options.weeks).parse(test.testWeeks ?? options.weeks)
  const seeds = Array.from({ length: options.seeds }, (_, index) => options.seedFrom + index)
  const started = performance.now(), rows: RiskRow[] = []
  const players = [{ id: 'player', name: 'Player', profile: 'PLAYER' as const },
    ...profiles.slice(0, options.seats - 1).map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))]
  const jobs = options.arms ? seeds.flatMap(seed => arms.map(cards => ({ seed, cards }))) : arms.flatMap(cards => seeds.map(seed => ({ seed, cards })))
  for (const { cards, seed } of jobs) {
    const content = options.arms ? applyRiskArm(enabledContent, cards as RiskArm)
      : ContentSchema.parse({ ...enabledContent, riskSetup: { ...enabledContent.riskSetup!,
        settings: { ...enabledContent.riskSetup!.settings, disruptionEnabled: cards === 'on' } } })
    const firstRow = rows.length
    let week = 0
    try {
      const config = matchConfig(seed, content, BETA_PRESET.model, 'utility-v3', 'off',
        BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, options.weeks)
      const candidates = riskSetupFromContent(content, config, players)!.candidates!
      let state = createInitialState(config, content, players)
      state = startMatch(state, players.map(player => ({ companyId: player.id, ...playerSeat })), content, 30_000)
      let previous: WeeklyReport | undefined
      const priorMajor = new Map<string, number>()
      let purchaseStatus = 'NOT_REQUESTED', purchaseWeek: number | '' = ''
      for (week = 1; week <= weeks; week++) {
        state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
        const policy = options.arms ? riskArmPolicy(cards as RiskArm, state, content, config, previous) : undefined
        if (policy && !purchaseWeek && week <= purchaseDeadlineWeek) {
          purchaseStatus = policy.purchaseStatus
          if (purchaseStatus === 'BOUGHT') purchaseWeek = week
        }
        const commands = roundCommands(state, config, content, policy?.commands ?? playerPolicy(arm, state, content, config, previous))
        const expected = targetExpectations(state, config, content, commands)
        const resolved = resolveWeek(state, commands, config, content)
        const npcSubmissions = [...expected.values()].reduce((sum, row) => sum + row.npcCardsSubmitted, 0)
        const npcResolutions = resolved.state.riskState!.cardResolutions.filter(row => row.round === week
          && state.companies.find(company => company.id === row.attackerCompanyId)!.profile !== 'PLAYER')
        if (npcResolutions.length !== npcSubmissions) throw new Error('NPC submissions/resolutions mismatch')
        const skips = resolved.hazardSkips ?? []
        if (skips.some(skip => !state.companies.some(company => company.id === skip.companyId))) throw new Error('Unknown hazard skip company')
        for (const company of state.companies) {
          const risk = resolved.state.riskState!.companies.find(row => row.companyId === company.id)!
          const incidents = risk.incidents.filter(row => Math.floor(row.startedDay / 7) + 1 === week)
          const openingIncidents = state.riskState!.companies.find(row => row.companyId === company.id)!.incidents
          const hazards = incidents.filter(row => row.source.kind === 'HAZARD' && !openingIncidents.some(prior => prior.id === row.id))
          const companySkips = skips.filter(skip => skip.companyId === company.id)
          const incoming = resolved.state.riskState!.cardResolutions.filter(row => row.round === week && row.targetCompanyId === company.id
            && state.companies.find(company => company.id === row.attackerCompanyId)!.profile !== 'PLAYER')
          const opportunities = candidates.filter(({ event }) => Math.floor(event.startsDay / 7) + 1 === week && exposed(event, company, state, content))
          const scheduled = state.riskState!.hazardSchedule.filter(event => Math.floor(event.startsDay / 7) + 1 === week && exposed(event, company, state, content))
          const realizedIds = hazards.flatMap(row => row.source.kind === 'HAZARD' ? [row.source.eventId] : [])
          const outcomeIds = [...realizedIds, ...companySkips.map(skip => skip.eventId)]
          const hazardDiagnosticErrors = Number(!Array.isArray(resolved.hazardSkips))
            + scheduled.filter(event => outcomeIds.filter(id => id === event.id).length !== 1).length
            + outcomeIds.filter(id => !scheduled.some(event => event.id === id)).length
            + companySkips.filter(skip => skip.code === 'EARLY_PROTECTION' && week > content.risk!.hazards.earlyProtectionRounds).length
          const cooldownViolations = companySkips.filter(skip => skip.code === 'COOLDOWN'
            && (!Number.isSafeInteger(skip.lastMajorIncidentRound) || week - skip.lastMajorIncidentRound! < 0
              || week - skip.lastMajorIncidentRound! >= content.risk!.hazards.majorEventCooldownRounds)).length
          const majorRounds = incidents.filter(row => row.source.kind !== 'CARD'
            && (row.lostVolumePacks > 0 || row.lostStockCostVnd > 0 || row.recoveryFeeVnd > 0)).map(row => Math.floor(row.startedDay / 7) + 1)
          // The engine can reserve cooldown even when realized demand/stock loss is zero.
          if (risk.lastMajorIncidentRound === week && !majorRounds.includes(week)) majorRounds.push(week)
          const gaps: number[] = []
          for (const round of majorRounds.sort((a, b) => a - b)) {
            const prior = priorMajor.get(company.id)
            if (prior !== undefined) gaps.push(round - prior)
            priorMajor.set(company.id, round)
          }
          rows.push({ arm: cards, seed, week, companyId: company.id, profile: company.profile, regionId: company.regionId!, categoryId: company.categoryId!,
            ...expected.get(company.id)!, finalRank: resolved.report.finalResult?.rankings.find(row => row.companyId === company.id)?.rank ?? '',
            publicRank: publicRank(state, company.id),
            overlappingNpcs: state.companies.filter(other => other.id !== company.id && other.profile !== 'PLAYER'
              && other.regionId === company.regionId && other.categoryId === company.categoryId).length,
            npcAttackWeeks: content.riskSetup!.settings.disruptionEnabled && week >= content.risk!.disruption.enabledFromRound ? options.seats - 1 - Number(company.profile !== 'PLAYER') : 0,
            targets: incoming.length, succeeded: incoming.filter(row => row.outcome === 'SUCCEEDED').length,
            failed: incoming.filter(row => row.outcome === 'FAILED').length, refunded: incoming.filter(row => row.outcome === 'REFUNDED').length,
            hazardOpportunities: opportunities.length, declaredHazards: opportunities.reduce((sum, row) => sum + row.occurrenceBps / 10000, 0),
            scheduledHazards: scheduled.length, hazards: hazards.length,
            earlyProtectionSkips: companySkips.filter(skip => skip.code === 'EARLY_PROTECTION').length,
            alreadyResolvedSkips: companySkips.filter(skip => skip.code === 'ALREADY_RESOLVED').length,
            cooldownSkips: companySkips.filter(skip => skip.code === 'COOLDOWN').length,
            activeIncidentSkips: companySkips.filter(skip => skip.code === 'ACTIVE_INCIDENT').length,
            noVendorAppSkips: companySkips.filter(skip => skip.code === 'NO_VENDOR_APP').length,
            hazardDiagnosticErrors, cooldownViolations,
            earlyProtectedExpected: opportunities.filter(() => week <= content.risk!.hazards.earlyProtectionRounds)
              .reduce((sum, row) => sum + row.occurrenceBps / 10000, 0),
            unrealizedHazards: scheduled.filter(event => !hazards.some(row => row.source.kind === 'HAZARD' && row.source.eventId === event.id)).length,
            earlyViolations: incidents.filter(row => row.source.kind !== 'CARD' && week <= content.risk!.hazards.earlyProtectionRounds).length,
            majorEvents: majorRounds.length, majorGaps: gaps.join(';'), spacingViolations: gaps.filter(gap => gap < content.risk!.hazards.majorEventCooldownRounds).length,
            stateHash: resolved.stateHash,
            ...(policy ? (() => {
              const own = company.profile === 'PLAYER'
              const products = resolved.state.techState!.companies.find(row => row.companyId === company.id)!.products
              const entries = resolved.ledger.filter(row => row.companyId === company.id), lines = entries.flatMap(row => row.lines)
              const debit = (account: string) => safeSum(lines.filter(row => row.account === account).map(row => row.debit - row.credit))
              const cashFor = (cause: string) => safeSum(entries.filter(row => row.cause.startsWith(cause)).flatMap(row => row.lines)
                .filter(row => row.account === 'cash').map(row => row.credit - row.debit))
              const insolvent = resolved.state.scoring!.companies.find(row => row.companyId === company.id)!.insolvent
              const hazardLosses = hazards.map(row => MoneyVndSchema.parse(safeSum([row.lostStockCostVnd, row.recoveryFeeVnd])))
              return { finalScoreBps: resolved.report.finalResult?.rankings.find(row => row.companyId === company.id)?.scoreBps ?? '',
                purchaseStatus: own ? purchaseStatus : 'NPC', purchaseWeek: own ? purchaseWeek : '', requestedStars: own ? policy.requestedStars : 0,
                achievedStars: Math.max(0, ...products.filter(row => row.equipped && row.familyId === (cards.startsWith('dr-') ? 'backup_dr' : 'edr')).map(row => row.stars)),
                defensePurchaseVnd: MoneyVndSchema.parse(safeSum(products.filter(row => securityFamilies.has(row.familyId)).flatMap(row => row.purchasePaymentsVnd.slice(
                  state.techState!.companies.find(tech => tech.companyId === company.id)!.products.find(prior => prior.productId === row.productId)?.purchasePaymentsVnd.length ?? 0)))),
                techFeesVnd: debit('tech_fees'),
                operatingProfitVnd: safeSum(lines.filter(row => ['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance', 'interest', 'channel_fees', 'insurance'].includes(row.account)).map(row => row.credit - row.debit)),
                directRiskLossVnd: MoneyVndSchema.parse(safeSum(incidents.flatMap(row => [row.lostStockCostVnd, row.recoveryFeeVnd]))),
                lostVolumePacks: safeSum(incidents.map(row => row.lostVolumePacks)), openingCashVnd: company.cash,
                maxHazardLossPct: hazardLosses.length && company.cash > 0 ? 100 * Math.max(...hazardLosses) / company.cash : '',
                hazardCashDenominatorMissing: company.cash > 0 ? 0 : hazardLosses.length,
                hazardInsolvencyTransitions: Number(hazards.length > 0 && insolvent && !state.scoring!.companies.find(row => row.companyId === company.id)!.insolvent),
                insolvent: Number(insolvent), insurancePremiumVnd: cashFor('risk.insurance.premium'),
                insurancePayoutVnd: 0 - cashFor('risk.insurance.payout'), insuranceEnabled: Number(risk.insurance.enabled),
                insuranceCovered: Number(risk.insurance.coveredRound === week),
                insuranceClaimsVnd: safeSum(risk.insurance.claims.filter(row => Math.floor(row.incurredDay / 7) + 1 === week).map(row => row.payoutVnd)) }
            })() : {}) })
        }
        state = resolved.state; previous = resolved.report
      }
      test.onMatch?.(rows.slice(firstRow))
      console.log(`beta-risk cards=${cards} seed=${seed} weeks=${weeks} seats=${options.seats} completed`)
    } catch (cause) {
      throw new Error(`ERROR beta-risk seed=${seed} week=${week}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
    }
  }
  const content = enabledContent
  const { seed: _seed, matchId: _matchId, ...effectiveConfig } = matchConfig(seeds[0], content, BETA_PRESET.model,
    'utility-v3', 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, options.weeks)
  const manifest = { ...metadata, name: 'beta-risk', contentName: 'an-phu-beta', contentVersion: content.contentVersion,
    contentSha256: createHash('sha256').update(JSON.stringify(content)).digest('hex'), node: process.version,
    ...options, seeds, weeksExecuted: weeks, elapsedMs: Math.round(performance.now() - started), threads: 1,
    preset: BETA_PRESET, effectiveConfig, arms, arm, setup: 'same-sector', playerSeat, profiles: players, npcCardTuning: content.npcCardTuning,
    riskSettings: { ...content.riskSetup!.settings, disruptionEnabled: options.cards === 'on' },
    armSettings: arms.map(cards => options.arms ? (() => {
      const variant = applyRiskArm(content, cards as RiskArm)
      return { arm: cards, settings: variant.riskSetup!.settings, npcCardTuning: variant.npcCardTuning,
        contentSha256: createHash('sha256').update(JSON.stringify(variant)).digest('hex'),
        securityPrices: variant.tech!.families.filter(row => securityFamilies.has(row.id)).map(row => ({ family: row.id, basePriceVnd: row.basePriceVnd })) }
    })() : ({ arm: cards, settings: { ...content.riskSetup!.settings, disruptionEnabled: cards === 'on' } })),
    ...(options.arms ? { purchaseDeadlineWeek, maxRerollsPerWeek: 1, armPolicy: 'service2 operations in every arm; pursue the named EDR/DR stars from week 1 through week 13 inclusive, buying legal offers immediately and using at most one paid reroll per week when missing an offer. All named families are PASSIVE, so direct purchase is forbidden. DR progresses on the first acquired product, with 3 stars gated until week 10. Record the week the exact equipped build completes; preserve unsuccessful acquisition reasons after the deadline. Reserve all purchase/reroll cash before operations. Insurance arms enroll/cancel week 1. Hidden masks NPC target-picker bands only (1000/1001); actual counters unchanged. Security acquisition price only x0.5/1.5, upkeep unchanged. Aggression-low floors thresholds at T340 cautious 80000; base unchanged; high caps thresholds at T340 aggressive 5000; null thresholds unchanged. Sensitivity assumptions, not calibrated rates.' } : {}),
    scheduleRules: content.riskSetup!.scheduleRules, majorSpacingRounds: content.risk!.hazards.majorEventCooldownRounds,
    measurement: {
      setup: 'Declared same-sector interference scenario: all companies choose industrial/C07 through legal startMatch picks, so the human and NPCs overlap. Production utility-v3 sector-spreading setup is not used; no core setup/economics/rules change. Results measure this scenario, not general NPC strength or whole-map balance.',
      targeting: 'Conditional within strata, NOT an unconditional uniform null: for each real NPC submission, bind riskOpening/legalTargets on the authoritative pre-resolve snapshot for that card; distribute one expected target uniformly among legal alternatives with the chosen public market-share rank (ties share rank), exact region/category overlap boolean relative to attacker, and public defense band. No profile/seat label or private economics affects the null. FAILED and REFUNDED count. Per-seat Wilson 95% CIs use all NPC submissions. Human observed/expected ratio scales its Wilson CI by submissions/expected human targets; seed-cluster ratio CI resamples entire seeds. Marginal Wilson intervals do not correct correlated submissions. Singleton strata are mechanically explained, not informative human/NPC comparisons; A05 cannot PASS without informative human/NPC alternatives.',
      cards: 'Default on pairs on/off on identical seeds; only disruptionEnabled differs. NPC cards per match include failed and refunded submissions. Hazard/A05 summaries use on only when paired. Profile wins use canonical finalResult ranks (split rank-one ties), appearances per profile/arm and on-minus-off percentage points; incomplete weeks/missing final ranks are unavailable, and fewer than 2000 paired seeds is not acceptance.',
      frequency: 'Hazards count actual per-company HAZARD histories (including zero damage), never global schedule entries. Scheduled/declared rates use opening company exposure to expanded versioned candidates. Declared occurrence probabilities are compared with scheduled company hits, not falsely equated to post-cooldown incident probability. CIs resample complete seeds (2000 percentile bootstrap replicates).',
      protection: 'Nonpersisted resolveWeek.hazardSkips count each skip code per company-week. Realized means newly recorded HAZARD histories; ALREADY_RESOLVED is a separate outcome, not a new incident. Shares and marginal Wilson 95% CIs use exposed scheduled company-events as denominator; zero denominators or incomplete diagnostics give null. blockedByProtectionShare combines EARLY_PROTECTION and COOLDOWN only. earlyProtectedExpected is candidate probability mass, not observed blocks. Contracts require startsDay >= 21 and earlyProtectionRounds = 3, so valid schedules cannot exercise early protection; zero early blocks are not statistical proof and N04 remains UNMEASURED.',
      spacing: 'Per-company damaging CYBER/HAZARD histories plus lastMajorIncidentRound reservations; CARD excluded. Every adjacent pair is checked, including duplicate same-round major events. COOLDOWN skips check 0 <= week - authoritative diagnostic lastMajorIncidentRound < declared spacing, including same-round reservations. Missing gaps are null, not zero.',
    },
    limits: [
      'Conditional targeting diagnostics control rank/overlap/defense preference, not unconditional fairness or aggression. Distinct shares often make singleton strata even in the declared same-sector scenario. No attacks or no informative human/NPC alternatives leaves A05 UNMEASURED.',
      'Same-sector industrial/C07 interference only; not production sector-spreading setup, general NPC strength, or whole-map balance. Hazard exposure averages are scenario-specific.',
      'Four-seat runs include only the first three NPC profiles; absent profiles (including SERVICE_CHAMPION) remain UNMEASURED. Profile shift does not close the other B-8 defense-value/price/visibility arms.',
      'Early protection cannot be exercised by valid current schedules: startsDay >= 21 and protection is literal 3 rounds. Forced diagnostic tests validate accounting only, not statistical protection proof. Wilson outcome intervals are marginal company-event diagnostics, not independence-adjusted gate evidence.',
      'Existing hazard rules cover industrial warehouses/region only. All seats use that region here; exposed-company and scheduled-rate diagnostics remain separate from the GDD 1–1.5/2–3 match targets and do not measure other regions.',
      'Single-threaded; coordinator can shard disjoint --seed-from ranges. Shard CIs must be recomputed from combined rows, never averaged.',
      'A smoke run or one seat-count/duration arm does not close A05/N04; coordinator needs 2000 seeds in each required arm.',
    ] }
  return { rows, manifest, summary: summarizeRisk(rows, options.weeks, weeks) }
}

function summarizeLegacyRisk(allRows: RiskRow[], weeks: 26 | 52, weeksExecuted: number = weeks) {
  if (!allRows.length) throw new Error('ERROR beta-risk-empty seed=none week=0')
  const seeds = [...new Set(allRows.map(row => row.seed))], ids = [...new Set(allRows.map(row => row.companyId))]
  const arms = [...new Set(allRows.map(row => row.arm))], summaryArm = arms.includes('on') ? 'on' : 'off'
  const groups = new Map<string, RiskRow[]>(), matches = new Map<string, RiskRow[]>()
  for (const row of allRows) {
    const key = `${row.arm}:${row.seed}:${row.companyId}`, matchKey = `${row.arm}:${row.seed}`
    const group = groups.get(key) ?? [], match = matches.get(matchKey) ?? []
    group.push(row); groups.set(key, group); match.push(row); matches.set(matchKey, match)
  }
  for (const arm of arms) for (const seed of seeds) for (const id of ids) {
    const selected = groups.get(`${arm}:${seed}:${id}`) ?? []
    if (selected.length !== weeksExecuted || new Set(selected.map(row => row.week)).size !== weeksExecuted
      || selected.some(row => row.week < 1 || row.week > weeksExecuted)) throw new Error(`ERROR beta-risk-incomplete seed=${seed} week=${weeksExecuted} arm=${arm}`)
  }
  const rows = allRows.filter(row => row.arm === summaryArm)
  const bySeat = new Map(ids.map(id => [id, rows.filter(row => row.companyId === id)]))
  const skipFields = ['earlyProtectionSkips', 'alreadyResolvedSkips', 'cooldownSkips', 'activeIncidentSkips', 'noVendorAppSkips'] as const
  const diagnosticFields = [...skipFields, 'hazardDiagnosticErrors', 'cooldownViolations'] as const
  const sum = (selected: RiskRow[], field: typeof diagnosticFields[number] | 'targets' | 'expectedTargets' | 'npcCardsSubmitted' | 'informativeTrials' | 'informativeHumanNpcTrials' | 'hazards' | 'scheduledHazards' | 'declaredHazards' | 'earlyProtectedExpected' | 'unrealizedHazards' | 'earlyViolations' | 'spacingViolations') =>
    selected.reduce((total, row) => total + (row[field] ?? 0), 0)
  const targets = sum(rows, 'targets'), scheduled = sum(rows, 'scheduledHazards'), unrealized = sum(rows, 'unrealizedHazards')
  const gapValues = rows.flatMap(row => row.majorGaps ? row.majorGaps.split(';').map(Number) : [])
  const frequency = (selected: RiskRow[], label: string) => {
    if (!selected.length) return null
    const totals = new Map(seeds.map(seed => [seed, { hazards: 0, scheduled: 0, weeks: 0 }]))
    for (const row of selected) {
      const total = totals.get(row.seed)!
      total.hazards += row.hazards; total.scheduled += row.scheduledHazards; total.weeks++
    }
    const clusters = [...totals.values()], denominators = clusters.map(row => row.weeks)
    const ci = seedInterval(clusters.map(row => row.hazards), `hazards:${label}`, denominators)
    const scheduledCI = seedInterval(clusters.map(row => row.scheduled), `scheduled:${label}`, denominators)
    const declared = sum(selected, 'declaredHazards') / selected.length
    return { companyWeeks: selected.length, incidents: sum(selected, 'hazards'), meanPerCompanyWeek: sum(selected, 'hazards') / selected.length,
      ci95: ci, scheduledMeanPerCompanyWeek: sum(selected, 'scheduledHazards') / selected.length, scheduledCI95: scheduledCI,
      declaredMeanPerCompanyWeek: declared,
      declaredRateInScheduledCI: scheduledCI === null ? null : scheduledCI[0] <= declared && declared <= scheduledCI[1],
      meanPerCompanyMatch: sum(selected, 'hazards') / (selected.length / weeksExecuted),
      meanPerCompanyMatchCI95: ci?.map(value => value * weeksExecuted) ?? null }
  }
  const exposedIds = new Set(rows.filter(row => row.hazardOpportunities > 0).map(row => `${row.seed}:${row.companyId}`))
  const all = frequency(rows, 'all')!, exposedCompanies = frequency(rows.filter(row => exposedIds.has(`${row.seed}:${row.companyId}`)), 'exposed')
  const targetRange = weeks === 26 ? [1, 1.5] : [2, 3]
  const gddCI = exposedCompanies?.meanPerCompanyMatchCI95
  const spacingViolations = sum(rows, 'spacingViolations'), earlyViolations = sum(rows, 'earlyViolations')
  const cooldownViolations = sum(rows, 'cooldownViolations')
  const diagnosticErrors = sum(rows, 'hazardDiagnosticErrors') + rows.filter(row =>
    ([...diagnosticFields, 'hazards', 'scheduledHazards', 'unrealizedHazards'] as const).some(field => !Number.isSafeInteger(row[field]) || row[field] < 0)
    || row.hazards + skipFields.reduce((total, field) => total + row[field], 0) !== row.scheduledHazards
    || skipFields.reduce((total, field) => total + row[field], 0) !== row.unrealizedHazards).length
  const diagnosticsComplete = diagnosticErrors === 0
  const earlyWindowExercised = rows.some(row => row.week <= 3 && row.scheduledHazards > 0)
  const outcome = (count: number) => ({ companyEvents: count,
    share: diagnosticsComplete && scheduled ? count / scheduled : null,
    ci95: diagnosticsComplete ? wilson(count, scheduled) : null })
  const blocked = outcome(sum(rows, 'earlyProtectionSkips') + sum(rows, 'cooldownSkips'))
  const n04Measured = weeksExecuted === weeks && seeds.length >= 2000 && all.declaredRateInScheduledCI !== null
    && gddCI != null && diagnosticsComplete && earlyWindowExercised && gapValues.length > 0
  const human = rows.filter(row => row.profile === 'PLAYER'), humanObserved = sum(human, 'targets'), humanExpected = sum(human, 'expectedTargets')
  const expectedTargets = sum(rows, 'expectedTargets'), submissions = sum(rows, 'npcCardsSubmitted')
  const informativeTrials = sum(rows, 'informativeTrials'), informativeHumanNpcTrials = sum(rows, 'informativeHumanNpcTrials')
  const humanWilson = wilson(humanObserved, submissions)
  const adjustedHumanVsNpcRatio = humanExpected ? humanObserved / humanExpected : null
  const adjustedRatioCI95 = humanExpected && humanWilson ? humanWilson.map(value => value * submissions / humanExpected) : null
  const expectationsComplete = Math.abs(expectedTargets - submissions) < 1e-8 && targets === submissions
  const a05Measured = summaryArm === 'on' && weeksExecuted === weeks && seeds.length >= 2000 && expectationsComplete
    && informativeHumanNpcTrials > 0 && humanExpected > 0 && expectedTargets > humanExpected && adjustedRatioCI95 !== null
  const finalRanksAvailable = weeksExecuted === weeks && [...matches.values()].every(match => {
    const finals = match.filter(row => row.week === weeks)
    return finals.length === ids.length && finals.some(row => row.finalRank === 1)
      && finals.every(row => typeof row.finalRank === 'number' && row.finalRank >= 1 && row.finalRank <= ids.length)
  })
  const paired = arms.includes('off') && arms.includes('on')
  const perProfile = ['PLAYER', ...profiles].map(profile => {
    const armWins = (arm: RiskRow['arm']) => {
      if (!finalRanksAvailable || !arms.includes(arm)) return { wins: null, appearances: 0, winShare: null }
      let wins = 0, appearances = 0
      for (const seed of seeds) {
        const finals = matches.get(`${arm}:${seed}`)!.filter(row => row.week === weeks)
        const winners = finals.filter(row => row.finalRank === 1).length
        for (const row of finals.filter(row => row.profile === profile)) { appearances++; wins += row.finalRank === 1 ? 1 / winners : 0 }
      }
      return { wins, appearances, winShare: appearances ? wins / appearances : null }
    }
    const off = armWins('off'), on = armWins('on')
    const shiftPp = off.winShare !== null && on.winShare !== null ? 100 * (on.winShare - off.winShare) : null
    const measured = paired && seeds.length >= 2000 && shiftPp !== null
    return { profile, off, on, shiftPp, within10Pp: shiftPp === null ? null : Math.abs(shiftPp) <= 10 + 1e-10,
      status: !measured ? 'UNMEASURED' : Math.abs(shiftPp!) <= 10 + 1e-10 ? 'PASS' : 'FAIL' }
  })
  const represented = perProfile.filter(row => row.off.appearances > 0 || row.on.appearances > 0)
  return {
    seeds: seeds.length, seats: ids.length, weeks, weeksExecuted, arms, summaryArm, companyWeeks: rows.length,
    cards: { perMatch: [...matches.values()].map(match => ({ arm: match[0].arm, seed: match[0].seed,
      npcCards: sum(match, 'npcCardsSubmitted'), succeeded: match.reduce((total, row) => total + row.succeeded, 0),
      failed: match.reduce((total, row) => total + row.failed, 0), refunded: match.reduce((total, row) => total + row.refunded, 0) })),
      profileShift: { status: represented.some(row => row.status === 'FAIL') ? 'FAIL'
        : represented.length && represented.every(row => row.status === 'PASS') ? 'PASS' : 'UNMEASURED',
        paired, finalRanksAvailable, pairedSeeds: paired ? seeds.length : 0, maxAbsoluteShiftPp: 10, perProfile } },
    a05: { status: !a05Measured ? 'UNMEASURED' : adjustedRatioCI95![0] <= 1 && adjustedRatioCI95![1] >= 1 ? 'PASS' : 'FAIL',
      targets, submissions, expectedTargets, informativeTrials, informativeHumanNpcTrials, expectationsComplete,
      humanObserved, humanExpected, npcObserved: targets - humanObserved, npcExpected: expectedTargets - humanExpected,
      human: { targets: humanObserved, expectedTargets: humanExpected,
        targetFrequency: submissions ? humanObserved / submissions : null, expectedFrequency: submissions ? humanExpected / submissions : null,
        targetFrequencyCI95: humanWilson },
      npc: { targets: targets - humanObserved, expectedTargets: expectedTargets - humanExpected,
        targetFrequency: submissions ? (targets - humanObserved) / submissions : null,
        expectedFrequency: submissions ? (expectedTargets - humanExpected) / submissions : null,
        targetFrequencyCI95: wilson(targets - humanObserved, submissions) },
      adjustedHumanVsNpcRatio, adjustedRatioCI95,
      adjustedRatioSeedCI95: humanExpected ? seedInterval(seeds.map(seed => sum(human.filter(row => row.seed === seed), 'targets')),
        'human-target-ratio', seeds.map(seed => sum(human.filter(row => row.seed === seed), 'expectedTargets'))) : null,
      reason: !submissions ? 'No NPC submissions; zero attacks cannot prove fairness.' : !informativeHumanNpcTrials
        ? 'No informative human/NPC alternatives within conditional rank/overlap/defense strata; singleton strata are not fairness evidence.'
        : !a05Measured ? 'Conditional within-strata diagnostic only; full weeks and at least 2000 seeds with complete expectations are required.'
        : 'Conditional within rank/overlap/defense strata only; marginal scaled Wilson CI tests human observed/expected = 1, not an unconditional uniform null.',
      perSeat: ids.map(companyId => {
        const selected = bySeat.get(companyId)!, count = sum(selected, 'targets')
        const attackerWeeks = selected.reduce((total, row) => total + row.npcAttackWeeks, 0)
        return { companyId, profile: selected[0].profile, targets: count, expectedTargets: sum(selected, 'expectedTargets'),
          targetFrequency: submissions ? count / submissions : null,
          expectedFrequency: submissions ? sum(selected, 'expectedTargets') / submissions : null,
          targetFrequencyCI95: wilson(count, submissions), attackerWeeks, targetRatePerAttackerWeek: attackerWeeks ? count / attackerWeeks : null,
          succeeded: selected.reduce((total, row) => total + row.succeeded, 0), failed: selected.reduce((total, row) => total + row.failed, 0),
          refunded: selected.reduce((total, row) => total + row.refunded, 0) }
      }) },
    n04: { status: spacingViolations || earlyViolations || cooldownViolations ? 'FAIL' : !n04Measured ? 'UNMEASURED'
      : all.declaredRateInScheduledCI && gddCI![0] <= targetRange[1] && gddCI![1] >= targetRange[0] ? 'PASS' : 'FAIL',
      all, exposedCompanies, declaredMatchTargetRange: targetRange,
      protection: { scheduledExposedCompanyEvents: scheduled, unrealizedCompanyEvents: unrealized, diagnosticsComplete, diagnosticErrors,
        realized: outcome(sum(rows, 'hazards')), earlyProtected: outcome(sum(rows, 'earlyProtectionSkips')),
        cooldown: outcome(sum(rows, 'cooldownSkips')), activeIncident: outcome(sum(rows, 'activeIncidentSkips')),
        noVendorApp: outcome(sum(rows, 'noVendorAppSkips')), alreadyResolved: outcome(sum(rows, 'alreadyResolvedSkips')),
        blockedByProtectionShare: blocked.share, blockedByProtectionCI95: blocked.ci95,
        earlyBlockedExpected: sum(rows, 'earlyProtectedExpected'), earlyWindowExercised, earlyViolations, cooldownViolations },
      majorSpacing: { gaps: gapValues.length, minGap: gapValues.length ? gapValues.reduce((min, gap) => Math.min(min, gap), Infinity) : null,
        medianGap: gapValues.length ? median(gapValues) : null, violations: spacingViolations } },
  }
}

// CTO 2026-12-10 (risk-arms.md): B-8 break-even and B-9 decide once the CI clears the threshold; noncompliant seeds stay counted, not required.
const GATE_SEEDS = 40

export function summarizeRisk(allRows: RiskRow[], weeks: 26 | 52, weeksExecuted: number = weeks) {
  if (!allRows.length) throw new Error('ERROR beta-risk-empty seed=none week=0')
  const companyWeeks = new Map<string, Set<number>>(), counts = new Map<string, number>()
  for (const row of allRows) {
    const key = `${row.arm}:${row.seed}:${row.companyId}`, seen = companyWeeks.get(key) ?? new Set<number>()
    seen.add(row.week); companyWeeks.set(key, seen); counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (const [key, seen] of companyWeeks) if (seen.size !== weeksExecuted || counts.get(key) !== weeksExecuted
    || [...seen].some(week => !Number.isInteger(week) || week < 1 || week > weeksExecuted)) {
    const [arm, seed] = key.split(':')
    throw new Error(`ERROR beta-risk-incomplete seed=${seed} week=${weeksExecuted} arm=${arm}`)
  }
  const names = new Set(allRows.map(row => row.arm)), extended = names.has('base')
  const primary = extended ? 'base' : names.has('on') ? 'on' : 'off'
  const primaryRows = allRows.filter(row => row.arm === primary)
  if (!primaryRows.length) throw new Error('Missing base matches')
  const legacyNames = extended ? ['base', 'cards-off'] : ['on', 'off']
  const seedsByArm = new Map<string, Set<number>>()
  for (const row of allRows) {
    const seeds = seedsByArm.get(row.arm) ?? new Set<number>()
    seeds.add(row.seed); seedsByArm.set(row.arm, seeds)
  }
  const seedsFor = (name: string) => seedsByArm.get(name) ?? new Set<number>()
  const pairedSeeds = [...seedsFor(legacyNames[0])].filter(seed => seedsFor(legacyNames[1]).has(seed))
  // Recover unequal shard tails without treating unmatched matches as paired evidence.
  const pairedSeedSet = new Set(pairedSeeds)
  const legacyRows = pairedSeeds.length ? allRows.filter(row => legacyNames.includes(row.arm) && pairedSeedSet.has(row.seed)) : primaryRows
  const mapped = extended ? legacyRows.map(row => ({ ...row, arm: row.arm === 'base' ? 'on' as const : 'off' as const })) : legacyRows
  const legacy = summarizeLegacyRisk(mapped, weeks, weeksExecuted)
  return { ...legacy, ...(extended ? summarizeRiskArms(allRows, weeks, weeksExecuted, legacy) : {}) }
}

function summarizeRiskArms(allRows: RiskRow[], weeks: 26 | 52, weeksExecuted: number, legacy: ReturnType<typeof summarizeLegacyRisk>) {
  const names = new Set(allRows.map(row => row.arm))
  const seedsByArm = new Map<string, Set<number>>()
  for (const row of allRows) {
    const seeds = seedsByArm.get(row.arm) ?? new Set<number>()
    seeds.add(row.seed); seedsByArm.set(row.arm, seeds)
  }
  const seedsFor = (name: string) => seedsByArm.get(name) ?? new Set<number>()
  const finals = allRows.filter(row => row.week === weeks && typeof row.finalRank === 'number')
  const finalByCompany = new Map(finals.map(row => [`${row.arm}:${row.seed}:${row.companyId}`, row]))
  const finalByMatch = new Map<string, RiskRow[]>()
  for (const row of finals) {
    const key = `${row.arm}:${row.seed}`, group = finalByMatch.get(key) ?? []
    group.push(row); finalByMatch.set(key, group)
  }
  const seatCount = legacy.seats
  const matches = new Map<string, RiskRow[]>()
  for (const row of allRows) {
    const key = `${row.arm}:${row.seed}:${row.companyId}`, group = matches.get(key) ?? []
    group.push(row); matches.set(key, group)
  }
  const totals = (group: RiskRow[], key: 'defensePurchaseVnd' | 'techFeesVnd' | 'operatingProfitVnd' | 'directRiskLossVnd') => safeSum(group.map(row => row[key] ?? 0))
  const pairs = (name: RiskArm, control: RiskArm = 'base') => finals.filter(row => row.arm === name && row.profile === 'PLAYER').flatMap(treatment => {
    const baseline = finalByCompany.get(`${control}:${treatment.seed}:${treatment.companyId}`)
    if (!baseline) return []
    const before = matches.get(`${control}:${baseline.seed}:${baseline.companyId}`)!, after = matches.get(`${name}:${treatment.seed}:${treatment.companyId}`)!
    if (before.length !== weeks || after.length !== weeks || new Set(before.map(row => row.week)).size !== weeks || new Set(after.map(row => row.week)).size !== weeks) return []
    return [{ baseline, treatment, before, after }]
  })
  const acquisition = (group: RiskRow[], stars: number) => {
    const ordered = [...group].sort((a, b) => a.week - b.week)
    const bought = ordered.find(row => row.purchaseStatus === 'BOUGHT' && row.achievedStars === stars
      && row.week <= purchaseDeadlineWeek && (row.purchaseWeek === undefined || row.purchaseWeek === row.week))
    const lastAttempt = ordered.filter(row => row.week <= purchaseDeadlineWeek).at(-1)
    return { purchaseWeek: bought?.week ?? null,
      compliant: bought !== undefined && ordered.filter(row => row.week >= bought.week).every(row => row.achievedStars === stars),
      reason: bought ? 'NOT_EQUIPPED' : lastAttempt?.purchaseStatus === 'BOUGHT' ? 'NOT_EQUIPPED' : lastAttempt?.purchaseStatus ?? 'UNAVAILABLE' }
  }
  const defense = [...names].filter(name => ['defense-1', 'defense-visible', 'defense-hidden', 'security-price-half', 'security-price-one-half', 'aggression-low', 'aggression-base', 'aggression-high'].includes(name)).map(name => {
    const paired = pairs(name as RiskArm).map(pair => ({ ...pair, ...acquisition(pair.after, 1) })),
      eligible = paired.filter(pair => pair.baseline.finalRank !== '' && pair.baseline.finalRank <= 2)
    const compliant = eligible.filter(pair => pair.compliant)
    const observations = compliant.map(pair => {
      const purchaseWeek = pair.purchaseWeek!, before = pair.before.filter(row => row.week >= purchaseWeek), after = pair.after.filter(row => row.week >= purchaseWeek)
      // Include pursuit costs too: failed rerolls and staged upgrades must not become free when the exact build completes later.
      const costVnd = safeSum([totals(pair.after, 'defensePurchaseVnd'), totals(pair.after, 'techFeesVnd') - totals(pair.before, 'techFeesVnd')])
      const avoidedLossVnd = totals(after, 'operatingProfitVnd') - totals(before, 'operatingProfitVnd')
      return { seed: pair.treatment.seed, purchaseWeek, remainingWeeks: weeks - purchaseWeek + 1, costVnd, avoidedLossVnd, netVnd: safeSum([avoidedLossVnd, -costVnd]),
        directAvoidedLossVnd: totals(before, 'directRiskLossVnd') - totals(after, 'directRiskLossVnd') }
    })
    const netCI95 = seedInterval(observations.map(row => row.netVnd), `defense:${name}`)
    const measured = weeksExecuted === weeks && compliant.length >= GATE_SEEDS && netCI95 !== null
    return { arm: name, pairedSeeds: paired.length, topTwoSeeds: eligible.length, purchasedSeeds: eligible.filter(pair => pair.purchaseWeek !== null).length,
      compliantSeeds: compliant.length, excludedSeeds: eligible.length - compliant.length,
      purchases: paired.filter(pair => pair.purchaseWeek !== null).map(pair => ({ seed: pair.treatment.seed, purchaseWeek: pair.purchaseWeek! })),
      notPurchased: eligible.filter(pair => pair.purchaseWeek === null).map(pair => ({ seed: pair.treatment.seed, reason: pair.reason })),
      observations,
      meanCostVnd: observations.length ? safeSum(observations.map(row => row.costVnd)) / observations.length : null,
      meanAvoidedLossVnd: observations.length ? safeSum(observations.map(row => row.avoidedLossVnd)) / observations.length : null,
      meanDirectAvoidedLossVnd: observations.length ? safeSum(observations.map(row => row.directAvoidedLossVnd)) / observations.length : null,
      netCI95, status: !measured || netCI95![0] < 0 && netCI95![1] >= 0 ? 'UNMEASURED' : netCI95![1] < 0 ? 'FAIL' : 'PASS' }
  })
  const profileWins = [...names].filter(name => name !== 'base').map(name => {
    const paired = [...seedsFor(name)].filter(seed => seedsFor('base').has(seed))
    const perProfile = ['PLAYER', ...profiles].map(profile => {
      const wins = (arm: string) => {
        let count = 0, appearances = 0, outright = 0, coWins = 0
        for (const seed of paired) {
          const selected = finalByMatch.get(`${arm}:${seed}`) ?? [], winners = selected.filter(row => row.finalRank === 1).length
          if (!winners || selected.length !== seatCount) continue
          for (const row of selected.filter(row => row.profile === profile)) {
            appearances++; count += row.finalRank === 1 ? 1 / winners : 0
            coWins += Number(row.finalRank === 1); outright += Number(row.finalRank === 1 && winners === 1)
          }
        }
        const ci95: Interval = appearances ? [wilson(outright, appearances)![0], wilson(coWins, appearances)![1]] : null
        return { wins: count, appearances, share: appearances ? count / appearances : null, ci95 }
      }
      const base = wins('base'), treatment = wins(name), shiftPp = base.share !== null && treatment.share !== null ? 100 * (treatment.share - base.share) : null
      return { profile, base, treatment, shiftPp,
        shiftCI95Pp: base.ci95 && treatment.ci95 ? [100 * (treatment.ci95[0] - base.ci95[1]), 100 * (treatment.ci95[1] - base.ci95[0])] : null,
        status: weeksExecuted !== weeks || base.appearances < 2000 || treatment.appearances < 2000 || shiftPp === null ? 'UNMEASURED' : Math.abs(shiftPp) <= 10 + 1e-10 ? 'PASS' : 'FAIL' }
    })
    return { arm: name, pairedSeeds: paired.length, perProfile }
  })
  const scoreComparisons = (['dr-1', 'dr-2', 'dr-3'] as const).map(name => {
    const paired = pairs(name, 'insurance-on').map(pair => ({ ...pair, ...acquisition(pair.after, Number(name.slice(-1))) }))
    const compliant = paired.filter(pair => pair.compliant
      && pair.before.filter(row => row.week >= pair.purchaseWeek!).every(row => row.week === 1 || row.insuranceEnabled === 1 && row.insuranceCovered === 1)
      && typeof pair.treatment.finalScoreBps === 'number'
      && typeof pair.baseline.finalScoreBps === 'number' && pair.treatment.finalScoreBps > 0)
    const observations = compliant.map(pair => ({ seed: pair.treatment.seed, purchaseWeek: pair.purchaseWeek!, remainingWeeks: weeks - pair.purchaseWeek! + 1,
      gapPct: 100 * ((pair.treatment.finalScoreBps as number) - (pair.baseline.finalScoreBps as number)) / (pair.treatment.finalScoreBps as number) }))
    const gaps = observations.map(row => row.gapPct)
    const ci95 = seedInterval(gaps, `score:${name}`), measured = weeksExecuted === weeks && compliant.length >= GATE_SEEDS && ci95 !== null
    return { arm: name, control: 'insurance-on', pairedSeeds: paired.length, purchasedSeeds: paired.filter(pair => pair.purchaseWeek !== null).length,
      compliantSeeds: compliant.length, excludedSeeds: paired.length - compliant.length,
      purchases: paired.filter(pair => pair.purchaseWeek !== null).map(pair => ({ seed: pair.treatment.seed, purchaseWeek: pair.purchaseWeek! })),
      notPurchased: paired.filter(pair => pair.purchaseWeek === null).map(pair => ({ seed: pair.treatment.seed, reason: pair.reason })), observations,
      gapPct: gaps.length ? gaps.reduce((sum, value) => sum + value, 0) / gaps.length : null, ci95,
      status: !measured || ci95![0] <= 5 && ci95![1] > 5 ? 'UNMEASURED' : ci95![1] <= 5 ? 'PASS' : 'FAIL' }
  })
  const hazardRows = allRows.filter(row => row.hazards > 0), losses = hazardRows.flatMap(row => typeof row.maxHazardLossPct === 'number' ? [row.maxHazardLossPct] : [])
  const aggregate = (statuses: string[]) => statuses.includes('FAIL') ? 'FAIL' : statuses.length && statuses.every(status => status === 'PASS') ? 'PASS' : 'UNMEASURED'
  const cardShift = profileWins.find(row => row.arm === 'cards-off')
  const targeting = [...names].filter(name => !['cards-off', 'insurance-on', 'insurance-off', 'hazards-off'].includes(name) && !name.startsWith('dr-')).map(name => {
    const selected = allRows.filter(row => row.arm === name), human = selected.filter(row => row.profile === 'PLAYER')
    const sum = (rows: RiskRow[], key: 'targets' | 'npcCardsSubmitted' | 'expectedTargets' | 'informativeHumanNpcTrials') => rows.reduce((total, row) => total + row[key], 0)
    const submissions = sum(selected, 'npcCardsSubmitted'), expected = sum(human, 'expectedTargets'), observed = sum(human, 'targets')
    const interval = wilson(observed, submissions), adjustedCI95 = expected && interval ? interval.map(value => value * submissions / expected) : null
    const measured = weeksExecuted === weeks && seedsFor(name).size >= 2000 && sum(selected, 'informativeHumanNpcTrials') > 0
      && Math.abs(sum(selected, 'expectedTargets') - submissions) < 1e-8 && sum(selected, 'targets') === submissions && adjustedCI95 !== null
    return { arm: name, observed, expected, adjustedCI95,
      status: !measured ? 'UNMEASURED' : adjustedCI95![0] <= 1 && adjustedCI95![1] >= 1 ? 'PASS' : 'FAIL' }
  })
  const maxSingleHazardLossPct = losses.length ? losses.reduce((max, value) => Math.max(max, value), 0) : null
  const hazardIncidents = allRows.reduce((sum, row) => sum + row.hazards, 0)
  const hazardCoincidentInsolvencyTransitions = allRows.reduce((sum, row) => sum + (row.hazardInsolvencyTransitions ?? 0), 0)
  const boughtEvidence = [...defense, ...scoreComparisons].filter(row => names.has(row.arm as RiskArm))
    .map(row => `${row.arm} ${row.purchases.length}/${row.pairedSeeds}`).join('; ')
  return { arms: [...names], summaryArm: 'base', purchaseDeadlineWeek,
    evidenceAvailableToday: `Paired seeds bought: ${boughtEvidence || 'no acquisition arms paired'}. Raw hazards: ${hazardIncidents}; max single-hazard loss/week-opening cash: ${maxSingleHazardLossPct === null ? 'unavailable' : `${maxSingleHazardLossPct}%`}; hazard-coincident insolvency transitions: ${hazardCoincidentInsolvencyTransitions} (not causal).`,
    b8: { status: aggregate([aggregate(defense.map(row => row.status)), aggregate(cardShift?.perProfile.map(row => row.status) ?? []), aggregate(targeting.map(row => row.status)),
      ['cards-off', 'defense-visible', 'defense-hidden', 'security-price-half', 'security-price-one-half', 'aggression-low', 'aggression-base', 'aggression-high'].every(name => names.has(name as RiskArm)) ? 'PASS' : 'UNMEASURED']),
      defense, profileWins, targeting,
      breakEvenBasis: 'Paired top-two BASE player: operating-profit improvement excluding tech fees from actual exact-build purchase week through match end, versus all acquisition payments plus incremental tech fees (including pre-purchase pursuit costs). Includes downstream economic effects, not isolated causal incident savings. No liquidation credit.' },
    b9: { status: scoreComparisons.some(row => row.status === 'FAIL') ? 'FAIL' : 'UNMEASURED', scoreStatus: aggregate(scoreComparisons.map(row => row.status)),
      singleHazardSolvencyStatus: 'UNMEASURED', scoreComparisons,
      scoreBasis: 'Canonical final score endpoint for seeds completing the exact DR build by week 13, with insurance control compliant from the actual purchase week onward (week-1 enrollment covers week 2). Final scores are cumulative, not additive weekly scores: this is a delayed-treatment endpoint contrast, not a post-purchase-only causal score or a week-1 DR comparison.',
      maxSingleHazardLossPctOfWeekOpeningCash: maxSingleHazardLossPct,
      missingCashDenominators: hazardRows.reduce((sum, row) => sum + (row.hazardCashDenominatorMissing ?? row.hazards), 0),
      hazardCoincidentInsolvencyTransitions,
      bankruptciesCausedByOneHazard: null,
      reason: 'Single-event causal bankruptcy is unavailable: stock loss is noncash, week-opening cash is a proxy, and hazard-off pairs do not isolate delayed insolvency from one event. DR3 progresses legally and completes no earlier than week 10; unavailable treatments cannot PASS.' } }
}

export function toRiskCsv(rows: RiskRow[]): string {
  if (!rows.length) throw new Error('No risk rows')
  const columns = Object.keys(rows[0]) as (keyof RiskRow)[]
  const cell = (value: string | number | undefined) => value === undefined ? '' : /[",\r\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value)
  return [columns.join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\n') + '\n'
}

const journalSchema = z.strictObject({
  version: z.literal(1), weeks: z.union([z.literal(26), z.literal(52)]), seats: z.union([z.literal(4), z.literal(8)]),
  weeksExecuted: z.number().int().min(1).max(52), arms: z.array(z.enum(['on', 'off', ...riskArmNames])).min(1),
  contentSha256: z.string().regex(/^[a-f0-9]{64}$/), gitCommit: z.string().min(1), contractsVersion: z.string().min(1),
}).refine(spec => spec.weeksExecuted <= spec.weeks)
export type RiskJournalSpec = z.infer<typeof journalSchema>
const rowNumberFields = ['seed', 'week', 'publicRank', 'overlappingNpcs', 'npcAttackWeeks', 'expectedTargets', 'npcCardsSubmitted',
  'informativeTrials', 'informativeHumanNpcTrials', 'targets', 'succeeded', 'failed', 'refunded', 'hazardOpportunities',
  'declaredHazards', 'scheduledHazards', 'hazards', 'earlyProtectedExpected', 'unrealizedHazards', 'earlyViolations',
  'earlyProtectionSkips', 'alreadyResolvedSkips', 'cooldownSkips', 'activeIncidentSkips', 'noVendorAppSkips',
  'hazardDiagnosticErrors', 'cooldownViolations', 'majorEvents', 'spacingViolations'] as const
const persistedRowSchema = z.object({
  arm: z.enum(['on', 'off', ...riskArmNames]), companyId: z.string().min(1), profile: z.enum(['PLAYER', ...profiles]),
  regionId: z.string().min(1), categoryId: z.string().min(1), majorGaps: z.string(), stateHash: z.string().min(1),
  finalRank: z.union([z.literal(''), z.number().int().min(1).max(8)]),
  ...Object.fromEntries(rowNumberFields.map(key => [key, ['expectedTargets', 'declaredHazards', 'earlyProtectedExpected'].includes(key)
    ? z.number().finite().nonnegative() : z.number().int().safe().nonnegative()])),
  finalScoreBps: z.union([z.literal(''), z.number().int().nonnegative()]).optional(), purchaseStatus: z.string().optional(),
  purchaseWeek: z.union([z.literal(''), z.number().int().min(1).max(purchaseDeadlineWeek)]).optional(),
  ...Object.fromEntries(['requestedStars', 'achievedStars', 'defensePurchaseVnd', 'directRiskLossVnd', 'lostVolumePacks', 'openingCashVnd',
    'hazardCashDenominatorMissing', 'hazardInsolvencyTransitions', 'insolvent', 'insurancePremiumVnd', 'insurancePayoutVnd', 'insuranceClaimsVnd', 'insuranceEnabled', 'insuranceCovered']
    .map(key => [key, z.number().int().safe().nonnegative().optional()])),
  techFeesVnd: z.number().int().safe().optional(), operatingProfitVnd: z.number().int().safe().optional(),
  maxHazardLossPct: z.union([z.literal(''), z.number().finite().nonnegative()]).optional(),
}).strict()

export async function createRiskJournal(directory: string, input: RiskJournalSpec) {
  const spec = journalSchema.parse(input)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'recovery.json'), JSON.stringify(spec, null, 2) + '\n', { flag: 'wx' })
  const fd = openSync(join(directory, 'rows.partial.jsonl'), 'wx')
  return {
    append(rows: RiskRow[]) {
      validateMatchRows(rows, spec)
      appendFileSync(fd, JSON.stringify(rows) + '\n')
      fsyncSync(fd)
    },
    close() { closeSync(fd) },
  }
}

function validateMatchRows(rows: RiskRow[], spec: RiskJournalSpec) {
  if (!rows.length) throw new Error('Empty completed match')
  for (const row of rows) {
    persistedRowSchema.parse(row)
    if (typeof row.purchaseWeek === 'number' && row.purchaseWeek > row.week) throw new Error('Purchase week cannot be in the future')
    if (row.arm !== 'on' && row.arm !== 'off' && ['finalScoreBps', 'purchaseStatus', 'requestedStars', 'achievedStars',
      'defensePurchaseVnd', 'techFeesVnd', 'operatingProfitVnd', 'directRiskLossVnd', 'lostVolumePacks', 'openingCashVnd',
      'maxHazardLossPct', 'hazardCashDenominatorMissing', 'hazardInsolvencyTransitions', 'insolvent', 'insurancePremiumVnd',
      'insurancePayoutVnd', 'insuranceClaimsVnd', 'insuranceEnabled', 'insuranceCovered'].some(key => row[key as keyof RiskRow] === undefined)) throw new Error('Missing risk arm economics')
  }
  const first = rows[0], ids = new Set(rows.map(row => row.companyId))
  if (!spec.arms.includes(first.arm) || !SeedSchema.safeParse(first.seed).success || ids.size !== spec.seats
    || rows.length !== spec.seats * spec.weeksExecuted
    || rows.some(row => row.arm !== first.arm || row.seed !== first.seed || !Number.isInteger(row.week) || row.week < 1 || row.week > spec.weeksExecuted)
    || new Set(rows.map(row => `${row.companyId}:${row.week}`)).size !== rows.length) throw new Error(`Invalid completed match arm=${first.arm} seed=${first.seed}`)
}

export async function mergeRiskShards(directories: string[]) {
  if (!directories.length) throw new Error('At least one shard directory required')
  const matches = new Map<string, RiskRow[]>(), ignoredTails: string[] = []
  let reference: RiskJournalSpec | undefined
  for (const directory of directories) {
    const spec = journalSchema.parse(JSON.parse(await readFile(join(directory, 'recovery.json'), 'utf8')))
    if (reference && JSON.stringify(spec) !== JSON.stringify(reference)) throw new Error('Incompatible risk shard metadata')
    reference = spec
    const text = await readFile(join(directory, 'rows.partial.jsonl'), 'utf8'), lines = text.split('\n')
    if (lines.pop()) ignoredTails.push(directory)
    for (const line of lines) {
      const rows = z.array(z.custom<RiskRow>(value => persistedRowSchema.safeParse(value).success)).parse(JSON.parse(line))
      validateMatchRows(rows, spec)
      const key = `${rows[0].arm}:${rows[0].seed}`, prior = matches.get(key)
      if (prior && JSON.stringify(prior) !== JSON.stringify(rows)) throw new Error(`Conflicting duplicate match ${key}`)
      matches.set(key, rows)
    }
  }
  const rows = [...matches.values()].flat()
  return { rows, ignoredTails, summary: summarizeRisk(rows, reference!.weeks, reference!.weeksExecuted) }
}

export async function runCli() {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: { seeds: { type: 'string' }, 'seed-from': { type: 'string' },
      weeks: { type: 'string' }, seats: { type: 'string' }, cards: { type: 'string' }, arms: { type: 'string' },
      'card-fee-x': { type: 'string' }, 'security-cost-bps': { type: 'string' }, 'reroll-cost-vnd': { type: 'string' },
      summarize: { type: 'string', multiple: true }, 'output-dir': { type: 'string' } } })
    if (values.summarize) {
      z.literal('beta-risk').parse(positionals[0])
      if (Object.keys(values).some(key => key !== 'summarize')) throw new Error('--summarize cannot be combined with run options')
      const result = await mergeRiskShards([...values.summarize, ...positionals.slice(1)])
      console.log(JSON.stringify({ ...result.summary, recoveredMatches: new Set(result.rows.map(row => `${row.arm}:${row.seed}`)).size,
        ignoredTruncatedTails: result.ignoredTails }, null, 2))
      return
    }
    z.tuple([z.literal('beta-risk')]).parse(positionals)
    const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().safe()).optional()
    const options = createExperiment({ seeds: integer.parse(values.seeds), seedFrom: integer.parse(values['seed-from']),
      weeks: integer.parse(values.weeks) as 26 | 52 | undefined, seats: integer.parse(values.seats) as 4 | 8 | undefined,
      cards: z.enum(['off', 'on']).optional().parse(values.cards),
      cardFeeX: integer.parse(values['card-fee-x']), securityCostBps: integer.parse(values['security-cost-bps']),
      rerollCostVnd: integer.parse(values['reroll-cost-vnd']),
      ...(values.arms === undefined ? {} : { arms: values.arms === 'all' ? [...riskArmNames] : values.arms.split(',') as RiskArm[] }) })
    if (options.arms && options.cards === 'off') throw new Error('--arms uses cards-on base; use the cards-off arm instead')
    let gitCommit = 'unknown'
    try { gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
    catch { /* Source archives can lack git metadata. */ }
    const { version } = z.object({ version: z.string().min(1) }).parse(JSON.parse(await readFile(new URL('../../../contracts/package.json', import.meta.url), 'utf8')))
    const base = loadContent('an-phu-beta')
    const directory = values['output-dir'] ?? fileURLToPath(new URL(`../../results/beta-risk/${options.arms ? `arms-${options.arms.join('-')}` : `cards${options.cards}`}-seats${options.seats}-weeks${options.weeks}-from${options.seedFrom}-n${options.seeds}/`, import.meta.url))
    const journal = await createRiskJournal(directory, { version: 1, weeks: options.weeks, weeksExecuted: options.weeks, seats: options.seats,
      arms: options.arms ? [...new Set<RiskArm>(['base', ...options.arms])] : options.cards === 'on' ? ['on', 'off'] : ['off'],
      contentSha256: createHash('sha256').update(JSON.stringify(riskContent(base, options))).digest('hex'), gitCommit, contractsVersion: version })
    let result: ReturnType<typeof runRiskExperiment>
    try {
      result = runRiskExperiment(options, base, { gitCommit, contractsVersion: version, startedAt: new Date().toISOString() }, { onMatch: rows => journal.append(rows) })
    } finally { journal.close() }
    await writeFile(join(directory, 'rows.csv'), toRiskCsv(result.rows), { flag: 'wx' })
    await writeFile(join(directory, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n', { flag: 'wx' })
    await writeFile(join(directory, 'summary.json'), JSON.stringify(result.summary, null, 2) + '\n', { flag: 'wx' })
    console.log(`Beta risk: A05=${result.summary.a05.status} N04=${result.summary.n04.status}; seeds=${options.seeds} weeks=${options.weeks} seats=${options.seats}`)
    console.log(`Targets=${result.summary.a05.targets}; human observed/expected=${result.summary.a05.humanObserved}/${result.summary.a05.humanExpected}; informative human/NPC trials=${result.summary.a05.informativeHumanNpcTrials}; hazards=${result.summary.n04.all.incidents}; mean/company-week=${result.summary.n04.all.meanPerCompanyWeek}; major gap min/median=${result.summary.n04.majorSpacing.minGap}/${result.summary.n04.majorSpacing.medianGap}`)
    console.log(`Cards profile shift=${result.summary.cards.profileShift.status}; paired seeds=${result.summary.cards.profileShift.pairedSeeds}; limit=10pp; arms=${result.summary.arms.join(',')}`)
    if (options.arms) {
      console.log(`Risk arms: B-8=${result.summary.b8!.status} B-9=${result.summary.b9!.status}; single-hazard causation=${result.summary.b9!.singleHazardSolvencyStatus}`)
      console.log(`Evidence available today: ${result.summary.evidenceAvailableToday}`)
    }
    console.log(`Elapsed=${result.manifest.elapsedMs}ms; 2000-seed linear estimate=${(result.manifest.elapsedMs / options.seeds * 2000 / 3600000).toFixed(3)}h serial; ${(result.manifest.elapsedMs / options.seeds * 2000 / 4 / 3600000).toFixed(3)}h with 4 ideal independent shards (not a measured speedup)`)
    console.log(`Results: ${directory}`)
  } catch (error) {
    console.error(`ERROR experiment: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
