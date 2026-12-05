import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, SeedSchema, type Content, type MatchConfig, type MatchState, type ValidatedCommand, type WeeklyReport } from '@tc/contracts'
import { createInitialState, createRng, resolveWeek, riskSetupFromContent, roundCommands, seedFor, startMatch } from '@tc/sim-core'
import { operationsFromContent, riskOpening } from '../../../sim-core/src/validate.ts'
import { legalTargets } from '../../../sim-core/src/risk/intelligence.ts'
import { BETA_PRESET, matchConfig } from '../match.ts'
import { median } from '../experiment.ts'
import { experimentContent, playerPolicy, profiles, type BetaMetadata } from './beta-common.ts'

const optionsSchema = z.strictObject({
  seeds: z.number().int().positive().max(10_000).default(1), seedFrom: SeedSchema.default(1),
  weeks: z.union([z.literal(26), z.literal(52)]).default(26), seats: z.union([z.literal(4), z.literal(8)]).default(4),
  cards: z.enum(['off', 'on']).default('on'),
}).refine(value => value.seedFrom + value.seeds - 1 <= 0xffff_ffff, 'Seed range exceeds uint32')
export const createExperiment = (input: z.input<typeof optionsSchema> = {}) => optionsSchema.parse(input)
const arm = { id: 'p100-c14', priceIndexBps: 10000, coverDays: 14, player: 'service2' } as const
const playerSeat = { regionId: 'industrial', categoryId: 'C07' }
type Event = NonNullable<MatchState['riskState']>['hazardSchedule'][number]
type Interval = [number, number] | null
export type RiskRow = {
  arm: 'off' | 'on'; seed: number; week: number; companyId: string; profile: string; regionId: string; categoryId: string
  publicRank: number; overlappingNpcs: number; npcAttackWeeks: number
  expectedTargets: number; npcCardsSubmitted: number; informativeTrials: number; informativeHumanNpcTrials: number; finalRank: number | ''
  targets: number; succeeded: number; failed: number; refunded: number
  hazardOpportunities: number; declaredHazards: number; scheduledHazards: number; hazards: number
  earlyProtectedExpected: number; unrealizedHazards: number; earlyViolations: number
  earlyProtectionSkips: number; alreadyResolvedSkips: number; cooldownSkips: number; activeIncidentSkips: number; noVendorAppSkips: number
  hazardDiagnosticErrors: number; cooldownViolations: number
  majorEvents: number; majorGaps: string; spacingViolations: number; stateHash: string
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

export function riskContent(base: Content): Content {
  const parsed = ContentSchema.parse(base)
  if (!parsed.risk || !parsed.riskSetup) throw new Error('Beta risk content/setup required')
  // Enable only existing versioned scenario terms; keep baseline market events off, without inventing aggression/rates.
  return ContentSchema.parse({ ...experimentContent(parsed), risk: parsed.risk,
    riskSetup: { ...parsed.riskSetup, settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false } } })
}

export function runRiskExperiment(input: z.input<typeof optionsSchema>, base: Content, metadata: BetaMetadata,
  test: { testWeeks?: number } = {}) {
  const options = createExperiment(input), enabledContent = riskContent(base)
  const arms: RiskRow['arm'][] = options.cards === 'on' ? ['on', 'off'] : ['off']
  if (enabledContent.contentVersion !== loadContent('an-phu-beta').contentVersion) throw new Error('Expected current Beta content')
  const weeks = z.number().int().min(1).max(options.weeks).parse(test.testWeeks ?? options.weeks)
  const seeds = Array.from({ length: options.seeds }, (_, index) => options.seedFrom + index)
  const started = performance.now(), rows: RiskRow[] = []
  const players = [{ id: 'player', name: 'Player', profile: 'PLAYER' as const },
    ...profiles.slice(0, options.seats - 1).map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))]
  for (const cards of arms) for (const seed of seeds) {
    const content = ContentSchema.parse({ ...enabledContent, riskSetup: { ...enabledContent.riskSetup!,
      settings: { ...enabledContent.riskSetup!.settings, disruptionEnabled: cards === 'on' } } })
    let week = 0
    try {
      const config = matchConfig(seed, content, BETA_PRESET.model, 'utility-v3', 'off',
        BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, options.weeks)
      const candidates = riskSetupFromContent(content, config, players)!.candidates!
      let state = createInitialState(config, content, players)
      state = startMatch(state, players.map(player => ({ companyId: player.id, ...playerSeat })), content, 30_000)
      let previous: WeeklyReport | undefined
      const priorMajor = new Map<string, number>()
      for (week = 1; week <= weeks; week++) {
        state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
        const commands = roundCommands(state, config, content, playerPolicy(arm, state, content, config, previous))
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
            npcAttackWeeks: cards === 'on' && week >= content.risk!.disruption.enabledFromRound ? options.seats - 1 - Number(company.profile !== 'PLAYER') : 0,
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
            stateHash: resolved.stateHash })
        }
        state = resolved.state; previous = resolved.report
      }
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
    armSettings: arms.map(cards => ({ arm: cards, settings: { ...content.riskSetup!.settings, disruptionEnabled: cards === 'on' } })),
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

