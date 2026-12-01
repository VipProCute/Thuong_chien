import { availableParallelism } from 'node:os'
import { MessageChannel, receiveMessageOnPort, Worker } from 'node:worker_threads'
import { z } from 'zod'
import { EventsModeSchema, IdSchema, QtySchema, RoundSchema, SeedSchema, SignedMoneyVndSchema, WeekOfYearSchema, type Content } from '@tc/contracts'
import { DEFAULT_MARKET_MODEL, runMatch, type MatchResult, type PlayerOptions } from './match.ts'
import { plans as pricePlans } from './experiments/price-response.ts'

type Events = 'off' | 'on'
const paramsSchema = z.record(z.string(), z.json())
type Params = z.infer<typeof paramsSchema>
export type Plans = Record<string, (params: Params) => NonNullable<PlayerOptions['policy']>>
export type Arm = { id: string; content?: (base: Content) => Content; player?: PlayerOptions; playerForMatch?: (seed: number, content: Content) => PlayerOptions; planId?: string; params?: Params; model?: string; npc?: string; events?: Events; startWeekOfYear?: number }
export type Experiment = { name: string; seeds: number[]; weeks: number; arms: Arm[]; plans?: Plans; events?: Events; startWeekOfYear?: number; summary?: (rows: Row[]) => string
  /** Optional extra CSV columns per company-week (T208 long-run); such experiments run serially because a closure cannot be cloned into workers. */
  extra?: (match: MatchResult, week: number, companyId: string) => Record<string, number | ''> }
export type Row = {
  arm: string; seed: number; week: number; companyId: string; profile: string; events: Events
  packsSold: number; shelfValueVnd: number | ''; marketShareBps: number | ''
  revenueVnd: number | ''; profitVnd: number | ''; cashVnd: number | ''; delivered: number | ''; stockoutDays: number | ''
  extra?: Record<string, number | ''>
}
export type Manifest = {
  name: string; gitCommit: string; contractsVersion: string; contentVersion: string
  seeds: number[]; weeks: number; arms: string[]; models: string[]; events: Events[]; startWeekOfYear?: (number | null)[]; startedAt: string; elapsedMs: number; node: string
}

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
const definition = z.object({
  name: id, seeds: z.array(SeedSchema).min(1), weeks: RoundSchema, events: EventsModeSchema.optional(), startWeekOfYear: WeekOfYearSchema.optional(),
  arms: z.array(z.object({ id, npc: IdSchema.optional(), events: EventsModeSchema.optional(), startWeekOfYear: WeekOfYearSchema.optional(),
    planId: id.optional(), params: paramsSchema.optional() })).min(1),
}).superRefine((value, ctx) => {
  if (new Set(value.seeds).size !== value.seeds.length || new Set(value.arms.map(arm => arm.id)).size !== value.arms.length) {
    ctx.addIssue({ code: 'custom', message: 'Seeds and arm ids must be unique' })
  }
})

// The coordinator observes worker exits while the synchronous caller waits.
const workerSource = `
const { Worker, parentPort, workerData } = require('node:worker_threads');
if (workerData.cell) {
  const { registerHooks } = require('node:module');
  registerHooks({ resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); }
    catch (error) {
      if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && specifier.endsWith('.js'))
        return nextResolve(specifier.slice(0, -3) + '.ts', context);
      throw error;
    }
  }});
  process.env.TC_THREADS = '1';
  import(workerData.url).then(({ runExperiment }) => {
    parentPort.on('message', async ({ index, experiment, base }) => {
      try {
        if (experiment.arms[0].planId) {
          const module = await import(new URL('./experiments/' + experiment.name + '.ts', workerData.url));
          experiment.plans = module.plans;
        }
        parentPort.postMessage({ index, rows: runExperiment(experiment, base).rows });
      } catch (error) { parentPort.postMessage({ error: error instanceof Error ? error.message : String(error) }); }
    });
    parentPort.postMessage({ ready: true });
  }).catch(error => { throw error; });
} else {
  const { port, signal, jobs, base, url, count } = workerData;
  const workers = [], results = new Array(jobs.length);
  let cursor = 0, completed = 0, done = false;
  function finish(message) {
    if (done) return;
    done = true;
    port.postMessage(message);
    Atomics.store(signal, 0, 1); Atomics.notify(signal, 0);
    for (const worker of workers) worker.terminate();
    port.close();
  }
  process.on('uncaughtException', error => finish({ error: error.message }));
  process.on('unhandledRejection', error => finish({ error: error instanceof Error ? error.message : String(error) }));
  try {
    for (let i = 0; i < count; i++) {
      const worker = new Worker(${JSON.stringify('WORKER_SOURCE_PLACEHOLDER')}, { eval: true, workerData: { cell: true, url } });
      workers.push(worker);
      worker.on('error', error => finish({ error: error.message }));
      worker.on('exit', code => { if (!done) finish({ error: 'Experiment worker exited ' + code }); });
      worker.on('message', message => {
        if (message.error !== undefined) return finish({ error: message.error });
        if (!message.ready) {
          results[message.index] = message.rows;
          if (++completed === jobs.length) return finish({ results });
        }
        if (cursor < jobs.length) {
          const index = cursor++;
          worker.postMessage({ index, ...jobs[index] });
        }
      });
    }
  } catch (error) { finish({ error: error instanceof Error ? error.message : String(error) }); }
}`

