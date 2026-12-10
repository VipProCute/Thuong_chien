import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import type { Content, RankedCompany, WeeklyReport } from '@tc/contracts'
import type { BetaMetadata, BetaOptions, BetaRow } from './beta-common.ts'
import type { TechDecision } from '../tech-player.ts'

const direct = !!process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (direct) registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context) }
  catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND'
      && specifier.startsWith('.') && specifier.endsWith('.js')) return nextResolve(`${specifier.slice(0, -3)}.ts`, context)
    throw error
  }
} })
// The direct entry must install the same source resolver as experiment-cli before loading workspace packages.
const { loadContent } = await import('@tc/content')
const { ContentSchema, MatchStateSchema, MoneyVndSchema, RankedCompanySchema, ScoringCompanySchema, ScoringTargetsSchema,
  ScoringV2Schema, ScoringWeekSchema, SeedSchema, SignedMoneyVndSchema } = await import('@tc/contracts')
const { createInitialState, resolveWeek, roundCommands, scoreFinalMatch, setupPicks, startMatch, validateCommands } = await import('@tc/sim-core')
const { BETA_PRESET, matchConfig } = await import('../match.ts')
const { techPlayer, TechDecisionSchema } = await import('../tech-player.ts')
const { betaTechT367 } = await import('../../../content/src/beta-tech.ts')
const { defineBetaExperiment, experimentContent, maybeMedian, playerPolicy, playerRuns, profiles, safeSum, toBetaCsv, weeklyRows } = await import('./beta-common.ts')
const { wilson } = await import('./beta-risk.ts')

const techRow = z.object({
  techInvestmentVnd: MoneyVndSchema, techFeesVnd: MoneyVndSchema, cashVnd: MoneyVndSchema,
  ownedTech: z.number().int().min(0).max(76), equippedTech: z.number().int().min(0).max(15),
})
const scoreFields = ['scoreBps', 'v2ProfitScoreBps', 'v2SeatShareScoreBps', 'v2CapitalScoreBps', 'v2ResilienceScoreBps'] as const

