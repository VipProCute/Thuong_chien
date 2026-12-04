import { createHash } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, SeedSchema, type Content } from '@tc/contracts'
import { createInitialState, resolveWeek, roundCommands, setupPicks, startMatch } from '@tc/sim-core'
import { seatAvailable, SEAT_UNAVAILABLE_REASON } from '@tc/contracts'
import { checkInvariants } from '../invariants.ts'
import { BETA_PRESET, matchConfig, type MatchResult } from '../match.ts'
import { experimentContent, playerPolicy, profiles, safeSum, weeklyRows, type BetaMetadata, type Seat } from './beta-common.ts'

const arm = { id: 'p100-c14', priceIndexBps: 10000, coverDays: 14, player: 'service2' } as const
const optionsSchema = z.strictObject({
  seeds: z.number().int().positive().max(10_000).default(1), seedFrom: SeedSchema.default(1),
  seats: z.number().int().positive().max(100).optional(), seatFrom: z.number().int().nonnegative().max(99).default(0),
}).refine(value => value.seedFrom + value.seeds - 1 <= 0xffff_ffff, 'Seed range exceeds uint32')
export type CoverageExperiment = { name: 'beta-coverage'; weeks: 52; seeds: number[]; seats: Seat[] }
export type CoverageRow = {
  seat: string; regionId: string; categoryId: string; seed: number; status: 'offered' | 'not offered'; reason: string; weeksCompleted: number
  crash: string; invariantFailures: string[]; bankruptWeek: number | null
  revenueVnd: number; profitVnd: number; endingCashVnd: number; packsSold: number; stockoutDays: number
}
type CoverageWeeklyRow = {
  seat: string; seed: number; week: number; cashVnd: number; warehousePacks: number; gtPacksDelivered: number
  shelfPacks: number; packsSold: number; ownStockoutDays: number; revenueVnd: number; profitVnd: number
}
const weeklyColumns: (keyof CoverageWeeklyRow)[] = ['seat', 'seed', 'week', 'cashVnd', 'warehousePacks', 'gtPacksDelivered',
  'shelfPacks', 'packsSold', 'ownStockoutDays', 'revenueVnd', 'profitVnd']
type Job = { seed: number; seat: Seat }
type JobResult = { row: CoverageRow; weeklyRows: CoverageWeeklyRow[] }

function allSeats(content: Content): Seat[] {
  // Keep unavailable seats in the matrix as "not offered", without simulating them.
  return content.regions.filter(region => region.open).flatMap(region => content.categories.map(category =>
    ({ id: `${region.id}-${category.id}`, regionId: region.id, categoryId: category.id })))
}

export function createExperiment(input: z.input<typeof optionsSchema> = {}): CoverageExperiment {
  const options = optionsSchema.parse(input), seats = allSeats(loadContent('an-phu-beta'))
  const count = options.seats ?? seats.length - options.seatFrom
  if (options.seatFrom >= seats.length || options.seatFrom + count > seats.length) throw new Error('Requested seats exceed Beta coverage matrix')
  return { name: 'beta-coverage', weeks: 52,
    seeds: Array.from({ length: options.seeds }, (_, index) => options.seedFrom + index),
    seats: seats.slice(options.seatFrom, options.seatFrom + count) }
}

function simulate(job: Job, content: Content, weeks: number): { match: MatchResult; crash: string } {
  const { seed, seat } = job
  const config = matchConfig(seed, content, BETA_PRESET.model, BETA_PRESET.npc, 'off',
    BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  const match: MatchResult = { seed, weeks: 52, content, model: config.marketModel, npc: config.npcModel,
    events: config.events, capacityRule: config.capacityRule, priceMath: config.priceMath, stateRules: config.stateRules,
    states: [], reports: [], ledger: [], commands: [], stateHashes: [],
    rerun: () => {
      const replay = simulate(job, content, match.reports.length)
      if (replay.crash) throw new Error(replay.crash)
      return replay.match
    } }
  let week = 0
  try {
    let state = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
      ...profiles.map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))])
    state = startMatch(state, setupPicks(state, config, content, { regionId: seat.regionId, categoryId: seat.categoryId }), content, 30_000)
    const player = state.companies.find(company => company.profile === 'PLAYER')!
    if (player.regionId !== seat.regionId || player.categoryId !== seat.categoryId) throw new Error('Player seat differs from coverage job')
    match.states.push(state)
    for (week = 1; week <= weeks; week++) {
      state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
      const commands = roundCommands(state, config, content, playerPolicy(arm, state, content, config, match.reports.at(-1)))
      const resolved = resolveWeek(state, commands, config, content)
      match.commands.push(commands); match.reports.push(resolved.report); match.states.push(resolved.state)
      match.ledger.push(...resolved.ledger); match.stateHashes.push(resolved.stateHash)
      state = resolved.state
    }
    return { match, crash: '' }
  } catch (error) {
    return { match, crash: `ERROR beta-coverage seed=${seed} week=${week} seat=${seat.id}: ${error instanceof Error ? error.message : String(error)}` }
  }
}