function parallelRows(experiment: Experiment, base: Content, count: number): Row[] {
  const jobs = experiment.arms.flatMap(arm => {
    const { content: transform, ...serializable } = arm
    const content = transform ? transform(structuredClone(base)) : base
    return experiment.seeds.map(seed => ({ experiment: {
      name: experiment.name, seeds: [seed], weeks: experiment.weeks, arms: [serializable],
      events: experiment.events, startWeekOfYear: experiment.startWeekOfYear,
    }, base: content }))
  })
  const { port1, port2 } = new MessageChannel(), signal = new Int32Array(new SharedArrayBuffer(4))
  const source = workerSource.replace(JSON.stringify('WORKER_SOURCE_PLACEHOLDER'), JSON.stringify(workerSource))
  const worker = new Worker(source, { eval: true, workerData: { port: port2, signal, jobs, base,
    url: import.meta.url, count: Math.min(count, jobs.length) }, transferList: [port2] })
  try {
    Atomics.wait(signal, 0, 0)
    const message = receiveMessageOnPort(port1)?.message as { results?: Row[][]; error?: string } | undefined
    if (!message || message.error !== undefined) throw new Error(message?.error ?? 'Experiment worker returned no result')
    return message.results!.flat()
  } finally { port1.close(); void worker.terminate() }
}

export function runExperiment(experiment: Experiment, base: Content,
  metadata: Pick<Manifest, 'gitCommit' | 'contractsVersion' | 'startedAt'> = {
    gitCommit: 'unknown', contractsVersion: 'unknown', startedAt: '1970-01-01T00:00:00.000Z',
  }): { rows: Row[]; manifest: Manifest } {
  definition.parse(experiment)
  for (const arm of experiment.arms) {
    if (arm.planId && (!experiment.plans || !Object.hasOwn(experiment.plans, arm.planId))) throw new Error(`Unknown plan: ${arm.planId}`)
    if ((!arm.planId && arm.params) || (arm.planId && (arm.player?.policy || arm.playerForMatch))) throw new Error(`Invalid plan arm: ${arm.id}`)
  }
  const started = performance.now()
  const requested = process.env.TC_THREADS === undefined ? Math.max(1, availableParallelism() - 1) : Number(process.env.TC_THREADS)
  if (!Number.isSafeInteger(requested) || requested < 1) throw new Error('TC_THREADS must be a positive integer')
  // Arbitrary closures can capture mutable state and cannot be cloned into workers.
  const parallel = requested > 1 && !experiment.extra && experiment.arms.length * experiment.seeds.length > 1
    && experiment.arms.every(arm => (!arm.content || arm.planId) && !arm.playerForMatch && !arm.player?.policy
      && (!arm.planId || (['price-response', 'g2-balance', 'g3-events'].includes(experiment.name)
        && Object.hasOwn(pricePlans, arm.planId) && experiment.plans![arm.planId] === pricePlans[arm.planId])))
  const rows: Row[] = parallel ? parallelRows(experiment, base, requested) : []
  if (!parallel) for (const arm of experiment.arms) {
    // A content transform must not change the baseline seen by another arm.
    const content = arm.content ? arm.content(structuredClone(base)) : base
    const events = arm.events ?? experiment.events ?? 'off'
    const startWeekOfYear = arm.startWeekOfYear ?? experiment.startWeekOfYear
    for (const seed of experiment.seeds) {
      const player = arm.planId ? { ...arm.player, policy: experiment.plans![arm.planId](arm.params ?? {}) }
        : arm.playerForMatch?.(seed, content) ?? arm.player
      const match = runMatch({ seed, weeks: experiment.weeks, content, player, model: arm.model, npc: arm.npc, events, startWeekOfYear })
      match.reports.forEach((report, index) => {
        const week = index + 1, state = match.states[week]
        for (const company of state.companies) {
          const player = company.id === report.companyId
          rows.push({
            arm: arm.id, seed, week, companyId: company.id, profile: company.profile, events,
            packsSold: QtySchema.parse(state.recentSales.filter(sale => sale.supplierCompanyId === company.id
              && sale.day >= 7 * (week - 1) + 1 && sale.day <= 7 * week).reduce((sum, sale) => sum + sale.qty, 0)),
            shelfValueVnd: player ? report.shelfValueSold : '',
            marketShareBps: state.publicSignals.find(signal => signal.companyId === company.id)?.marketShareBps ?? '',
            revenueVnd: player ? report.revenue : '', profitVnd: player ? report.kpi.profitLastWeek : '',
            cashVnd: player ? report.kpi.cash : '',
            delivered: player ? QtySchema.parse(report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)) : '',
            stockoutDays: player ? report.clusterSku.reduce((sum, row) => sum + row.stockoutDays, 0) : '',
            ...(experiment.extra ? { extra: experiment.extra(match, week, company.id) } : {}),
          })
        }
      })
    }
  }
  return { rows, manifest: {
    name: experiment.name, ...metadata, contentVersion: base.contentVersion, seeds: [...experiment.seeds],
    weeks: experiment.weeks, arms: experiment.arms.map(arm => arm.id), models: experiment.arms.map(arm => arm.model ?? DEFAULT_MARKET_MODEL),
    events: experiment.arms.map(arm => arm.events ?? experiment.events ?? 'off'),
    ...(experiment.startWeekOfYear !== undefined || experiment.arms.some(arm => arm.startWeekOfYear !== undefined)
      ? { startWeekOfYear: experiment.arms.map(arm => arm.startWeekOfYear ?? experiment.startWeekOfYear ?? null) } : {}),
    elapsedMs: Math.round(performance.now() - started), node: process.version,
  } }
}