export function summary(rows: BetaRow[]): string {
  const playerRows = rows.filter(row => row.profile === 'PLAYER')
  if (!playerRows.length) throw new Error('ERROR beta-empty seed=none week=1..52')
  const modern = playerRows.some(row => ['tech', 'tech1', 'none'].includes(row.arm))
  const [control, treatment] = modern ? ['none', 'tech'] : ['no-tech', 'buy-tech']
  const treatments = [treatment, ...(playerRows.some(row => row.arm === 'tech1') ? ['tech1'] : [])]
  for (const row of playerRows) {
    if (![control, ...treatments].includes(row.arm)) throw new Error(`ERROR beta-tech-arm seed=${row.seed} week=${row.week}`)
    if (!Number.isInteger(row.week) || row.week < 1 || row.week > 52) throw new Error(`ERROR beta-tech-weeks seed=${row.seed} week=1..52`)
    techRow.parse(row)
    if (row.techInvestmentVnd > 0 && row.ownedTech === 0) throw new Error(`ERROR beta-tech-no-purchase seed=${row.seed} week=${row.week}`)
    if (row.equippedTech > row.ownedTech) throw new Error(`ERROR beta-tech-purchase-state seed=${row.seed} week=${row.week}`)
  }
  const runs = playerRuns(rows, [control, ...treatments])
  const pairs = runs.filter(run => treatments.includes(run.arm)).map(run => {
    const baseline = runs.find(other => other.seat === run.seat && other.seed === run.seed && other.profileShift === run.profileShift && other.arm === control)!
    const weeks = [...run.weeks].sort((a, b) => a.week - b.week), baselineWeeks = [...baseline.weeks].sort((a, b) => a.week - b.week)
    const purchase = weeks.find(row => row.techInvestmentVnd > 0 && row.ownedTech > 0)
    let net = 0, payback: number | null = null
    for (const [index, row] of weeks.entries()) {
      net = safeSum([net, -row.techInvestmentVnd, ...(purchase && row.week >= purchase.week ? [row.profitVnd, -baselineWeeks[index].profitVnd] : [])])
      if (purchase && row.week >= purchase.week && payback === null && net >= 0) payback = row.week - purchase.week
    }
    const final = weeks[51], baselineFinal = baselineWeeks[51]
    const v2 = [final, baselineFinal].every(row => scoreFields.every(field => typeof row[field] === 'number'))
    const scores = scoreFields.map(field => {
      if (!v2) return null
      for (const row of [final, baselineFinal]) RankedCompanySchema.shape.scoreBps.parse(row[field])
      return safeSum([Number(final[field]), -Number(baselineFinal[field])])
    })
    const rank = [final, baselineFinal].every(row => row.finalRank !== '')
      ? z.number().int().min(1).max(8).parse(final.finalRank) - z.number().int().min(1).max(8).parse(baselineFinal.finalRank) : null
    const acquisition = safeSum(weeks.map(row => row.techInvestmentVnd)), fees = safeSum(weeks.map(row => row.techFeesVnd))
    return { arm: run.arm, seat: run.seat, profit: safeSum([run.profit, -baseline.profit]), payback, noPurchase: !purchase,
      cash: safeSum([final.cashVnd, -baselineFinal.cashVnd]), acquisition, fees, spend: safeSum([acquisition, fees]), scores, rank }
  })
  const table = (arm: string) => [
    `Seat | median paired profit delta VND | median paired terminal cash delta VND | median acquisition VND | median fees VND | profit wins n/N | profit win share | Wilson 95% CI | profit ties | paid back n/N | median ${arm === 'tech1' ? 'tier-1' : 'whole-plan'} payback elapsed weeks | censored n | no purchase n | median tech spend VND | total tech spend VND | median v2 score delta bps | median rank delta | median v2 profit vs par delta bps | median v2 seat share delta bps | median v2 capital delta bps | median v2 resilience delta bps`,
    ...[...[...new Set(pairs.map(pair => pair.seat))].sort(), 'ALL'].map(seat => {
      const selected = pairs.filter(pair => pair.arm === arm && (seat === 'ALL' || pair.seat === seat))
      const wins = selected.filter(pair => pair.profit > 0).length, ties = selected.filter(pair => pair.profit === 0).length
      const ci = wilson(wins, selected.length)!
      const paid = selected.flatMap(pair => pair.payback === null ? [] : [pair.payback]).sort((a, b) => a - b)
      const middle = Math.floor(selected.length / 2)
      // Censored runs follow observed paybacks; both middle order statistics must be observed for an even median.
      const paybackMedian = paid.length > middle ? maybeMedian(paid.slice(selected.length % 2 ? middle : middle - 1, middle + 1)) : 'n/a'
      const median = (values: (number | null)[]) => values.every(value => value !== null) ? maybeMedian(values as number[]) : 'n/a'
      return [seat, maybeMedian(selected.map(pair => pair.profit)), maybeMedian(selected.map(pair => pair.cash)),
        maybeMedian(selected.map(pair => pair.acquisition)), maybeMedian(selected.map(pair => pair.fees)),
        `${wins}/${selected.length}`, (wins / selected.length).toFixed(4), `[${ci.map(value => value.toFixed(4)).join(', ')}]`, ties,
        `${paid.length}/${selected.length}`, paybackMedian, selected.length - paid.length, selected.filter(pair => pair.noPurchase).length,
        maybeMedian(selected.map(pair => pair.spend)), safeSum(selected.map(pair => pair.spend)), median(selected.map(pair => pair.scores[0])),
        median(selected.map(pair => pair.rank)), ...[1, 2, 3, 4].map(index => median(selected.map(pair => pair.scores[index])))].join(' | ')
    })]
  return [modern
    ? 'Tech value Beta: tech versus none; paired service2 operations, seeds and seats, events/risks off.'
    : 'Tech value Beta (legacy holding fixture): buy-tech versus no-tech; identical 100/14 operations, paired seeds, events/risks off.',
    ...table(treatment),
    ...(treatments.includes('tech1') ? ['Isolated tier-1 trial: tech1 versus none (tier-1 families at 1 star only; no ERP or upgrades).', ...table('tech1')] : []),
    'Profit wins: strict total 52-week paired P&L delta > 0; ties stay in N. Pairs match seat, seed and profile shift. Wilson 95% CI is a descriptive per-seat/ALL diagnostic: repeated seats and shifts are not independent seeds.',
    'Whole-plan payback: first week with cumulative paired P&L since first acquired technology minus all cumulative actual capitalized tech investment >= 0, including ERP tier 2 and upgrades; acquisition week elapsed 0, next week 1. Fees are already in P&L, never subtracted twice. This is a gross return relative to capital, not fee-free profit. First crossing is retained even if later investment/profit reverses it.',
    'Never-paid and no-purchase runs remain in N, right-censored at week 52; median n/a if either required middle observation is censored. Tech spend = actual acquisition plus recurring fees, not a second deduction from profit.',
    'The isolated tech1 trial measures tier-1 portfolio payback directly with the same acquisition/P&L method, without tier-2 ERP or upgrade spend. Aggregate BetaRow cannot attribute individual family tier-1 ROI: whole-plan payback is a conservative diagnostic, not the B-2 tier-1 <=6-week gate or full B-2 acceptance. Holding technology without using unlocked controls does not prove full technology ROI.',
    'Deltas are treatment minus control: positive score/profit is better, negative rank is better. V2 uses canonical scoreBps and v2 weighted parts at week 52, never v1 parts; missing paired telemetry makes that cohort median n/a, not zero.',
    'B-3: UNMEASURED (legacy rows lack first-star/reroll telemetry and policy contrasts).',
    'B-7: UNMEASURED (legacy rows lack raw scoring inputs; weighted components cannot be unrounded).'].join('\n')
}