export function runCoverageJob(job: Job, content: Content, weeks: number, weekly = false): JobResult {
  const supplyRows: CoverageWeeklyRow[] = []
  const available = seatAvailable(content, job.seat.regionId, job.seat.categoryId)
  const row: CoverageRow = { seat: job.seat.id, regionId: job.seat.regionId, categoryId: job.seat.categoryId, seed: job.seed,
    status: available ? 'offered' : 'not offered', reason: available ? '' : SEAT_UNAVAILABLE_REASON,
    weeksCompleted: 0, crash: '', invariantFailures: [], bankruptWeek: null,
    revenueVnd: 0, profitVnd: 0, packsSold: 0, stockoutDays: 0, endingCashVnd: content.startingCashVnd }
  if (!available) return { row, weeklyRows: supplyRows }
  const { match, crash } = simulate(job, content, weeks)
  row.weeksCompleted = match.reports.length; row.crash = crash
  row.endingCashVnd = match.states.at(-1)?.companies.find(company => company.profile === 'PLAYER')?.cash ?? content.startingCashVnd
  try { if (match.states.length) row.invariantFailures.push(...checkInvariants(match)) }
  catch (error) { row.invariantFailures.push(`ERROR beta-coverage-invariants seed=${job.seed} week=${match.reports.length}: ${String(error)}`) }
  let week = 0
  try {
    for (const [index, report] of match.reports.entries()) {
      week = report.round
      const metrics = weeklyRows(arm, job.seat, job.seed, match.states[index], {
        state: match.states[index + 1], report, stateHash: match.stateHashes[index],
        ledger: match.ledger.filter(entry => entry.week === week),
      }).find(row => row.profile === 'PLAYER')!
      if (metrics.bankrupt === '') throw new Error('Canonical insolvency telemetry missing')
      if (metrics.bankrupt === 1) row.bankruptWeek ??= week
      row.revenueVnd = safeSum([row.revenueVnd, metrics.revenueVnd])
      row.profitVnd = safeSum([row.profitVnd, metrics.profitVnd])
      row.packsSold = safeSum([row.packsSold, metrics.gtPacksSold])
      if (report.ownStockoutDays === undefined) throw new Error('Owner stockout telemetry missing')
      row.stockoutDays = safeSum([row.stockoutDays, report.ownStockoutDays])
      if (weekly) {
        const state = match.states[index + 1]
        supplyRows.push({ seat: job.seat.id, seed: job.seed, week, cashVnd: report.kpi.cash,
          warehousePacks: safeSum(state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE'
            && lot.location.companyId === report.companyId).map(lot => lot.qty)),
          gtPacksDelivered: safeSum(report.clusterSku.map(row => row.delivered)),
          shelfPacks: safeSum(state.inventoryLots.filter(lot => lot.location.kind === 'SHELF'
            && lot.supplierCompanyId === report.companyId).map(lot => lot.qty)),
          packsSold: metrics.gtPacksSold, ownStockoutDays: report.ownStockoutDays,
          revenueVnd: metrics.revenueVnd, profitVnd: metrics.profitVnd })
      }
    }
  } catch (error) {
    row.crash = [row.crash, `ERROR beta-coverage-metrics seed=${job.seed} week=${week} seat=${job.seat.id}: ${String(error)}`].filter(Boolean).join('; ')
  }
  return { row, weeklyRows: supplyRows }
}

