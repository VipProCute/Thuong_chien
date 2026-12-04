import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, SeedSchema, type Content, type MatchState, type WeeklyReport } from '@tc/contracts'
import { createInitialState, createRng, resolveWeek, riskSetupFromContent, roundCommands, seedFor, setupPicks, startMatch } from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from '../match.ts'
import { median } from '../experiment.ts'
import { experimentContent, playerPolicy, profiles, type BetaMetadata } from './beta-common.ts'

const optionsSchema = z.strictObject({
  seeds: z.number().int().positive().max(10_000).default(1), seedFrom: SeedSchema.default(1),
  weeks: z.union([z.literal(26), z.literal(52)]).default(26), seats: z.union([z.literal(4), z.literal(8)]).default(4),
}).refine(value => value.seedFrom + value.seeds - 1 <= 0xffff_ffff, 'Seed range exceeds uint32')
export const createExperiment = (input: z.input<typeof optionsSchema> = {}) => optionsSchema.parse(input)
const arm = { id: 'p100-c14', priceIndexBps: 10000, coverDays: 14, player: 'service2' } as const
const playerSeat = { regionId: 'industrial', categoryId: 'C07' }
type Event = NonNullable<MatchState['riskState']>['hazardSchedule'][number]
type Interval = [number, number] | null
export type RiskRow = {
  seed: number; week: number; companyId: string; profile: string; regionId: string; categoryId: string
  publicRank: number; overlappingNpcs: number; npcAttackWeeks: number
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

export function riskContent(base: Content): Content {
  const parsed = ContentSchema.parse(base)
  if (!parsed.risk || !parsed.riskSetup) throw new Error('Beta risk content/setup required')
  // Enable only existing versioned scenario terms; keep baseline market events off, without inventing aggression/rates.
  return ContentSchema.parse({ ...experimentContent(parsed), risk: parsed.risk,
    riskSetup: { ...parsed.riskSetup, settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false } } })
}