export const techArms = ['none', 'tech', 'tech1', 'reroll-one', 'reroll-max', 'gate-off', 'focus-15'] as const
export type TechArm = typeof techArms[number]
export const scoringArms = ['50/20/15/15', '45/30/15/10', '60/15/15/10'] as const
export const accountingArms = ['asset', 'expense'] as const

const techOptionsSchema = z.strictObject({ decisions: z.boolean().optional(),
  npcModel: z.enum(['utility-v2', 'utility-v3']).optional(), catalogue: z.enum(['current', 't367', 't367-crm']).optional() })

export function createExperiment(input: BetaOptions & { arms?: string[]; decisions?: boolean; npcModel?: string; catalogue?: string } = {}) {
  const { arms, decisions, npcModel, catalogue, ...options } = input
  const extra = techOptionsSchema.parse({ decisions, npcModel, catalogue })
  const selected = z.array(z.enum(techArms)).nonempty().parse(arms ?? ['none', 'tech', 'tech1'])
  if (new Set(selected).size !== selected.length) throw new Error('Duplicate technology arms')
  return { ...defineBetaExperiment('beta-tech-value', selected.map(id => ({ id, priceIndexBps: 10000, coverDays: 14,
    player: id === 'none' ? 'service2' : id === 'tech1' ? 'tech1' : 'tech' })), summary, options),
    ...extra }
}
export default createExperiment()

export function armContent(base: Content, arm: TechArm): Content {
  z.enum(techArms).parse(arm)
  const content = ContentSchema.parse(structuredClone(base))
  // These are contract literals, also enforced inside the engine; a type assertion cannot authorize a perturbation.
  if (arm === 'gate-off' || arm === 'focus-15') {
    throw new Error(`UNMEASURED ${arm}: requires coordinator-approved contract/engine experiment seam`)
  }
  return content
}

const scoringInputSchema = z.object({ state: MatchStateSchema, targets: ScoringTargetsSchema,
  companies: z.array(ScoringCompanySchema).min(1).max(8), weeks: z.array(ScoringWeekSchema).length(52),
  scoringV2: ScoringV2Schema, startingCashVnd: MoneyVndSchema }).strict()
const text = z.string().min(1), uint = z.number().int().nonnegative().safe()
const blankMoney = z.union([SignedMoneyVndSchema, z.literal('')])
const blankScore = z.union([RankedCompanySchema.shape.scoreBps, z.literal('')]).optional()
const rowSchema = z.object({
  arm: z.enum(techArms), seed: SeedSchema, week: z.number().int().min(1).max(52), sampleSeat: text, companyId: text, profile: text,
  regionId: text, categoryId: text, priceIndexBps: uint, gtPacksSold: uint, revenueVnd: MoneyVndSchema,
  profitVnd: SignedMoneyVndSchema, cashVnd: MoneyVndSchema, marginBps: z.union([z.number(), z.literal('')]),
  fillBps: z.union([z.number().min(0).max(10_000), z.literal('')]), fillWeightPacks: uint,
  bankrupt: z.union([z.literal(0), z.literal(1), z.literal('')]), unpaidWages: z.number().int().min(0).max(1),
  techInvestmentVnd: MoneyVndSchema, techFeesVnd: MoneyVndSchema, ownedTech: uint.max(76), equippedTech: uint.max(15),
  marketplaceRevenueVnd: blankMoney, d2cRevenueVnd: blankMoney, ownedStoreRevenueVnd: z.literal(''),
  finalRank: z.union([RankedCompanySchema.shape.rank, z.literal('')]), stateHash: text,
  profileShift: uint.max(6).optional(), setupSlot: uint.max(7).optional(), assignedSeat: text.optional(), chosenSeat: text.optional(),
  inSeatRank: z.union([RankedCompanySchema.shape.rank, z.literal('')]).optional(), bestSeatNpcScoreBps: blankScore,
  seatScoreGapBps: blankMoney.optional(), scoreBps: blankScore, equityScoreBps: blankScore, profitScoreBps: blankScore,
  marketShareScoreBps: blankScore, resilienceScoreBps: blankScore, tier: z.enum(['S', 'A', 'B', 'C', 'D', '']).optional(),
  parProfitVnd: blankMoney.optional(), profitVsParBps: blankScore, seatShareBps: blankScore, evaVnd: blankMoney.optional(),
  v2ProfitScoreBps: blankScore, v2SeatShareScoreBps: blankScore, v2CapitalScoreBps: blankScore, v2ResilienceScoreBps: blankScore,
  maxStars: z.number().int().min(0).max(3), rerolls: uint.max(3), rerollSpendVnd: MoneyVndSchema,
  techDecisionCount: uint.optional(), techDecisions: z.string().transform(value => {
    z.array(TechDecisionSchema).parse(JSON.parse(value)); return value
  }).optional(),
}).strict()
const checkpointSchema = z.object({ format: z.literal(1), identity: text, arm: z.enum(techArms), seed: SeedSchema,
  seat: z.object({ id: text, regionId: text, categoryId: text }).strict(), selectedArms: z.array(z.enum(techArms)).nonempty(),
  rows: z.array(rowSchema).min(52).max(416), input: scoringInputSchema,
  canonical: z.array(RankedCompanySchema).min(1).max(8), metadata: z.object({ gitCommit: text, contractsVersion: text, startedAt: text }).strict(),
  provenance: z.object({ contentSha256: z.string().regex(/^[a-f0-9]{64}$/),
    sourceSha256: z.record(text, z.string().regex(/^[a-f0-9]{64}$/)).refine(value => Object.keys(value).length > 0),
    preset: z.literal(JSON.stringify(BETA_PRESET)), node: text }).strict(),
}).strict()
export type TechCheckpoint = z.infer<typeof checkpointSchema>