const columns = ['arm', 'seed', 'week', 'companyId', 'profile', 'packsSold', 'shelfValueVnd', 'marketShareBps',
  'revenueVnd', 'profitVnd', 'cashVnd', 'delivered', 'stockoutDays', 'events'] as const

export function toCsv(rows: Row[]): string {
  const extras = [...new Set(rows.flatMap(row => Object.keys(row.extra ?? {})))]
  return [[...columns, ...extras].join(','), ...rows.map(row => [...columns, ...extras].map(column => {
    const value = String(column in row ? row[column as typeof columns[number]] : row.extra?.[column] ?? '')
    if (/[,"\r\n]/.test(value)) throw new Error(`CSV ${column} must not need quoting`)
    return value
  }).join(','))].join('\n') + '\n'
}

export function median(values: number[]): number {
  if (!values.length) throw new Error('Cannot take the median of no observations')
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2
}

export function armMedians(rows: Omit<Row, 'events'>[]): { arm: string; packsSold: number; profitVnd: number; finalShareBps: number | '' }[] {
  const arms = new Map<string, Map<number, { packs: number; profit: number; week: number; share: number | '' }>>()
  for (const row of rows.filter(row => row.profile === 'PLAYER')) {
    if (!arms.has(row.arm)) arms.set(row.arm, new Map())
    const seeds = arms.get(row.arm)!
    const total = seeds.get(row.seed) ?? { packs: 0, profit: 0, week: 0, share: '' }
    total.packs = QtySchema.parse(total.packs + row.packsSold)
    total.profit = SignedMoneyVndSchema.parse(total.profit + Number(row.profitVnd))
    if (row.week > total.week) { total.week = row.week; total.share = row.marketShareBps }
    seeds.set(row.seed, total)
  }
  return [...arms].map(([arm, seeds]) => {
    const totals = [...seeds.values()], shares = totals.flatMap(total => total.share === '' ? [] : [total.share])
    return { arm, packsSold: median(totals.map(total => total.packs)), profitVnd: median(totals.map(total => total.profit)),
      finalShareBps: shares.length ? median(shares) : '' }
  })
}

export function medianTable(rows: Omit<Row, 'events'>[]): string {
  return ['Arm | Player packs sold | Total profit VND | Final share %', ...armMedians(rows).map(row =>
    `${row.arm} | ${row.packsSold} | ${row.profitVnd} | ${row.finalShareBps === '' ? '' : (row.finalShareBps / 100).toFixed(2)}`)].join('\n')
}