export function runRiskExperiment(input: z.input<typeof optionsSchema>, base: Content, metadata: BetaMetadata,
  test: { testWeeks?: number } = {}) {
  const options = createExperiment(input), content = riskContent(base)
  if (content.contentVersion !== loadContent('an-phu-beta').contentVersion) throw new Error('Expected current Beta content')
  const weeks = z.number().int().min(1).max(options.weeks).parse(test.testWeeks ?? options.weeks)
  const seeds = Array.from({ length: options.seeds }, (_, index) => options.seedFrom + index)
  const started = performance.now(), rows: RiskRow[] = []
  const players = [{ id: 'player', name: 'Player', profile: 'PLAYER' as const },
    ...profiles.slice(0, options.seats - 1).map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))]
  for (const seed of seeds) {
    let week = 0
    try {
      const config = matchConfig(seed, content, BETA_PRESET.model, BETA_PRESET.npc, 'off',
        BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, options.weeks)
      const candidates = riskSetupFromContent(content, config, players)!.candidates!
      let state = createInitialState(config, content, players)
      state = startMatch(state, setupPicks(state, config, content, playerSeat), content, 30_000)
      let previous: WeeklyReport | undefined
      const priorMajor = new Map<string, number>()
      for (week = 1; week <= weeks; week++) {
        state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
        const commands = roundCommands(state, config, content, playerPolicy(arm, state, content, config, previous))
        const resolved = resolveWeek(state, commands, config, content)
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
          const share = state.publicSignals.find(row => row.companyId === company.id)?.marketShareBps ?? 0
          rows.push({ seed, week, companyId: company.id, profile: company.profile, regionId: company.regionId!, categoryId: company.categoryId!,
            publicRank: 1 + state.publicSignals.filter(row => (row.marketShareBps ?? 0) > share).length,
            overlappingNpcs: state.companies.filter(other => other.id !== company.id && other.profile !== 'PLAYER'
              && other.regionId === company.regionId && other.categoryId === company.categoryId).length,
            npcAttackWeeks: week >= content.risk!.disruption.enabledFromRound ? options.seats - 1 - Number(company.profile !== 'PLAYER') : 0,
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
      console.log(`beta-risk seed=${seed} weeks=${weeks} seats=${options.seats} completed`)
    } catch (cause) {
      throw new Error(`ERROR beta-risk seed=${seed} week=${week}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
    }
  }
  const { seed: _seed, matchId: _matchId, ...effectiveConfig } = matchConfig(seeds[0], content, BETA_PRESET.model,
    BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, options.weeks)
  const manifest = { ...metadata, name: 'beta-risk', contentName: 'an-phu-beta', contentVersion: content.contentVersion,
    contentSha256: createHash('sha256').update(JSON.stringify(content)).digest('hex'), node: process.version,
    ...options, seeds, weeksExecuted: weeks, elapsedMs: Math.round(performance.now() - started), threads: 1,
    preset: BETA_PRESET, effectiveConfig, arm, playerSeat, profiles: players, riskSettings: content.riskSetup!.settings,
    scheduleRules: content.riskSetup!.scheduleRules, majorSpacingRounds: content.risk!.hazards.majorEventCooldownRounds,
    measurement: {
      targeting: 'Submitted NPC targets include FAILED and REFUNDED, not just successful incidents. Per-seat Wilson CI uses all NPC submissions as denominator; targetRatePerAttackerWeek includes NPC self-exclusion. Public rank and exact region/category overlap are recorded before resolve. Adjusted ratio is unavailable without production candidate scores/rank inputs and aggression tuning; no uniform-target null is substituted.',
      frequency: 'Hazards count actual per-company HAZARD histories (including zero damage), never global schedule entries. Scheduled/declared rates use opening company exposure to expanded versioned candidates. Declared occurrence probabilities are compared with scheduled company hits, not falsely equated to post-cooldown incident probability. CIs resample complete seeds (2000 percentile bootstrap replicates).',
      protection: 'Nonpersisted resolveWeek.hazardSkips count each skip code per company-week. Realized means newly recorded HAZARD histories; ALREADY_RESOLVED is a separate outcome, not a new incident. Shares and marginal Wilson 95% CIs use exposed scheduled company-events as denominator; zero denominators or incomplete diagnostics give null. blockedByProtectionShare combines EARLY_PROTECTION and COOLDOWN only. earlyProtectedExpected is candidate probability mass, not observed blocks. Contracts require startsDay >= 21 and earlyProtectionRounds = 3, so valid schedules cannot exercise early protection; zero early blocks are not statistical proof and N04 remains UNMEASURED.',
      spacing: 'Per-company damaging CYBER/HAZARD histories plus lastMajorIncidentRound reservations; CARD excluded. Every adjacent pair is checked, including duplicate same-round major events. COOLDOWN skips check 0 <= week - authoritative diagnostic lastMajorIncidentRound < declared spacing, including same-round reservations. Missing gaps are null, not zero.',
    },
    limits: [
      'utility-v2 never calls the card policy; utility-v3 also lacks approved aggression tuning/defense bands and previous-report/target access. A05 cannot be accepted from zero attacks.',
      'No public engine read exposes scored candidate risk sets or authoritative per-attacker rank/overlap; request these from sim-core owner rather than reproducing private policy heuristics.',
      'Early protection cannot be exercised by valid current schedules: startsDay >= 21 and protection is literal 3 rounds. Forced diagnostic tests validate accounting only, not statistical protection proof. Wilson outcome intervals are marginal company-event diagnostics, not independence-adjusted gate evidence.',
      'Existing hazard rules cover industrial warehouses/region only. All-seat averages are diluted by seats outside that region; exposed-company and scheduled-rate diagnostics are separate from the GDD 1–1.5/2–3 match targets.',
      'Single-threaded; coordinator can shard disjoint --seed-from ranges. Shard CIs must be recomputed from combined rows, never averaged.',
      'A smoke run or one seat-count/duration arm does not close A05/N04; coordinator needs 2000 seeds in each required arm.',
    ] }
  return { rows, manifest, summary: summarizeRisk(rows, options.weeks, weeks) }
}

export function summarizeRisk(rows: RiskRow[], weeks: 26 | 52, weeksExecuted: number = weeks) {
  if (!rows.length) throw new Error('ERROR beta-risk-empty seed=none week=0')
  const seeds = [...new Set(rows.map(row => row.seed))], ids = [...new Set(rows.map(row => row.companyId))]
  const groups = new Map<string, RiskRow[]>(), bySeat = new Map<string, RiskRow[]>()
  for (const row of rows) {
    const key = `${row.seed}:${row.companyId}`, group = groups.get(key) ?? [], seat = bySeat.get(row.companyId) ?? []
    group.push(row); groups.set(key, group); seat.push(row); bySeat.set(row.companyId, seat)
  }
  for (const seed of seeds) for (const id of ids) {
    const selected = groups.get(`${seed}:${id}`) ?? []
    if (selected.length !== weeksExecuted || new Set(selected.map(row => row.week)).size !== weeksExecuted
      || selected.some(row => row.week < 1 || row.week > weeksExecuted)) throw new Error(`ERROR beta-risk-incomplete seed=${seed} week=${weeksExecuted}`)
  }
  const skipFields = ['earlyProtectionSkips', 'alreadyResolvedSkips', 'cooldownSkips', 'activeIncidentSkips', 'noVendorAppSkips'] as const
  const diagnosticFields = [...skipFields, 'hazardDiagnosticErrors', 'cooldownViolations'] as const
  const sum = (selected: RiskRow[], field: typeof diagnosticFields[number] | 'targets' | 'hazards' | 'scheduledHazards' | 'declaredHazards' | 'earlyProtectedExpected' | 'unrealizedHazards' | 'earlyViolations' | 'spacingViolations') =>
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
  return {
    seeds: seeds.length, seats: ids.length, weeks, weeksExecuted, companyWeeks: rows.length,
    a05: { status: 'UNMEASURED', targets, adjustedHumanVsNpcRatio: null, adjustedRatioCI95: null,
      reason: targets ? 'Production scored candidate/rank/overlap risk sets are not exposed; cannot calculate engine-adjusted expectations.' : 'No NPC risk attacks: utility-v2 does not invoke the card policy; zero attacks cannot prove fairness.',
      perSeat: ids.map(companyId => {
        const selected = bySeat.get(companyId)!, count = sum(selected, 'targets')
        const attackerWeeks = selected.reduce((total, row) => total + row.npcAttackWeeks, 0)
        return { companyId, profile: selected[0].profile, targets: count, targetFrequency: targets ? count / targets : null,
          targetFrequencyCI95: wilson(count, targets), attackerWeeks, targetRatePerAttackerWeek: attackerWeeks ? count / attackerWeeks : null,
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
      weeks: { type: 'string' }, seats: { type: 'string' }, 'output-dir': { type: 'string' } } })
    z.tuple([z.literal('beta-risk')]).parse(positionals)
    const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().safe()).optional()
    const options = createExperiment({ seeds: integer.parse(values.seeds), seedFrom: integer.parse(values['seed-from']),
      weeks: integer.parse(values.weeks) as 26 | 52 | undefined, seats: integer.parse(values.seats) as 4 | 8 | undefined })
    let gitCommit = 'unknown'
    try { gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
    catch { /* Source archives can lack git metadata. */ }
    const { version } = z.object({ version: z.string().min(1) }).parse(JSON.parse(await readFile(new URL('../../../contracts/package.json', import.meta.url), 'utf8')))
    const result = runRiskExperiment(options, loadContent('an-phu-beta'), { gitCommit, contractsVersion: version, startedAt: new Date().toISOString() })
    const directory = values['output-dir'] ?? fileURLToPath(new URL(`../../results/beta-risk/seats${options.seats}-weeks${options.weeks}-from${options.seedFrom}-n${options.seeds}/`, import.meta.url))
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'rows.csv'), toRiskCsv(result.rows), { flag: 'wx' })
    await writeFile(join(directory, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n', { flag: 'wx' })
    await writeFile(join(directory, 'summary.json'), JSON.stringify(result.summary, null, 2) + '\n', { flag: 'wx' })
    console.log(`Beta risk: A05=${result.summary.a05.status} N04=${result.summary.n04.status}; seeds=${options.seeds} weeks=${options.weeks} seats=${options.seats}`)
    console.log(`Targets=${result.summary.a05.targets}; hazards=${result.summary.n04.all.incidents}; mean/company-week=${result.summary.n04.all.meanPerCompanyWeek}; major gap min/median=${result.summary.n04.majorSpacing.minGap}/${result.summary.n04.majorSpacing.medianGap}`)
    console.log(`Elapsed=${result.manifest.elapsedMs}ms; 2000-seed linear estimate=${(result.manifest.elapsedMs / options.seeds * 2000 / 3600000).toFixed(3)}h serial; ${(result.manifest.elapsedMs / options.seeds * 2000 / 4 / 3600000).toFixed(3)}h with 4 ideal independent shards (not a measured speedup)`)
    console.log(`Results: ${directory}`)
  } catch (error) {
    console.error(`ERROR experiment: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