export function rescoreMatch(checkpoint: TechCheckpoint, weights: typeof scoringArms[number] = scoringArms[0],
  accounting: typeof accountingArms[number] = 'asset'): RankedCompany[] {
  z.enum(scoringArms).parse(weights); z.enum(accountingArms).parse(accounting)
  const input = structuredClone(scoringInputSchema.parse(checkpoint.input))
  if (accounting === 'expense') {
    for (const company of input.companies) company.technologyInvestmentVnd = 0
    for (const week of input.weeks) for (const company of week.companies) {
      const row = checkpoint.rows.find(row => row.week === week.round && row.companyId === company.companyId)
      if (!row) throw new Error(`ERROR tech-expense seed=${checkpoint.seed} week=${week.round}`)
      company.netProfitVnd = safeSum([company.netProfitVnd, -row.techInvestmentVnd])
      company.operatingCashFlowVnd = safeSum([company.operatingCashFlowVnd, -row.techInvestmentVnd])
    }
  }
  const ranked = scoreFinalMatch(input)
  const parts = ['profitVsPar', 'seatShare', 'capital', 'resilience'] as const
  const bps = weights.split('/').map(value => Number(value) * 100)
  for (const company of ranked) {
    const v2 = company.v2!
    parts.forEach((part, index) => { v2.weightedPartsBps[part] = Number(BigInt(v2.componentsBps[part]) * BigInt(bps[index]) / 10_000n) })
    company.scoreBps = safeSum(Object.values(v2.weightedPartsBps))
  }
  const compare = (a: RankedCompany, b: RankedCompany): { order: number; reason: RankedCompany['tieBreakReason'] } => {
    if (a.insolvent !== b.insolvent) return { order: a.insolvent ? 1 : -1, reason: 'INSOLVENCY' }
    if (a.scoreBps !== b.scoreBps) return { order: b.scoreBps - a.scoreBps, reason: null }
    if (a.equityVnd !== b.equityVnd) return { order: a.equityVnd > b.equityVnd ? -1 : 1, reason: 'EQUITY' }
    const cash = (id: string) => input.state.companies.find(row => row.id === id)!.cash
    const left = BigInt(a.mandatoryOpex4WeeksVnd ? cash(a.companyId) : 1) * BigInt(b.mandatoryOpex4WeeksVnd || 1)
    const right = BigInt(b.mandatoryOpex4WeeksVnd ? cash(b.companyId) : 1) * BigInt(a.mandatoryOpex4WeeksVnd || 1)
    if (left !== right) return { order: left > right ? -1 : 1, reason: 'CASH_COVERAGE' }
    return { order: a.companyId < b.companyId ? -1 : a.companyId > b.companyId ? 1 : 0, reason: 'COMPANY_ID' }
  }
  ranked.sort((a, b) => compare(a, b).order)
  ranked.forEach((row, index) => { row.rank = index + 1; row.tieBreakReason = ranked[index + 1] ? compare(row, ranked[index + 1]).reason : null })
  return ranked.map(row => RankedCompanySchema.parse(row))
}