export function summarizeRisk(allRows: RiskRow[], weeks: 26 | 52, weeksExecuted: number = weeks) {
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

export function toRiskCsv(rows: RiskRow[]): string {
  if (!rows.length) throw new Error('No risk rows')
  const columns = Object.keys(rows[0]) as (keyof RiskRow)[]
  const cell = (value: string | number) => /[",\r\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value)
  return [columns.join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\n') + '\n'
}

export async function runCli() {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: { seeds: { type: 'string' }, 'seed-from': { type: 'string' },
      weeks: { type: 'string' }, seats: { type: 'string' }, cards: { type: 'string' }, 'output-dir': { type: 'string' } } })
    z.tuple([z.literal('beta-risk')]).parse(positionals)
    const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().safe()).optional()
    const options = createExperiment({ seeds: integer.parse(values.seeds), seedFrom: integer.parse(values['seed-from']),
      weeks: integer.parse(values.weeks) as 26 | 52 | undefined, seats: integer.parse(values.seats) as 4 | 8 | undefined,
      cards: z.enum(['off', 'on']).optional().parse(values.cards) })
    let gitCommit = 'unknown'
    try { gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
    catch { /* Source archives can lack git metadata. */ }
    const { version } = z.object({ version: z.string().min(1) }).parse(JSON.parse(await readFile(new URL('../../../contracts/package.json', import.meta.url), 'utf8')))
    const result = runRiskExperiment(options, loadContent('an-phu-beta'), { gitCommit, contractsVersion: version, startedAt: new Date().toISOString() })
    const directory = values['output-dir'] ?? fileURLToPath(new URL(`../../results/beta-risk/cards${options.cards}-seats${options.seats}-weeks${options.weeks}-from${options.seedFrom}-n${options.seeds}/`, import.meta.url))
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'rows.csv'), toRiskCsv(result.rows), { flag: 'wx' })
    await writeFile(join(directory, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n', { flag: 'wx' })
    await writeFile(join(directory, 'summary.json'), JSON.stringify(result.summary, null, 2) + '\n', { flag: 'wx' })
    console.log(`Beta risk: A05=${result.summary.a05.status} N04=${result.summary.n04.status}; seeds=${options.seeds} weeks=${options.weeks} seats=${options.seats}`)
    console.log(`Targets=${result.summary.a05.targets}; human observed/expected=${result.summary.a05.humanObserved}/${result.summary.a05.humanExpected}; informative human/NPC trials=${result.summary.a05.informativeHumanNpcTrials}; hazards=${result.summary.n04.all.incidents}; mean/company-week=${result.summary.n04.all.meanPerCompanyWeek}; major gap min/median=${result.summary.n04.majorSpacing.minGap}/${result.summary.n04.majorSpacing.medianGap}`)
    console.log(`Cards profile shift=${result.summary.cards.profileShift.status}; paired seeds=${result.summary.cards.profileShift.pairedSeeds}; limit=10pp; arms=${result.summary.arms.join(',')}`)
    console.log(`Elapsed=${result.manifest.elapsedMs}ms; 2000-seed linear estimate=${(result.manifest.elapsedMs / options.seeds * 2000 / 3600000).toFixed(3)}h serial; ${(result.manifest.elapsedMs / options.seeds * 2000 / 4 / 3600000).toFixed(3)}h with 4 ideal independent shards (not a measured speedup)`)
    console.log(`Results: ${directory}`)
  } catch (error) {
    console.error(`ERROR experiment: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
