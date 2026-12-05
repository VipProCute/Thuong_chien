import { createHash } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, SeedSchema, type Content } from '@tc/contracts'
import { createInitialState, createRng, pickNpcSetup, resolveWeek, roundCommands, seedFor, startMatch } from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from '../match.ts'
import { eligibleSeats, experimentContent, profiles, safeSum, weeklyRows, type BetaMetadata, type Seat } from './beta-common.ts'

const occupancySchema = z.array(z.number().int().min(1).max(3)).nonempty()
  .refine(values => new Set(values).size === values.length, 'Duplicate occupancy')
const optionsSchema = z.strictObject({
  seeds: z.number().int().positive().max(10_000).default(1), seedFrom: SeedSchema.default(1),
  seats: z.number().int().positive().max(100).optional(), seatFrom: z.number().int().nonnegative().max(99).default(0),
  occupancy: occupancySchema.default([1, 2, 3]),
}).refine(value => value.seedFrom + value.seeds - 1 <= 0xffff_ffff, 'Seed range exceeds uint32')
export type SeatParExperiment = { name: 'seat-par'; weeks: 52; seeds: number[]; seats: Seat[]; occupancy: number[] }
export type SeatParRow = {
  seed: number; seat: string; occupancy: number; companyId: string; profile: string
  profit: number; revenue: number; cash: number; bankrupt: number | null
}
export type ParRow = { seat: string; occupancy: number; n: number; mean: number; sd: number; min: number; max: number }
type Job = { seed: number; seat: Seat; occupancy: number; shift: number }

export function createExperiment(input: z.input<typeof optionsSchema> = {}): SeatParExperiment {
  const options = optionsSchema.parse(input), seats = eligibleSeats(loadContent('an-phu-beta'))
  const count = options.seats ?? seats.length - options.seatFrom
  if (options.seatFrom >= seats.length || options.seatFrom + count > seats.length) throw new Error('Requested seats exceed offered Beta seats')
  return { name: 'seat-par', weeks: 52, seeds: Array.from({ length: options.seeds }, (_, index) => options.seedFrom + index),
    seats: seats.slice(options.seatFrom, options.seatFrom + count), occupancy: options.occupancy }
}