export function validateCheckpoint(value: unknown): TechCheckpoint {
  const checkpoint = checkpointSchema.parse(value), { state, weeks, companies } = checkpoint.input
  const ids = state.companies.map(row => row.id)
  if (state.phase !== 'FINISHED' || state.round !== 52 || !ids.includes('player')
    || state.companies.filter(row => row.profile === 'PLAYER').length !== 1
    || !state.companies.some(row => row.id === 'player' && row.profile === 'PLAYER')
    || !checkpoint.selectedArms.includes(checkpoint.arm) || new Set(checkpoint.selectedArms).size !== checkpoint.selectedArms.length
    || checkpoint.rows.length !== ids.length * 52) throw new Error('Invalid finished technology checkpoint')
  for (const id of ids) {
    const rows = checkpoint.rows.filter(row => row.companyId === id)
    if (rows.length !== 52 || new Set(rows.map(row => row.week)).size !== 52) throw new Error('Incomplete checkpoint rows')
    for (const row of rows) {
      if ((row.techDecisions === undefined) !== (row.techDecisionCount === undefined)
        || row.techDecisions !== undefined && row.techDecisionCount !== JSON.parse(row.techDecisions).length) {
        throw new Error('Checkpoint decision count mismatch')
      }
      const metrics = weeks.find(week => week.round === row.week)?.companies.find(company => company.companyId === id)
      if (row.arm !== checkpoint.arm || row.seed !== checkpoint.seed || row.sampleSeat !== checkpoint.seat.id
        || row.profileShift !== 0 || row.profile !== state.companies.find(company => company.id === id)!.profile
        || !metrics || row.profitVnd !== metrics.netProfitVnd || row.equippedTech > row.ownedTech) throw new Error('Checkpoint row/input mismatch')
    }
    const acquisition = safeSum(rows.map(row => row.techInvestmentVnd))
    if (acquisition !== companies.find(row => row.companyId === id)?.technologyInvestmentVnd) throw new Error('Unsupported technology disposal/accounting mismatch')
    const final = rows.find(row => row.week === 52)!, canonical = checkpoint.canonical.find(row => row.companyId === id)
    if (!canonical || final.scoreBps !== canonical.scoreBps || final.finalRank !== canonical.rank
      || final.cashVnd !== state.companies.find(row => row.id === id)!.cash) throw new Error('Checkpoint final mismatch')
  }
  if (JSON.stringify(rescoreMatch(checkpoint)) !== JSON.stringify(checkpoint.canonical)) throw new Error('Default re-score differs from canonical v2')
  return checkpoint
}

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const matchKey = (checkpoint: TechCheckpoint) => `${checkpoint.seat.id}|${checkpoint.seed}|${checkpoint.arm}`
export function writeCheckpoint(directory: string, value: TechCheckpoint): string {
  const checkpoint = validateCheckpoint(value)
  mkdirSync(directory, { recursive: true })
  const path = join(directory, `${hash(matchKey(checkpoint))}.match.json`), data = JSON.stringify(checkpoint) + '\n'
  if (existsSync(path)) {
    const old = validateCheckpoint(JSON.parse(readFileSync(path, 'utf8')))
    if (JSON.stringify({ ...old, metadata: null }) !== JSON.stringify({ ...checkpoint, metadata: null })) throw new Error(`Conflicting checkpoint: ${path}`)
    return path
  }
  // Flush the complete match before publishing it; a killed writer leaves only an ignored .partial file.
  const temporary = `${path}.${randomUUID()}.partial`, fd = openSync(temporary, 'wx')
  try { writeFileSync(fd, data); fsyncSync(fd) } finally { closeSync(fd) }
  renameSync(temporary, path)
  return path
}

export function mergeCheckpoints(directories: string[]): TechCheckpoint[] {
  z.array(text).nonempty().parse(directories)
  const matches = new Map<string, TechCheckpoint>()
  for (const directory of directories) for (const name of readdirSync(directory).sort().filter(name => name.endsWith('.match.json'))) {
    const checkpoint = validateCheckpoint(JSON.parse(readFileSync(join(directory, name), 'utf8'))), key = matchKey(checkpoint)
    const first = matches.values().next().value as TechCheckpoint | undefined
    if (first && (first.identity !== checkpoint.identity || JSON.stringify(first.selectedArms) !== JSON.stringify(checkpoint.selectedArms))) {
      throw new Error('Cannot merge incompatible technology shards')
    }
    const old = matches.get(key)
    if (old && JSON.stringify({ ...old, metadata: null }) !== JSON.stringify({ ...checkpoint, metadata: null })) throw new Error(`Conflicting duplicate match: ${key}`)
    matches.set(key, checkpoint)
  }
  return [...matches.values()].sort((a, b) => matchKey(a).localeCompare(matchKey(b)))
}

export function summarizeCheckpoints(checkpoints: TechCheckpoint[]): string {
  checkpoints.forEach(validateCheckpoint)
  if (new Set(checkpoints.map(matchKey)).size !== checkpoints.length
    || checkpoints.some(row => row.identity !== checkpoints[0].identity
      || JSON.stringify(row.selectedArms) !== JSON.stringify(checkpoints[0].selectedArms))) throw new Error('Incompatible or duplicate summary matches')
  const seats = [...new Set(checkpoints.map(row => row.seat.id))].sort()
  const b2 = seats.flatMap(seat => {
    const selected = checkpoints.filter(row => row.seat.id === seat)
    const complete = selected.filter(row => row.arm === 'none'
      && ['tech', 'tech1'].every(arm => selected.some(other => other.seed === row.seed && other.arm === arm)))
    const rows = selected.filter(row => ['none', 'tech', 'tech1'].includes(row.arm) && complete.some(base => base.seed === row.seed)).flatMap(row => row.rows)
    return rows.length ? [`B-2 ${seat}: complete three-arm cohorts only; no-purchase runs retained.`, summary(rows)] : []
  })
  if (seats.length > 1) return [
    ...b2, 'ALL (descriptive pooled seats):', summarizeCheckpointCohort(checkpoints),
    ...seats.flatMap(seat => [`Seat ${seat}:`, summarizeCheckpointCohort(checkpoints.filter(row => row.seat.id === seat))]),
  ].join('\n')
  return [...b2, summarizeCheckpointCohort(checkpoints)].join('\n')
}