const workerSource = `
const { parentPort, workerData } = require('node:worker_threads');
const { registerHooks } = require('node:module');
registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context); }
  catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && specifier.endsWith('.js'))
      return nextResolve(specifier.slice(0, -3) + '.ts', context);
    throw error;
  }
}});
import(workerData.url).then(({ runCoverageJob }) => {
  parentPort.on('message', ({ index, job }) => {
    try { parentPort.postMessage({ index, result: runCoverageJob(job, workerData.content, workerData.weeks, workerData.weekly) }); }
    catch (error) { throw new Error('ERROR beta-coverage-worker seed=' + job.seed + ' week=unknown seat=' + job.seat.id + ': ' + String(error)); }
  });
  parentPort.postMessage({ ready: true });
});
`

async function parallelRows(jobs: Job[], content: Content, weeks: number, count: number, weekly: boolean): Promise<JobResult[]> {
  const workers: Worker[] = [], rows = new Array<JobResult>(jobs.length)
  let cursor = 0, completed = 0
  try {
    return await new Promise((resolve, reject) => {
      for (let index = 0; index < Math.min(count, jobs.length); index++) {
        const worker = new Worker(workerSource, { eval: true, workerData: { url: import.meta.url, content, weeks, weekly } })
        workers.push(worker)
        worker.on('error', reject)
        worker.on('exit', code => { if (completed !== jobs.length) reject(new Error(`Coverage worker exited ${code}`)) })
        worker.on('message', (message: { ready?: boolean; index: number; result: JobResult }) => {
          if (!message.ready) {
            rows[message.index] = message.result
            console.log(`job ${++completed}/${jobs.length} seed=${message.result.row.seed} seat=${message.result.row.seat}`)
            if (completed === jobs.length) return resolve(rows)
          }
          if (cursor < jobs.length) { const index = cursor++; worker.postMessage({ index, job: jobs[index] }) }
        })
      }
    })
  } finally { await Promise.all(workers.map(worker => worker.terminate())) }
}

