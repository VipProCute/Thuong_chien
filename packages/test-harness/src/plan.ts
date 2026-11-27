import { ContentSchema, PlanRequestSchema, PlanResultSchema, type Command, type Content, type PlanResult, type PlanStat } from '@tc/contracts'
import { checkInvariants } from './invariants.ts'
import { playerCommands, runMatch } from './match.ts'

/** Nearest-rank percentiles; inputs are integers so outputs are too. */
function stat(values: number[]): PlanStat {
  const sorted = [...values].sort((a, b) => a - b)
  const at = (percent: number) => sorted[Math.max(0, Math.ceil(percent * sorted.length / 100) - 1)]
  return { p10: at(10), median: at(50), p90: at(90) }
}

// shortcut: checkInvariants (replay + per-company reprojection) costs ~4x a match, so only the first seeds are checked; raise when resolveWeek gets faster.
const INVARIANT_SEEDS = 3

export function runPlan(input: unknown, content: Content): PlanResult {
  const request = PlanRequestSchema.parse(input)
  if (request.contentVersion !== content.contentVersion) throw new Error(`ERROR plan contentVersion=${request.contentVersion} loaded=${content.contentVersion}`)
  if (request.forceEventId !== undefined) {
    const event = content.events?.find(event => event.id === request.forceEventId)
    if (!event) throw new Error(`ERROR plan unknown event=${request.forceEventId}`)
    content = ContentSchema.parse({ ...content,
      events: [{ ...event, scope: { ...event.scope, regionIds: [request.regionId] } }],
      eventRules: { firstWeek: 4, gapWeeks: { min: 13, max: 13 }, warningAccuracyBps: 10_000 },
    })
  }
  const skuIds = content.skus.filter(sku => sku.categoryId === request.categoryId).map(sku => sku.id)
  const clusterIds = content.clusters.filter(cluster => cluster.regionId === request.regionId).map(cluster => cluster.id)
  const week1: Command[] = [
    { type: 'SET_PRICE_INDEX', indexBps: request.priceIndexBps },
    ...(['sales', 'warehouse', 'admin'] as const).flatMap(role => request.hire[role] ? [{ type: 'HIRE', role, count: request.hire[role] } as const] : []),
    ...(request.deliveryLimitPerDay === null ? [] : clusterIds.flatMap(clusterId => skuIds.map(skuId =>
      ({ type: 'SET_GT_DELIVERY_LIMIT', clusterId, skuId, maxPacksPerDay: request.deliveryLimitPerDay! }) as const))),
  ]
  const policy = (...args: Parameters<typeof playerCommands>) =>
    [...(args[0].round === 1 ? week1 : []), ...playerCommands(args[0], args[1], args[2], request.coverDays)]

  const columns = ['profit', 'cash', 'revenue', 'shareBps', 'alerts', 'stockoutDays'] as const
  const perWeek = Array.from({ length: request.weeks }, () => ({ ...Object.fromEntries(columns.map(key => [key, [] as number[]])) as Record<typeof columns[number], number[]>, npc: new Map<string, number[]>() }))
  const totals: { seed: number; profit: number }[] = []
  const finalCash: number[] = []
  let crisisSeeds = 0, violations = 0

  const started = performance.now()
  for (let seed = request.firstSeed; seed < request.firstSeed + request.seeds; seed++) {
    const match = runMatch({ seed, weeks: request.weeks, content, events: request.forceEventId === undefined ? request.events : 'on',
      startWeekOfYear: request.startWeekOfYear, player: { regionId: request.regionId, categoryId: request.categoryId, policy } })
    let total = 0
    match.reports.forEach((report, week) => {
      const row = perWeek[week]
      total += report.kpi.profitLastWeek
      row.profit.push(report.kpi.profitLastWeek)
      row.cash.push(report.kpi.cash)
      row.revenue.push(report.revenue)
      row.shareBps.push(report.kpi.marketShareBps ?? 0)
      row.alerts.push(report.alerts.length)
      row.stockoutDays.push(report.clusterSku.reduce((sum, item) => sum + item.stockoutDays, 0))
      for (const signal of match.states[week + 1].publicSignals) {
        if (signal.companyId === 'player' || signal.marketShareBps === null) continue
        row.npc.set(signal.companyId, [...row.npc.get(signal.companyId) ?? [], signal.marketShareBps])
      }
    })
    totals.push({ seed, profit: total })
    finalCash.push(match.reports.at(-1)!.kpi.cash)
    if (match.states.some(state => state.payables.some(payable => payable.companyId === 'player' && payable.supplierId === 'wages' && payable.outstandingVnd > 0))) crisisSeeds++
    if (seed - request.firstSeed < INVARIANT_SEEDS) violations += checkInvariants(match).length
  }
  const elapsedMs = Math.round(performance.now() - started)

  // Ties go to the lowest seed.
  const best = totals.reduce((a, b) => b.profit > a.profit ? b : a), worst = totals.reduce((a, b) => b.profit < a.profit ? b : a)
  return PlanResultSchema.parse({
    request,
    weeks: perWeek.map((row, index) => ({
      week: index + 1,
      ...Object.fromEntries(columns.map(key => [key, stat(row[key])])),
      npcShareBps: Object.fromEntries([...row.npc].map(([id, values]) => [id, stat(values).median])),
    })),
    summary: {
      totalProfit: stat(totals.map(item => item.profit)), finalCash: stat(finalCash),
      cashCrisisSeeds: crisisSeeds, invariantViolations: violations, bestSeed: best.seed, worstSeed: worst.seed,
    },
    elapsedMs,
  })
}