function summarizeCheckpointCohort(checkpoints: TechCheckpoint[]): string {
  const cohort = (a: TechCheckpoint, b: TechCheckpoint) => a.seed === b.seed && a.seat.id === b.seat.id
  const pair = (arm: TechArm, control: TechArm) => checkpoints.filter(row => row.arm === arm).flatMap(row => {
    const base = checkpoints.find(other => other.arm === control && cohort(row, other))
    return base ? [{ row, base }] : []
  })
  const sign = (values: number[]) => {
    const wins = values.filter(value => value > 0).length, ci = wilson(wins, values.length)
    return `${wins}/${values.length}; ties=${values.filter(value => value === 0).length}; share=${values.length ? (wins / values.length).toFixed(4) : 'n/a'}; Wilson95=${ci ? `[${ci.map(value => value.toFixed(4)).join(', ')}]` : 'n/a'}`
  }
  const firstStar = (row: TechCheckpoint) => {
    const weeks = row.rows.filter(row => row.companyId === 'player' && row.maxStars === 3).map(row => row.week)
    return weeks.length ? Math.min(...weeks) : null
  }
  const quantile = (values: (number | null)[], p: number) => {
    const sorted = [...values].sort((a, b) => (a ?? Infinity) - (b ?? Infinity))
    const index = p === 0.5 ? (sorted.length - 1) / 2 : Math.ceil(p * sorted.length) - 1
    const a = sorted[Math.floor(index)], b = sorted[Math.ceil(index)]
    return a == null || b == null ? 'n/a' : ((a + b) / 2).toFixed(4)
  }
  const profit = (row: TechCheckpoint, accounting = 'asset') => safeSum(row.rows.filter(row => row.companyId === 'player')
    .map(row => safeSum([row.profitVnd, ...(accounting === 'expense' ? [-row.techInvestmentVnd] : [])])))
  const score = (row: TechCheckpoint, weights: typeof scoringArms[number], accounting: typeof accountingArms[number]) =>
    rescoreMatch(row, weights, accounting).find(row => row.companyId === 'player')!.scoreBps
  const lines = [`Finished matches: ${checkpoints.length}; unpaired finished matches retained, not imputed.`,
    'Arm | N | first 3-star median/p90 week (full cohort, censored at 52) | censored | total spend median/p90 VND | reroll spend median/p90 VND | spend to first 3-star median/p90 VND (censored if never) | paired profit wins vs tech']
  for (const arm of techArms.filter(arm => arm !== 'none')) {
    const selected = checkpoints.filter(row => row.arm === arm), paired = pair(arm, 'tech')
    const spend = (row: TechCheckpoint, rerollOnly: boolean) => safeSum(row.rows.filter(row => row.companyId === 'player')
      .map(row => rerollOnly ? row.rerollSpendVnd : safeSum([row.techInvestmentVnd, row.techFeesVnd])))
    lines.push([arm, selected.length, `${quantile(selected.map(firstStar), 0.5)}/${quantile(selected.map(firstStar), 0.9)}`,
      selected.filter(row => firstStar(row) === null).length,
      ...[false, true].map(only => `${quantile(selected.map(row => spend(row, only)), 0.5)}/${quantile(selected.map(row => spend(row, only)), 0.9)}`),
      [0.5, 0.9].map(p => quantile(selected.map(row => {
        const first = firstStar(row)
        return first === null ? null : safeSum(row.rows.filter(row => row.companyId === 'player' && row.week <= first)
          .map(row => safeSum([row.techInvestmentVnd, row.techFeesVnd])))
      }), p)).join('/'),
      sign(paired.map(({ row, base }) => safeSum([profit(row), -profit(base)])))].join(' | '))
  }
  const rerolls = pair('reroll-max', 'reroll-one')
  const rerollDeltas = rerolls.map(({ row, base }) => safeSum([profit(row), -profit(base)]))
  const rerollVerdict = !rerolls.length ? 'UNMEASURED' : rerollDeltas.filter(value => value > 0).length / rerolls.length < 0.6 ? 'PASS' : 'FAIL'
  lines.push(`B-3 max vs one/week (strict paired annual profit): ${rerollVerdict}; ${sign(rerollDeltas)}`)
  const early = checkpoints.some(row => row.rows.some(row => row.maxStars === 3 && row.week < 10))
  lines.push(`B-3 release week-10 boundary: ${!checkpoints.length ? 'UNMEASURED' : early ? 'FAIL' : 'PASS'}`,
    'B-3 gate-off / focus-15 contrasts: UNMEASURED (frozen contracts reject these content perturbations).',
    `B-3 overall: ${early || rerollVerdict === 'FAIL' ? 'FAIL' : 'UNMEASURED'}; no invented 52-week median target; blocked contrasts prevent closure.`)
  const pairs = pair('tech', 'none'), original = pairs.map(({ row, base }) => safeSum([profit(row), -profit(base)]))
  const originalSign = Math.sign(original.filter(value => value > 0).length - original.length / 2)
  const verdicts: string[] = []
  for (const weights of scoringArms) for (const accounting of accountingArms) {
    const deltas = pairs.map(({ row, base }) => safeSum([score(row, weights, accounting), -score(base, weights, accounting)]))
    const pnl = pairs.map(({ row, base }) => safeSum([profit(row, accounting), -profit(base, accounting)]))
    const preserved = pairs.length > 0 && originalSign !== 0
      && Math.sign(deltas.filter(value => value > 0).length - pairs.length / 2) === originalSign
      && Math.sign(pnl.filter(value => value > 0).length - pairs.length / 2) === originalSign
    const verdict = !pairs.length || !originalSign ? 'UNMEASURED' : preserved ? 'PASS' : 'FAIL'
    verdicts.push(verdict)
    lines.push(`B-7 ${weights} ${accounting}: ${verdict}; score wins ${sign(deltas)}; P&L wins ${sign(pnl)}`)
  }
  lines.push(`B-2 reference P&L wins: ${sign(original)}; sign = sign(win share - 0.5), ties stay in N.`,
    `B-7 overall: ${verdicts.includes('FAIL') ? 'FAIL' : verdicts.includes('UNMEASURED') ? 'UNMEASURED' : 'PASS'}`,
    'B-7 weights apply in order to v2 profit-vs-par / seat-share / capital / resilience, not legacy v1 components. Asset 50/20/15/15 is verified byte-for-byte against canonical rankings on every checkpoint.',
    'PASS/FAIL are descriptive point-estimate diagnostics, not gate acceptance. ALL seats share seeds, not independent trials. Missing pairs are excluded only from paired diagnostics; timing/spend retain every finished match. Fees include rerolls once. No-purchase/no-3-star runs stay censored, never success-only quantiles.')
  return lines.join('\n')
}

