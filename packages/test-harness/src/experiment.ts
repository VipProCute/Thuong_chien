import { z } from 'zod'
import { EventsModeSchema, IdSchema, QtySchema, RoundSchema, SeedSchema, SignedMoneyVndSchema, WeekOfYearSchema, type Content } from '@tc/contracts'
import { DEFAULT_MARKET_MODEL, runMatch, type PlayerOptions } from './match.ts'

type Events = 'off' | 'on'
export type Arm = { id: string; content?: (base: Content) => Content; player?: PlayerOptions; playerForMatch?: (seed: number, content: Content) => PlayerOptions; model?: string; npc?: string; events?: Events; startWeekOfYear?: number }
export type Experiment = { name: string; seeds: number[]; weeks: number; arms: Arm[]; events?: Events; startWeekOfYear?: number; summary?: (rows: Row[]) => string }
export type Row = {
  arm: string; seed: number; week: number; companyId: string; profile: string; events: Events
  packsSold: number; shelfValueVnd: number | ''; marketShareBps: number | ''
  revenueVnd: number | ''; profitVnd: number | ''; cashVnd: number | ''; delivered: number | ''; stockoutDays: number | ''
}
export type Manifest = {
  name: string; gitCommit: string; contractsVersion: string; contentVersion: string
  seeds: number[]; weeks: number; arms: string[]; models: string[]; events: Events[]; startWeekOfYear?: (number | null)[]; startedAt: string; elapsedMs: number; node: string
}

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
const definition = z.object({
  name: id, seeds: z.array(SeedSchema).min(1), weeks: RoundSchema, events: EventsModeSchema.optional(), startWeekOfYear: WeekOfYearSchema.optional(),
  arms: z.array(z.object({ id, npc: IdSchema.optional(), events: EventsModeSchema.optional(), startWeekOfYear: WeekOfYearSchema.optional() })).min(1),
}).superRefine((value, ctx) => {
  if (new Set(value.seeds).size !== value.seeds.length || new Set(value.arms.map(arm => arm.id)).size !== value.arms.length) {
    ctx.addIssue({ code: 'custom', message: 'Seeds and arm ids must be unique' })
  }
})

export function runExperiment(experiment: Experiment, base: Content,
  metadata: Pick<Manifest, 'gitCommit' | 'contractsVersion' | 'startedAt'> = {
    gitCommit: 'unknown', contractsVersion: 'unknown', startedAt: '1970-01-01T00:00:00.000Z',
  }): { rows: Row[]; manifest: Manifest } {
  definition.parse(experiment)
  const started = performance.now()
  const rows: Row[] = []
  for (const arm of experiment.arms) {
    // A content transform must not change the baseline seen by another arm.
    const content = arm.content ? arm.content(structuredClone(base)) : base
    const events = arm.events ?? experiment.events ?? 'off'
    const startWeekOfYear = arm.startWeekOfYear ?? experiment.startWeekOfYear
    for (const seed of experiment.seeds) {
      const player = arm.playerForMatch?.(seed, content) ?? arm.player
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
  return [columns.join(','), ...rows.map(row => columns.map(column => {
    const value = String(row[column])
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