export async function runCoverageExperiment(experiment: CoverageExperiment, base: Content, metadata: BetaMetadata,
  options: { testWeeks?: number; weekly?: boolean } = {}) {
  const definition = z.strictObject({ name: z.literal('beta-coverage'), weeks: z.literal(52),
    seeds: z.array(SeedSchema).nonempty(), seats: z.array(z.strictObject({ id: z.string(), regionId: z.string(), categoryId: z.string() })).nonempty() }).parse(experiment)
  const parsed = ContentSchema.parse(base), seats = allSeats(parsed)
  if (parsed.contentVersion !== loadContent('an-phu-beta').contentVersion
    || new Set(definition.seeds).size !== definition.seeds.length || new Set(definition.seats.map(seat => seat.id)).size !== definition.seats.length
    || definition.seats.some(seat => !seats.some(candidate => candidate.id === seat.id && candidate.regionId === seat.regionId && candidate.categoryId === seat.categoryId))) {
    throw new Error('Invalid Beta coverage content, seeds or seats')
  }
  const weeks = z.number().int().min(1).max(52).parse(options.testWeeks ?? 52)
  const weekly = z.boolean().default(false).parse(options.weekly)
  const count = Number(process.env.TC_THREADS ?? 1)
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('TC_THREADS must be a positive integer')
  const content = experimentContent(parsed), started = performance.now()
  const jobs = definition.seats.flatMap(seat => definition.seeds.map(seed => ({ seat, seed })))
  const results = count > 1 && jobs.length > 1 ? await parallelRows(jobs, content, weeks, count, weekly) : jobs.map((job, index) => {
    const result = runCoverageJob(job, content, weeks, weekly)
    console.log(`job ${index + 1}/${jobs.length} seed=${job.seed} seat=${job.seat.id}`)
    return result
  })
  const rows = results.map(result => result.row)
  const { seed: _seed, matchId: _matchId, ...effectiveConfig } = matchConfig(definition.seeds[0], content, BETA_PRESET.model,
    BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  return { rows, ...(weekly ? { weeklyCsv: toCoverageWeeklyCsv(results.flatMap(result => result.weeklyRows)) } : {}),
    manifest: { ...metadata, ...definition, contentName: 'an-phu-beta', contentVersion: content.contentVersion,
    contentSha256: createHash('sha256').update(JSON.stringify(content)).digest('hex'), node: process.version,
    elapsedMs: Math.round(performance.now() - started), weeksExecuted: weeks, matrixSeats: seats.length,
    completeMatrix: definition.seats.length === seats.length && weeks === 52,
    arm, profiles, effectiveConfig,
    measurement: { ...(weekly ? {
      weekly: 'weekly.csv contains the pinned player for each completed seat/seed/week from the same simulation; unavailable seats have no weekly rows. Cash and stocks are end-of-week; deliveries, sell-out and shelf stock are own GT packs; money uses the annual ledger metrics. Placed-PO packs/value, received packs and unmet-demand packs are omitted: reports/end states do not retain complete weekly totals; pending POs, surviving lots and opening day-1 market losses are not substitutes.',
    } : {}), invariants: 'checkInvariants on every company and completed week, including reporting projections and full deterministic replay.',
      bankruptcy: 'First player week with canonical sticky scoring insolvency; null = none.',
      sales: 'Player GT shelf sell-out packs, not wholesale stock-in; stockoutDays is the sum of ownStockoutDays (0..7 per week).',
      money: 'Player ledger revenue/profit summed over completed weeks; ending cash from the last completed state.',
      failures: 'Offered seats only: crash, incomplete duration, invariant failure, player bankruptcy or zero player sell-out. Every requested seed/seat produces one row.',
      availability: 'Shared seatAvailable checks any compatible outlet in the region, not the starting outlet prefix. Unavailable seats are not offered with a reason, never simulated or counted as failures; their numeric fields are unmeasured placeholders.' },
    limits: ['No-tech service2 p100-c14; NPCs use the Beta preset. Events/seasons/risks are off, as in the other Beta baseline experiments.',
      'Partial seat batches and testWeeks are diagnostics, not full 52-week matrix acceptance. Invariants include NPCs; economic viability metrics cover the pinned player.'] } }
}

export function summary(rows: CoverageRow[], expectedWeeks = 52): string {
  const offered = rows.filter(row => row.status !== 'not offered')
  const failures = offered.filter(row => row.crash || row.weeksCompleted !== expectedWeeks || row.invariantFailures.length || row.bankruptWeek !== null || row.packsSold === 0)
  const result = rows.length > 0 && offered.length === 0 ? 'NOT OFFERED' : offered.length > 0 && failures.length === 0 ? 'PASS' : 'FAIL'
  return [`Beta coverage: ${result} (${rows.length} seat-seed jobs; ${rows.length - offered.length} not offered; ${failures.length} failures; ${expectedWeeks} weeks required)`,
    'Seat | seed | status | reason | weeks | invariant failures | bankrupt week | revenue VND | profit VND | ending cash VND | packs sold | stockout days | crash',
    ...rows.map(row => row.status === 'not offered' ? `${row.seat} | ${row.seed} | not offered | ${row.reason} | ${Array(9).fill('n/a').join(' | ')}`
      : `${row.seat} | ${row.seed} | offered | ${row.reason} | ${row.weeksCompleted} | ${row.invariantFailures.length} | ${row.bankruptWeek ?? 'none'} | ${row.revenueVnd} | ${row.profitVnd} | ${row.endingCashVnd} | ${row.packsSold} | ${row.stockoutDays} | ${row.crash}`),
    ...rows.flatMap(row => row.invariantFailures.map(error => `${row.seat}: ${error}`))].join('\n')
}

export function toCoverageCsv(rows: CoverageRow[]): string {
  if (!rows.length) throw new Error('No coverage rows')
  const columns = Object.keys(rows[0]) as (keyof CoverageRow)[]
  const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
  return [columns.join(','), ...rows.map(row => columns.map(column => cell(Array.isArray(row[column]) ? JSON.stringify(row[column]) : row[column])).join(','))].join('\n') + '\n'
}

function toCoverageWeeklyCsv(rows: CoverageWeeklyRow[]): string {
  const cell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`
  return [weeklyColumns.join(','), ...rows.map(row => weeklyColumns.map(column => cell(row[column])).join(','))].join('\n') + '\n'
}

export default createExperiment()