export function decisionColumns(decisions?: TechDecision[]) {
  if (decisions === undefined) return {}
  const checked = z.array(TechDecisionSchema).parse(decisions)
  return { techDecisionCount: checked.length, techDecisions: JSON.stringify(checked) }
}

export function techValueContent(base: Content, catalogue: 'current' | 't367' | 't367-crm' = 'current') {
  z.enum(['current', 't367', 't367-crm']).parse(catalogue)
  if (catalogue === 'current') return experimentContent(base)
  const tech = structuredClone(catalogue === 't367' ? betaTechT367 : base.tech)
  if (catalogue === 't367-crm') {
    if (!tech) throw new Error('CRM catalogue requires technology content')
    const crm = betaTechT367.families.find(row => row.id === 'crm')!
    const row = tech.families.find(row => row.id === 'crm')
    if (!row) throw new Error('CRM catalogue requires a CRM family')
    row.basePriceVnd = crm.basePriceVnd
    row.stars.forEach((star, index) => { star.weeklyFeeVnd = crm.stars[index]!.weeklyFeeVnd })
  }
  return experimentContent(ContentSchema.parse({ ...base, tech }))
}

export function runTechValueExperiment(experiment: ReturnType<typeof createExperiment>, base: Content, metadata: BetaMetadata, directory: string) {
  const content = techValueContent(base, experiment.catalogue)
  experiment.arms.forEach(arm => armContent(content, z.enum(techArms).parse(arm.id)))
  const sourceSha256 = Object.fromEntries(['beta-tech-value.ts', 'beta-common.ts', '../tech-player.ts', '../service2-player.ts', '../match.ts']
    .map(path => [path, hash(readFileSync(new URL(path, import.meta.url), 'utf8'))]))
  const provenance = { contentSha256: hash(JSON.stringify(content)), sourceSha256, preset: JSON.stringify(BETA_PRESET), node: process.version }
  const identity = hash(JSON.stringify({ provenance, metadata: { ...metadata, startedAt: undefined },
    ...(experiment.npcModel === undefined ? {} : { npcModel: experiment.npcModel }),
    ...(experiment.decisions ? { decisions: true } : {}) }))
  const results: TechCheckpoint[] = []
  for (const seat of experiment.seats) for (const seed of experiment.seeds) for (const arm of experiment.arms) {
    const config = matchConfig(seed, content, BETA_PRESET.model, experiment.npcModel ?? BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule,
      BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
    let state = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
      ...profiles.map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))])
    state = startMatch(state, setupPicks(state, config, content, { regionId: seat.regionId, categoryId: seat.categoryId }), content, 30_000)
    let previous: WeeklyReport | undefined
    const rows: TechCheckpoint['rows'] = []
    for (let week = 1; week <= 52; week++) {
      state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
      const decisions: TechDecision[] | undefined = experiment.decisions ? [] : undefined
      const reroll = arm.id === 'reroll-one' || arm.id === 'reroll-max'
      const policy = reroll || experiment.decisions && arm.id !== 'none'
        ? [...(!reroll && week === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: arm.priceIndexBps }] : []),
          ...techPlayer(state, content, previous, arm.coverDays, config, arm.id === 'tech1',
            arm.id === 'reroll-one' ? 'one' : arm.id === 'reroll-max' ? 'max' : 'none',
            decisions ? decision => decisions.push(decision) : undefined)]
        : playerPolicy(arm, state, content, config, previous)
      const rejected = validateCommands(state, 'player', policy, content, config).rejected
      if (rejected.length) throw new Error(`ERROR tech-command seed=${seed} week=${week}: ${JSON.stringify(rejected)}`)
      const resolved = resolveWeek(state, roundCommands(state, config, content, policy), config, content)
      if (resolved.report.commandsDropped) throw new Error(`ERROR tech-dropped seed=${seed} week=${week}`)
      rows.push(...weeklyRows(arm, seat, seed, state, resolved, 0).map(row => {
        const tech = resolved.state.techState!.companies.find(company => company.companyId === row.companyId)!
        const rerollEntries = resolved.ledger.filter(entry => entry.companyId === row.companyId && entry.cause === 'Làm mới cửa hàng công nghệ')
        return rowSchema.parse({ ...row, maxStars: Math.max(0, ...tech.products.map(row => row.stars)), rerolls: rerollEntries.length,
          rerollSpendVnd: safeSum(rerollEntries.flatMap(entry => entry.lines).filter(line => line.account === 'tech_fees').map(line => line.debit - line.credit)),
          ...decisionColumns(decisions === undefined ? undefined : row.profile === 'PLAYER' ? decisions : []) })
      }))
      state = resolved.state; previous = resolved.report
    }
    const checkpoint = validateCheckpoint({ format: 1, identity, arm: arm.id, seed, seat, selectedArms: experiment.arms.map(row => row.id), rows,
      metadata, provenance, canonical: previous!.finalResult!.rankings, input: { state, targets: content.scoringTargets!, companies: state.scoring!.companies,
        weeks: state.scoring!.weeks, scoringV2: content.scoringV2!, startingCashVnd: content.startingCashVnd } })
    writeCheckpoint(directory, checkpoint)
    results.push(checkpoint)
    console.log(`finished seed=${seed} seat=${seat.id} arm=${arm.id}; checkpoint flushed`)
  }
  return results
}