export function runSeatParJob(job: Job, content: Content, weeks: number): SeatParRow[] {
  const { seed, seat, occupancy, shift } = job
  let week = 0
  try {
    const config = matchConfig(seed, content, BETA_PRESET.model, 'utility-v3', 'off',
      BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
    let state = createInitialState(config, content, Array.from({ length: 8 }, (_, index) => ({
      id: `npc-${index}`, name: `NPC ${index + 1}`, profile: profiles[(index + shift) % profiles.length],
    })))
    const target = `${seat.regionId}|${seat.categoryId}`, taken = new Map<string, number>([[target, occupancy]])
    const picks = state.companies.slice(0, occupancy).map(company => ({ companyId: company.id, regionId: seat.regionId, categoryId: seat.categoryId }))
    for (const company of state.companies.slice(occupancy)) {
      const rng = () => createRng(seedFor(seed, `npc-setup:${company.id}`, 0))
      let pick = pickNpcSetup(state, company.id, content, rng(), config.npcModel, taken)
      if (`${pick.regionId}|${pick.categoryId}` === target) {
        // Saturation removes only the forbidden seat from v3's lonely/open pools; eight companies cannot fill all offered seats.
        pick = pickNpcSetup(state, company.id, content, rng(), config.npcModel, new Map([...taken, [target, Number.MAX_SAFE_INTEGER]]))
      }
      if (`${pick.regionId}|${pick.categoryId}` === target) throw new Error('NPC picker rejoined the pinned seat')
      picks.push({ companyId: company.id, ...pick })
      const key = `${pick.regionId}|${pick.categoryId}`
      taken.set(key, (taken.get(key) ?? 0) + 1)
    }
    state = startMatch(state, picks, content, 30_000)
    if (state.companies.filter(company => company.regionId === seat.regionId && company.categoryId === seat.categoryId).length !== occupancy) {
      throw new Error('Setup occupancy differs from requested occupancy')
    }
    const rows: SeatParRow[] = state.companies.slice(0, occupancy).map(company => ({
      seed, seat: seat.id, occupancy, companyId: company.id, profile: company.profile,
      profit: 0, revenue: 0, cash: company.cash, bankrupt: null,
    }))
    for (week = 1; week <= weeks; week++) {
      state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
      const commands = roundCommands(state, config, content, [])
      // resolveWeek requires a PLAYER report recipient; commands use all real NPC profiles, restored before the next decision.
      const resolved = resolveWeek({ ...state, companies: state.companies.map((company, index) => index === 0 ? { ...company, profile: 'PLAYER' } : company) }, commands, config, content)
      const metrics = weeklyRows({ id: 'seat-par', priceIndexBps: 10000, coverDays: 14 }, seat, seed, state, resolved)
      for (const row of rows) {
        const metric = metrics.find(metric => metric.companyId === row.companyId)!
        if (metric.bankrupt === '') throw new Error('Canonical insolvency telemetry missing')
        row.profit = safeSum([row.profit, metric.profitVnd]); row.revenue = safeSum([row.revenue, metric.revenueVnd])
        row.cash = metric.cashVnd
        if (metric.bankrupt === 1) row.bankrupt ??= week
      }
      state = { ...resolved.state, companies: resolved.state.companies.map((company, index) => ({ ...company, profile: profiles[(index + shift) % profiles.length] })) }
    }
    return rows
  } catch (cause) {
    throw new Error(`ERROR seat-par seed=${seed} week=${week} seat=${seat.id} occupancy=${occupancy} shift=${shift}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
  }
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
import(workerData.url).then(({ runSeatParJob }) => {
  parentPort.on('message', ({ index, job }) => {
    parentPort.postMessage({ index, rows: runSeatParJob(job, workerData.content, workerData.weeks) });
  });
  parentPort.postMessage({ ready: true });
});
`

// Rows go to the log as each job ends, so a run killed at a time limit still leaves usable rows (`ROW {json}`).
const logRows = (rows: SeatParRow[]) => { for (const row of rows) console.log(`ROW ${JSON.stringify(row)}`) }

async function parallelRows(jobs: Job[], content: Content, weeks: number, count: number): Promise<SeatParRow[]> {
  const workers: Worker[] = [], results = new Array<SeatParRow[]>(jobs.length)
  let cursor = 0, completed = 0
  try {
    return await new Promise((resolve, reject) => {
      for (let index = 0; index < Math.min(count, jobs.length); index++) {
        const worker = new Worker(workerSource, { eval: true, workerData: { url: import.meta.url, content, weeks } })
        workers.push(worker)
        worker.on('error', reject)
        worker.on('exit', code => { if (completed !== jobs.length) reject(new Error(`Seat-par worker exited ${code}`)) })
        worker.on('message', (message: { ready?: boolean; index: number; rows: SeatParRow[] }) => {
          if (!message.ready) {
            results[message.index] = message.rows
            console.log(`job ${++completed}/${jobs.length} seed=${jobs[message.index].seed} seat=${jobs[message.index].seat.id} occupancy=${jobs[message.index].occupancy} shift=${jobs[message.index].shift}`)
            logRows(message.rows)
            if (completed === jobs.length) return resolve(results.flat())
          }
          if (cursor < jobs.length) { const index = cursor++; worker.postMessage({ index, job: jobs[index] }) }
        })
      }
    })
  } finally { await Promise.all(workers.map(worker => worker.terminate())) }
}

export function aggregatePar(rows: SeatParRow[]): ParRow[] {
  const groups = new Map<string, SeatParRow[]>()
  for (const row of rows) {
    const key = `${row.seat}|${row.occupancy}`, group = groups.get(key) ?? []
    group.push(row); groups.set(key, group)
  }
  return [...groups.values()].map(group => {
    const n = group.length, mean = group.reduce((sum, row) => sum + row.profit / n, 0)
    return { seat: group[0].seat, occupancy: group[0].occupancy, n, mean,
      sd: n > 1 ? Math.sqrt(group.reduce((sum, row) => sum + (row.profit - mean) ** 2 / (n - 1), 0)) : 0,
      min: group.reduce((min, row) => Math.min(min, row.profit), Infinity), max: group.reduce((max, row) => Math.max(max, row.profit), -Infinity) }
  })
}

export async function runSeatParExperiment(experiment: SeatParExperiment, base: Content, metadata: BetaMetadata,
  options: { testWeeks?: number } = {}) {
  const definition = z.strictObject({ name: z.literal('seat-par'), weeks: z.literal(52), seeds: z.array(SeedSchema).nonempty(),
    seats: z.array(z.strictObject({ id: z.string(), regionId: z.string(), categoryId: z.string() })).nonempty(), occupancy: occupancySchema }).parse(experiment)
  const parsed = ContentSchema.parse(base), seats = eligibleSeats(parsed)
  if (parsed.contentVersion !== loadContent('an-phu-beta').contentVersion
    || new Set(definition.seeds).size !== definition.seeds.length || new Set(definition.seats.map(seat => seat.id)).size !== definition.seats.length
    || definition.seats.some(seat => !seats.some(candidate => candidate.id === seat.id && candidate.regionId === seat.regionId && candidate.categoryId === seat.categoryId))) {
    throw new Error('Invalid Beta seat-par content, seeds or offered seats')
  }
  const weeks = z.number().int().min(1).max(52).parse(options.testWeeks ?? 52), count = Number(process.env.TC_THREADS ?? 1)
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('TC_THREADS must be a positive integer')
  const content = experimentContent(parsed), started = performance.now()
  // One profile shift per seed (rotating with the seed) keeps a full 97-seat × 3-occupancy run near 300 matches per seed.
  const jobs = definition.seats.flatMap(seat => definition.seeds.flatMap(seed => definition.occupancy.map(occupancy =>
    ({ seat, seed, occupancy, shift: (seed - 1) % profiles.length }))))
  const rows = count > 1 && jobs.length > 1 ? await parallelRows(jobs, content, weeks, count) : jobs.flatMap((job, index) => {
    const rows = runSeatParJob(job, content, weeks)
    console.log(`job ${index + 1}/${jobs.length} seed=${job.seed} seat=${job.seat.id} occupancy=${job.occupancy} shift=${job.shift}`)
    logRows(rows)
    return rows
  })
  const par = aggregatePar(rows)
  const { seed: _seed, matchId: _matchId, ...effectiveConfig } = matchConfig(definition.seeds[0], content, BETA_PRESET.model,
    'utility-v3', 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  return { rows, par, csv: toSeatParCsv(rows), parCsv: toParCsv(par), manifest: {
    ...metadata, ...definition, contentName: 'an-phu-beta', contentVersion: content.contentVersion,
    contentSha256: createHash('sha256').update(JSON.stringify(content)).digest('hex'), node: process.version,
    elapsedMs: Math.round(performance.now() - started), weeksExecuted: weeks, offeredSeats: seats.length,
    effectiveConfig, profiles, profileShifts: [...new Set(definition.seeds.map(seed => (seed - 1) % profiles.length))],
    measurement: {
      setup: 'Eight NPCs, first n pinned; remaining utility-v3 picks count pinned occupancy and exclude the target via saturation on retry. Seeds use the shared per-company setup/decision streams.',
      rotation: 'One shift per seed: shift = (seed - 1) % 7; NPC slot i has profiles[(i + shift) % 7]; use 7 consecutive seeds to visit every profile in every slot. Rows are in seat/seed/occupancy/shift/company order. The eighth slot repeats the first profile; every slot visits all profiles.',
      reporting: 'Commands generated with all NPC profiles. Only during resolveWeek, slot 0 is a PLAYER report recipient; its real profile is restored before the next decision. No harness player policy or extra company.',
      money: 'Per pinned NPC: sum beta-common weekly ledger profit/revenue; cash is terminal cash. bankrupt is first canonical sticky scoring insolvency week, blank if none.',
      par: 'Arithmetic mean per pinned-company appearance; n counts company appearances, not independent seeds. sd is sample standard deviation (n-1); singleton sd=0. Nonpositive means are reported, never clamped.',
    }, limits: ['Events/seasons/risks off; utility-v3 only. Occupancy 3 is exactly three, not a measurement of 4+.',
      'Rotations and same-match companies are correlated. Short testWeeks and partial seats are diagnostics, not frozen 52-week par.'],
  } }
}

export function summary(par: ParRow[], weeks = 52): string {
  const nonpositive = par.filter(row => row.mean <= 0)
  return [`Seat par: ${weeks} weeks; ${par.length} seat × occupancy groups`,
    `Seats with mean profit <= 0: ${new Set(nonpositive.map(row => row.seat)).size} (${nonpositive.length} seat × occupancy groups); par must be positive.`,
    'Seat | occupancy | n samples | mean profit VND | sd | min | max',
    ...par.map(row => `${row.seat} | ${row.occupancy} | ${row.n} | ${row.mean} | ${row.sd} | ${row.min} | ${row.max}`)].join('\n')
}

function csv<T extends object>(rows: T[], columns: (keyof T)[]): string {
  const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
  return [columns.join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\n') + '\n'
}
export const toSeatParCsv = (rows: SeatParRow[]) => csv(rows, ['seed', 'seat', 'occupancy', 'companyId', 'profile', 'profit', 'revenue', 'cash', 'bankrupt'])
export const toParCsv = (rows: ParRow[]) => csv(rows, ['seat', 'occupancy', 'n', 'mean', 'sd', 'min', 'max'])

export default createExperiment()