export function parseCli(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    seeds: { type: 'string' }, 'seed-from': { type: 'string' }, seats: { type: 'string' }, 'seat-from': { type: 'string' },
    arms: { type: 'string' }, 'output-dir': { type: 'string' }, summarize: { type: 'string', multiple: true },
    decisions: { type: 'boolean' }, 'npc-model': { type: 'string' }, catalogue: { type: 'string' },
  } })
  if (positionals[0] !== 'beta-tech-value') throw new Error('Expected beta-tech-value')
  if (values.summarize) {
    if (Object.keys(values).some(key => key !== 'summarize' && key !== 'output-dir')) throw new Error('--summarize cannot simulate')
    return { directories: z.array(text).nonempty().parse([...values.summarize, ...positionals.slice(1)]), outputDir: text.optional().parse(values['output-dir']) }
  }
  if (positionals.length !== 1) throw new Error('Unexpected technology arguments')
  const integer = z.string().regex(/^\d+$/).transform(Number).pipe(uint).optional()
  return { experiment: createExperiment({ seeds: integer.parse(values.seeds), seedFrom: integer.parse(values['seed-from']),
    seats: integer.parse(values.seats), seatFrom: integer.parse(values['seat-from']), arms: values.arms?.split(','),
    decisions: values.decisions, npcModel: values['npc-model'], catalogue: values.catalogue }), outputDir: text.optional().parse(values['output-dir']) }
}

export async function runCli(args = process.argv.slice(2)) {
  try {
    const parsed = parseCli(args), directory = parsed.outputDir ?? fileURLToPath(new URL('../../results/beta-tech-value/arms/', import.meta.url))
    let checkpoints: TechCheckpoint[]
    if (parsed.directories) checkpoints = mergeCheckpoints(parsed.directories)
    else {
      let gitCommit = 'unknown'
      try { gitCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
      catch { /* Source archives need not contain Git metadata. */ }
      const { version } = z.object({ version: text }).parse(JSON.parse(readFileSync(new URL('../../../contracts/package.json', import.meta.url), 'utf8')))
      checkpoints = runTechValueExperiment(parsed.experiment, loadContent('an-phu-beta'),
        { gitCommit, contractsVersion: version, startedAt: new Date().toISOString() }, directory)
    }
    mkdirSync(directory, { recursive: true })
    if (checkpoints.length) writeFileSync(join(directory, 'rows.csv'), toBetaCsv(checkpoints.flatMap(row => row.rows)))
    const report = summarizeCheckpoints(checkpoints)
    writeFileSync(join(directory, 'summary.md'), report + '\n')
    console.log(report)
  } catch (error) {
    console.error(`ERROR beta-tech-value: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}

if (direct) await runCli(['beta-tech-value', ...process.argv.slice(2)])
