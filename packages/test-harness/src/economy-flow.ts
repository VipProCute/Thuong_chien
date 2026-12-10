import {
  AccountSchema, CompanyIdSchema, ContentSchema, LedgerEntrySchema, MatchStateSchema, RoundSchema, SeedSchema, SignedMoneyVndSchema, WeeklyReportSchema,
  type Account, type Content, type LedgerEntry, type MatchState, type OnlineChannelContent, type WeeklyReport,
} from '@tc/contracts'
import { pruneOnlineOrdersValidated } from '../../sim-core/src/channels/online.ts'
import type { MatchResult } from './match.ts'

export const POOLS = ['cash', 'inventory', 'receivable', 'payable', 'loan', 'fixed_asset', 'tech_asset'] as const satisfies readonly Account[]
export const SINKS = AccountSchema.options.filter(account => ![...POOLS, 'equity', 'revenue'].includes(account as typeof POOLS[number]))
export type FlowNode = { id: string; account: Account; kind: 'source' | 'pool' | 'sink'; label: string }
export type MoneyEdge = { companyId: string; week: number; day: number; txId: string; cause: string; from: string; to: string; vnd: number }
export type BalanceSnapshot = { week: number; companyId: string; balances: Partial<Record<Account, number>> }
export type MoneyGraph = { nodes: FlowNode[]; edges: MoneyEdge[]; snapshots: BalanceSnapshot[] }
export type SinkBands = Partial<Record<Account, { minBps: number; maxBps: number }>>

function safe(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError('Economy flow safe-integer overflow')
  return Number(value)
}
const sum = (values: number[]) => safe(values.reduce((total, value) => total + BigInt(value), 0n))
const difference = (a: number, b: number) => safe(BigInt(a) - BigInt(b))
const isPool = (account: Account) => (POOLS as readonly Account[]).includes(account)

function nodeId(account: Account, entry: LedgerEntry, side: 'debit' | 'credit'): string {
  if (account === 'insurance' && side === 'credit') return 'insurance_payout'
  if (account !== 'revenue') return account
  if (entry.cause === 'Giao hàng GT' || entry.cause === 'Giá vốn hàng GT') return 'revenue_GT'
  if (entry.cause === 'Owned store consumer sale') return 'revenue_OWNED_STORE'
  // Online postings omit the channel kind; do not guess marketplace versus D2C from revenue amounts.
  return entry.cause.includes('online order') || entry.cause === 'Online order delivered' ? 'revenue_ONLINE' : 'revenue_OTHER'
}

/** Credit -> debit is an accounting flow, not necessarily a cash payment (payables/loans stay signed). */
export function moneyGraph(ledger: readonly LedgerEntry[], snapshots: readonly BalanceSnapshot[]): MoneyGraph {
  const nodes: FlowNode[] = AccountSchema.options.map(account => ({ id: account, account,
    kind: isPool(account) ? 'pool' : account === 'equity' || account === 'revenue' ? 'source' : 'sink',
    label: account === 'equity' ? 'opening equity' : account }))
  const edges: MoneyEdge[] = []
  const seen = new Set<string>()
  for (const raw of ledger) {
    const entry = LedgerEntrySchema.parse(raw)
    const key = `${entry.companyId}:${entry.txId}`
    if (seen.has(key)) throw new Error(`Duplicate ledger transaction ${key}`)
    seen.add(key)
    const credits = entry.lines.filter(line => line.credit > 0).map(line => ({ ...line, remaining: line.credit }))
    const debits = entry.lines.filter(line => line.debit > 0).map(line => ({ ...line, remaining: line.debit }))
    // Compound postings do not identify pairings; stable line-order allocation preserves every account total exactly.
    let creditIndex = 0
    for (const debit of debits) while (debit.remaining > 0) {
      const credit = credits[creditIndex]
      const vnd = Math.min(debit.remaining, credit.remaining)
      const from = nodeId(credit.account, entry, 'credit'), to = nodeId(debit.account, entry, 'debit')
      for (const [id, account] of [[from, credit.account], [to, debit.account]] as const) if (!nodes.some(node => node.id === id)) {
        nodes.push({ id, account, kind: 'source', label: id.replaceAll('_', ' ') })
      }
      edges.push({ companyId: entry.companyId, week: entry.week, day: entry.day, txId: entry.txId, cause: entry.cause, from, to, vnd })
      debit.remaining -= vnd; credit.remaining -= vnd
      if (!credit.remaining) creditIndex++
    }
  }
  const snapshotKeys = new Set<string>()
  for (const snapshot of snapshots) {
    if (snapshot.week !== 0) RoundSchema.parse(snapshot.week)
    CompanyIdSchema.parse(snapshot.companyId)
    const key = `${snapshot.companyId}:${snapshot.week}`
    if (snapshotKeys.has(key)) throw new Error(`Duplicate balance snapshot ${key}`)
    snapshotKeys.add(key)
    for (const [account, value] of Object.entries(snapshot.balances)) {
      AccountSchema.parse(account)
      SignedMoneyVndSchema.parse(value)
    }
  }
  return { nodes, edges, snapshots: snapshots.map(row => ({ ...row, balances: { ...row.balances } })) }
}

export function checkConservation(graph: MoneyGraph): { companyId: string; week: number; account: Account; expectedVnd: number; actualVnd: number }[] {
  const failures: ReturnType<typeof checkConservation> = []
  const companies = new Set([...graph.snapshots.map(row => row.companyId), ...graph.edges.map(edge => edge.companyId)])
  // A loop, not Math.max(...rows): a 52-week Beta graph has enough edges to overflow the call stack (R18).
  const maxWeek = [...graph.snapshots, ...graph.edges].reduce((max, row) => row.week > max ? row.week : max, 0)
  for (const companyId of companies) for (let week = 1; week <= maxWeek; week++) {
    const start = graph.snapshots.find(row => row.companyId === companyId && row.week === week - 1)
    const end = graph.snapshots.find(row => row.companyId === companyId && row.week === week)
    if (!start || !end) throw new Error(`Missing balance snapshot company=${companyId} week=${week}`)
    for (const account of POOLS) {
      const ids = graph.nodes.filter(node => node.account === account).map(node => node.id)
      const edges = graph.edges.filter(edge => edge.companyId === companyId && edge.week === week)
      const expectedVnd = difference(sum(edges.filter(edge => ids.includes(edge.to)).map(edge => edge.vnd)), sum(edges.filter(edge => ids.includes(edge.from)).map(edge => edge.vnd)))
      const actualVnd = difference(end.balances[account] ?? 0, start.balances[account] ?? 0)
      if (expectedVnd !== actualVnd) failures.push({ companyId, week, account, expectedVnd, actualVnd })
    }
  }
  return failures
}

/** Observed closed asset excursions, not proof that an unexecuted strategy cannot exploit the engine. */
export function checkPositiveCycles(graph: MoneyGraph): { companyId: string; fromWeek: number; toWeek: number; gainVnd: number }[] {
  const findings: ReturnType<typeof checkPositiveCycles> = []
  const assets: Account[] = ['inventory', 'receivable', 'fixed_asset', 'tech_asset']
  const accountOf = (id: string) => graph.nodes.find(node => node.id === id)!.account
  for (const companyId of new Set(graph.edges.map(edge => edge.companyId))) {
    const entries = new Map<string, MoneyEdge[]>()
    for (const edge of graph.edges.filter(edge => edge.companyId === companyId).sort((a, b) => a.week - b.week || a.day - b.day)) {
      const rows = entries.get(edge.txId) ?? []; rows.push(edge); entries.set(edge.txId, rows)
    }
    let active = false, fromWeek = 0, cashIn = 0, cashOut = 0, sink = false
    const changes = Object.fromEntries(assets.map(account => [account, 0])) as Record<Account, number>
    for (const rows of entries.values()) {
      if (!active && rows.some(edge => edge.from === 'cash' && assets.includes(accountOf(edge.to)))) {
        active = true; fromWeek = rows[0].week
      }
      if (!active) continue
      for (const edge of rows) {
        const from = accountOf(edge.from), to = accountOf(edge.to)
        for (const asset of assets) changes[asset] = safe(BigInt(changes[asset]) + (to === asset ? BigInt(edge.vnd) : 0n) - (from === asset ? BigInt(edge.vnd) : 0n))
        if (edge.from === 'cash') cashOut = sum([cashOut, edge.vnd])
        if (edge.to === 'cash' && !['equity', 'loan', 'insurance'].includes(from)) cashIn = sum([cashIn, edge.vnd])
        if (graph.nodes.find(node => node.id === edge.to)!.kind === 'sink') sink = true
      }
      if (assets.every(asset => changes[asset] === 0)) {
        if (!sink && cashIn > cashOut) findings.push({ companyId, fromWeek, toWeek: rows[0].week, gainVnd: difference(cashIn, cashOut) })
        active = false; cashIn = 0; cashOut = 0; sink = false
      }
    }
  }
  return findings
}

export function checkGrowingPools(graph: MoneyGraph, minimumWeeks = 8): { companyId: string; account: Account; fromWeek: number; toWeek: number }[] {
  if (!Number.isSafeInteger(minimumWeeks) || minimumWeeks < 8) throw new Error('Growth window must be at least eight weeks')
  const findings: ReturnType<typeof checkGrowingPools> = []
  for (const companyId of new Set(graph.snapshots.map(row => row.companyId))) for (const account of POOLS) {
    const rows = graph.snapshots.filter(row => row.companyId === companyId).sort((a, b) => a.week - b.week)
    const sign = account === 'payable' || account === 'loan' ? -1n : 1n
    let run = 0, fromWeek = 0
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].week === rows[i - 1].week + 1 && sign * BigInt(rows[i].balances[account] ?? 0) > sign * BigInt(rows[i - 1].balances[account] ?? 0)) {
        if (run === 0) fromWeek = rows[i - 1].week
        run++
      } else {
        if (run >= minimumWeeks) findings.push({ companyId, account, fromWeek, toWeek: rows[i - 1].week })
        run = 0
      }
    }
    if (run >= minimumWeeks) findings.push({ companyId, account, fromWeek, toWeek: rows.at(-1)!.week })
  }
  return findings
}

export function checkDeadSinks(graph: MoneyGraph): { companyId: string; account: Account }[] {
  return [...new Set(graph.snapshots.map(row => row.companyId))].flatMap(companyId => SINKS.filter(account =>
    !graph.edges.some(edge => edge.companyId === companyId && graph.nodes.some(node => node.id === edge.to && node.account === account && node.kind === 'sink')),
  ).map(account => ({ companyId, account })))
}

export function checkSinkShares(graph: MoneyGraph, bands: SinkBands) {
  for (const [account, band] of Object.entries(bands)) {
    if (!SINKS.includes(AccountSchema.parse(account)) || !band || !Number.isSafeInteger(band.minBps) || !Number.isSafeInteger(band.maxBps)
      || band.minBps < 0 || band.maxBps < band.minBps) throw new Error(`Invalid sink band ${account}`)
  }
  return [...new Set(graph.snapshots.map(row => row.companyId))].flatMap(companyId => {
    const net = (account: Account) => {
      const ids = graph.nodes.filter(node => node.account === account).map(node => node.id)
      return difference(sum(graph.edges.filter(edge => edge.companyId === companyId && ids.includes(edge.to)).map(edge => edge.vnd)), sum(graph.edges.filter(edge => edge.companyId === companyId && ids.includes(edge.from)).map(edge => edge.vnd)))
    }
    const revenueVnd = -net('revenue')
    return SINKS.map(account => {
      const sinkVnd = net(account), band = bands[account]
      const shareBps = revenueVnd > 0 ? safe(BigInt(sinkVnd) * 10_000n / BigInt(revenueVnd)) : null
      const status = !band ? 'no band' : revenueVnd <= 0 ? 'no revenue' : BigInt(sinkVnd) * 10_000n < BigInt(band.minBps) * BigInt(revenueVnd)
        || BigInt(sinkVnd) * 10_000n > BigInt(band.maxBps) * BigInt(revenueVnd) ? 'outside band' : 'within band'
      return { companyId, account, revenueVnd, sinkVnd, shareBps, band: band ?? null, status }
    })
  })
}

/** Only this explicit table defines sink/revenue bands; unrelated margin/fill gates are not sink bands. */
export function readSinkBands(markdown: string): SinkBands {
  const bands: SinkBands = {}
  const table = markdown.split(/^### Economy sink bands\s*$/m)[1]?.split(/^#{1,3} /m)[0]
  if (!table) return bands
  for (const line of table.split('\n')) {
    if (!line.startsWith('|')) continue
    const cells = line.split('|').slice(1, -1).map(cell => cell.trim().replaceAll('`', ''))
    if (cells[0] === 'Sink' || cells[0]?.startsWith('-')) continue
    if (cells.length !== 3 || !/^\d+$/.test(cells[1]) || !/^\d+$/.test(cells[2])) throw new Error(`Invalid economy sink band row: ${line}`)
    const account = AccountSchema.parse(cells[0])
    if (!SINKS.includes(account) || bands[account]) throw new Error(`Invalid/duplicate sink band ${account}`)
    bands[account] = { minBps: Number(cells[1]), maxBps: Number(cells[2]) }
    if (!Number.isSafeInteger(bands[account]!.maxBps) || bands[account]!.minBps > bands[account]!.maxBps) throw new Error(`Invalid economy sink band ${account}`)
  }
  return bands
}

export type PackEdge = { companyId: string; week: number; skuId: string; from: string; to: string; packs: number; evidence: 'report' | 'state' | 'lower bound' }
export function packGraph(states: readonly MatchState[], reports: readonly WeeklyReport[], channelContent: readonly OnlineChannelContent[] = []) {
  const edges: PackEdge[] = []
  const pools: { companyId: string; week: number; skuId: string; pool: string; packs: number }[] = []
  const limits = new Set<string>(['Weekly snapshots cannot identify fully consumed receipt lots, midweek spoilage or all internal transfers; missing movements are unknown, never zero.'])
  for (const [week, state] of states.entries()) for (const company of state.companies) {
    const channels = state.channelsState?.companies.find(row => row.companyId === company.id)
    const lots = [
      ...state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' ? lot.location.companyId === company.id : lot.supplierCompanyId === company.id)
        .map(lot => ({ ...lot, pool: lot.location.kind === 'WAREHOUSE' ? 'warehouse' : 'GT_shelf' })),
      ...(channels?.ownedShelfLots ?? []).map(lot => ({ ...lot, pool: 'owned_shelf' })),
      ...(channels?.onlineOrders.filter(order => order.status === 'IN_TRANSIT' || order.status === 'REFUSED' && order.returnedDay === null)
        .flatMap(order => (order.transitLots ?? []).map(lot => ({ ...lot, pool: order.kind }))) ?? []),
    ]
    const add = (skuId: string, from: string, to: string, packs: number, evidence: PackEdge['evidence']) => {
      if (packs) edges.push({ companyId: company.id, week, skuId, from, to, packs, evidence })
    }
    for (const lot of lots) {
      const row = pools.find(row => row.week === week && row.companyId === company.id && row.skuId === lot.skuId && row.pool === lot.pool)
      if (row) row.packs = sum([row.packs, lot.qty])
      else pools.push({ companyId: company.id, week, skuId: lot.skuId, pool: lot.pool, packs: lot.qty })
    }
    if (week === 0) continue
    const start = states[week - 1], firstDay = week * 7 - 6, lastDay = week * 7
    for (const lot of lots.filter(lot => lot.pool === 'warehouse' && lot.receivedDay >= firstDay && lot.receivedDay <= lastDay
      && !start.inventoryLots.some(previous => previous.id === lot.id))) add(lot.skuId, 'supplier', 'warehouse', lot.qty, 'lower bound')
    for (const sale of state.recentSales.filter(sale => sale.supplierCompanyId === company.id && sale.day >= firstDay && sale.day <= lastDay)) add(sale.skuId, 'GT_shelf', 'sold', sale.qty, 'state')
    for (const lot of start.inventoryLots.filter(lot => lot.expiryDay < firstDay && (lot.location.kind === 'WAREHOUSE' ? lot.location.companyId === company.id : lot.supplierCompanyId === company.id))) {
      if (!state.inventoryLots.some(end => end.id === lot.id)) add(lot.skuId, lot.location.kind === 'WAREHOUSE' ? 'warehouse' : 'GT_shelf', 'spoiled', lot.qty, 'lower bound')
    }
    const report = reports.find(report => report.round === week && report.companyId === company.id)
    const previousChannels = start.channelsState?.companies.find(row => row.companyId === company.id)
    const closingOrderIds = new Set(channels?.onlineOrders.map(order => order.id))
    const missingOrders = previousChannels?.onlineOrders.filter(order => !closingOrderIds.has(order.id)) ?? []
    if (previousChannels && missingOrders.length) {
      // The engine prunes at week start only orders final by the end of last week, so a vanished order moved nothing this week.
      const retained = pruneOnlineOrdersValidated({ ...previousChannels, onlineOrders: missingOrders }, channelContent, week - 1)
      if (retained.onlineOrders.length) throw new Error(`Missing live online order company=${company.id} week=${week} order=${retained.onlineOrders[0].id}`)
    }
    const mixedChannels = (channels?.retailSites.length ?? 0) > 0 || (channels?.onlineOrders.length ?? 0) > 0
      || (previousChannels?.retailSites.length ?? 0) > 0 || (previousChannels?.onlineOrders.length ?? 0) > 0
    if (report && !mixedChannels) {
      for (const row of report.clusterSku) add(row.skuId, 'warehouse', 'GT_shelf', row.delivered, 'report')
    } else {
      limits.add(`GT deliveries for ${company.id} use shelf stock plus sell-out lower bounds: mixed-channel report.delivered is not GT-only.`)
      for (const skuId of new Set([...lots.map(lot => lot.skuId), ...state.recentSales.map(sale => sale.skuId)])) {
        const opening = sum(start.inventoryLots.filter(lot => lot.location.kind === 'SHELF' && lot.supplierCompanyId === company.id && lot.skuId === skuId).map(lot => lot.qty))
        const closing = sum(lots.filter(lot => lot.pool === 'GT_shelf' && lot.skuId === skuId).map(lot => lot.qty))
        const sold = sum(state.recentSales.filter(sale => sale.supplierCompanyId === company.id && sale.skuId === skuId && sale.day >= firstDay && sale.day <= lastDay).map(sale => sale.qty))
        add(skuId, 'warehouse', 'GT_shelf', Math.max(0, difference(sum([closing, sold]), opening)), 'lower bound')
      }
    }
    for (const skuId of new Set((channels?.ownedShelfLots ?? []).map(lot => lot.skuId))) {
      const opening = sum((previousChannels?.ownedShelfLots ?? []).filter(lot => lot.skuId === skuId).map(lot => lot.qty))
      const closing = sum((channels?.ownedShelfLots ?? []).filter(lot => lot.skuId === skuId).map(lot => lot.qty))
      add(skuId, 'warehouse', 'owned_shelf', Math.max(0, difference(closing, opening)), 'lower bound')
    }
    const owned = report?.channelRevenue?.find(row => row.channel === 'OWNED_STORE')
    if (owned) add('all_SKUs', 'owned_shelf', 'sold', owned.packs, 'report')
    else if (channels?.retailSites.length) limits.add(`Owned-store sell-out unavailable for non-reporting company ${company.id}.`)
    for (const order of channels?.onlineOrders ?? []) {
      for (const line of order.lines) {
        if (order.dispatchedDay !== null && order.dispatchedDay >= firstDay && order.dispatchedDay <= lastDay) add(line.skuId, 'warehouse', order.kind, line.qty, 'state')
        if (order.deliveredDay !== null && order.deliveredDay >= firstDay && order.deliveredDay <= lastDay) add(line.skuId, order.kind, 'sold', line.qty, 'state')
        if (order.returnedDay !== null && order.returnedDay >= firstDay && order.returnedDay <= lastDay) {
          add(line.skuId, order.status === 'REFUSED' ? order.kind : 'sold', 'returned', line.qty, 'state')
          add(line.skuId, 'returned', 'warehouse', line.qty, 'state')
        }
      }
    }
  }
  const residuals: { companyId: string; week: number; skuId: string; pool: string; unobservedNetPacks: number }[] = []
  for (let week = 1; week < states.length; week++) {
    const keys = new Map<string, { companyId: string; skuId: string; pool: string }>()
    for (const row of pools.filter(row => row.week === week || row.week === week - 1)) keys.set(JSON.stringify([row.companyId, row.skuId, row.pool]), row)
    for (const row of keys.values()) {
      const stock = (w: number) => pools.find(p => p.week === w && p.companyId === row.companyId && p.skuId === row.skuId && p.pool === row.pool)?.packs ?? 0
      const movements = edges.filter(edge => edge.week === week && edge.companyId === row.companyId && edge.skuId === row.skuId)
      const observed = difference(sum(movements.filter(edge => edge.to === row.pool).map(edge => edge.packs)), sum(movements.filter(edge => edge.from === row.pool).map(edge => edge.packs)))
      const unobservedNetPacks = difference(difference(stock(week), stock(week - 1)), observed)
      if (unobservedNetPacks) residuals.push({ companyId: row.companyId, week, skuId: row.skuId, pool: row.pool, unobservedNetPacks })
    }
  }
  return { edges, pools, residuals, limits: [...limits] }
}

export function analyzeEconomy(result: Pick<MatchResult, 'seed' | 'content' | 'states' | 'reports' | 'ledger'>, bands: SinkBands = {}, companyId?: string) {
  const content = ContentSchema.parse(result.content)
  SeedSchema.parse(result.seed)
  const states = result.states.map(state => MatchStateSchema.parse(state))
  const reports = result.reports.map(report => WeeklyReportSchema.parse(report))
  if (states.length !== reports.length + 1) throw new Error('Incomplete economy flow history')
  if (companyId !== undefined && !states[0].companies.some(company => company.id === companyId)) throw new Error(`Unknown company ${companyId}`)
  const selected = (id: string) => companyId === undefined || companyId === id
  const snapshots = states.flatMap((state, week) => state.companies.filter(company => selected(company.id)).map(company => {
    const ledger = state.ledgerBalances.find(row => row.companyId === company.id)
    if (!ledger) throw new Error(`Missing ledger balances company=${company.id} week=${week}`)
    const channels = state.channelsState?.companies.find(row => row.companyId === company.id)
    const lots = [...state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === company.id),
      ...channels?.ownedShelfLots ?? [],
      ...channels?.onlineOrders.filter(order => order.status === 'IN_TRANSIT' || order.status === 'REFUSED' && order.returnedDay === null).flatMap(order => order.transitLots ?? []) ?? []]
    const balances = { ...ledger.balances,
      cash: company.cash,
      inventory: safe(lots.reduce((total, lot) => total + BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd), 0n)),
      receivable: sum(state.receivables.filter(row => row.companyId === company.id).map(row => row.outstandingVnd)),
      payable: -sum(state.payables.filter(row => row.companyId === company.id).map(row => row.outstandingVnd)),
    }
    const finance = state.financeState?.companies.find(row => row.companyId === company.id)
    if (finance) balances.loan = -sum(finance.loans.flatMap(loan => [loan.outstandingPrincipalVnd, loan.outstandingInterestVnd]))
    return { week, companyId: company.id, balances }
  }))
  const graph = moneyGraph(result.ledger.filter(entry => selected(entry.companyId)), snapshots)
  const packs = packGraph(states, reports, content.channels?.onlineChannels)
  return { contentVersion: content.contentVersion, seed: result.seed, weeks: reports.length, companyId: companyId ?? null,
    money: graph, packs: { ...packs, edges: packs.edges.filter(edge => selected(edge.companyId)), pools: packs.pools.filter(row => selected(row.companyId)), residuals: packs.residuals.filter(row => selected(row.companyId)) },
    static: staticContentGraph(content),
    checks: { conservation: checkConservation(graph), positiveCycles: checkPositiveCycles(graph), growingPools: checkGrowingPools(graph), deadSinks: checkDeadSinks(graph), sinkShares: checkSinkShares(graph, bands) },
    limits: ['Opening balances are state snapshots, not invented ledger edges.', 'Compound entries use stable credit/debit line-order allocation, not an engine-supplied pairing.', 'Online ledger causes do not distinguish marketplace from D2C revenue.', 'Cycle check covers observed closed cash-funded asset excursions only; unrelated concurrent sinks can mask a cycle. Growth needs eight complete weekly increases; shorter matches are not assessed.'],
  }
}

export type ContentDriver = {
  path: string; unit: string; rate: number | null; accounts: Account[]
  status: 'mapped' | 'module only' | 'unmapped'; note?: string
}

export function staticContentGraph(raw: Content) {
  const content = ContentSchema.parse(raw)
  const drivers: ContentDriver[] = []
  const excluded: { path: string; reason: string }[] = []
  const add = (path: string, unit: string, rate: number | null, accounts: Account[], note?: string, status: ContentDriver['status'] = 'mapped') => {
    drivers.push({ path, unit, rate, accounts, status, ...(note ? { note } : {}) })
  }
  add('startingCashVnd', 'VND/company opening', content.startingCashVnd, ['equity', 'cash'], 'Opening snapshot only, not a runtime ledger entry.')
  content.startingInventory.forEach((lot, i) => add(`startingInventory[${i}].unitCostVnd`, 'VND/pack opening', lot.unitCostVnd, ['equity', 'inventory'], `qty=${lot.qty}; selected category only`))
  content.suppliers.forEach((supplier, i) => supplier.offers.forEach((offer, j) => add(`suppliers[${i}].offers[${j}].unitCostVnd`, 'VND/pack received', offer.unitCostVnd, ['inventory', 'payable', 'cash', 'cogs', 'spoilage'], `${supplier.id}/${offer.skuId}; COGS and expiry use lot cost, not another cash charge.`)))
  content.skus.forEach((sku, i) => {
    add(`skus[${i}].wholesalePriceVnd`, 'VND/GT pack delivered', sku.wholesalePriceVnd, ['revenue', 'receivable', 'cash'], 'Reference price; policy can override. GT retail sell-out is not second company revenue.')
    add(`skus[${i}].shelfPriceVnd`, 'VND/owned-store pack sold', sku.shelfPriceVnd, ['revenue', 'cash'], 'Reference retail price; GT shelf value is outlet-owned.')
  })
  content.roles.forEach((role, i) => add(`roles[${i}].baseWeeklyWageVnd`, 'VND/head/week', role.baseWeeklyWageVnd, ['wages', 'cash', 'payable']))
  content.regions.forEach((region, i) => {
    add(`regions[${i}].weeklyRentVnd`, 'VND/company/week', region.weeklyRentVnd, ['rent', 'cash', 'payable'])
    for (const [role, wage] of Object.entries(region.baseWeeklyWageVndByRole ?? {})) add(`regions[${i}].baseWeeklyWageVndByRole.${role}`, 'VND/head/week', wage, ['wages', 'cash', 'payable'])
  })
  if (content.logisticsPerPackVnd !== undefined) add('logisticsPerPackVnd', 'VND/GT pack delivered', content.logisticsPerPackVnd, ['logistics', 'cash', 'payable'])
  // Keep optional modules data-driven; unknown monetary fields are surfaced rather than silently dropped.
  const visit = (value: unknown, path: string) => {
    if (Array.isArray(value)) { value.forEach((child, i) => visit(child, `${path}[${i}]`)); return }
    if (value !== null && typeof value === 'object') { for (const [key, child] of Object.entries(value)) visit(child, path ? `${path}.${key}` : key); return }
    if (typeof value !== 'number' && value !== null) return
    const rule = (suffix: string) => path.endsWith(suffix)
    const rate = value as number | null
    if (/^finance\.loanOffers\[\d+\]\./.test(path)) {
      if (rule('.maxPrincipalVnd')) add(path, 'VND/principal cap', rate, ['loan', 'cash'], 'Cap, not an automatic draw.')
      else if (rule('.rateBpsPerPeriod')) add(path, 'bps/period', rate, ['interest', 'loan'], 'Period length is finance.loanOffers[].periodDays; repayment debits loan, not interest.')
      return
    }
    if (/^tech\./.test(path)) {
      if (rule('.basePriceVnd')) add(path, 'VND/base acquisition', rate, ['tech_asset', 'cash'])
      else if (rule('.weeklyFeeVnd')) add(path, 'VND/equipped product/week', rate, ['tech_fees', 'cash', 'payable'])
      else if (rule('.rerollCostVnd') || /\.capacityUpgradeCostsVnd\[\d+\]$/.test(path)) add(path, 'VND/operation', rate, ['tech_fees', 'cash'])
      else if (rule('.sellRefundBps')) add(path, 'bps/actual paid book cost', rate, ['tech_asset', 'cash', 'tech_fees'], 'Resale remainder is a tech_fees write-off; not revenue.')
      else if (rule('.directFirstActivePriceBps') || /\.purchaseMultipliers\[\d+\]$/.test(path)) add(path, rule('.directFirstActivePriceBps') ? 'bps/base price' : 'multiplier/base price', rate, ['tech_asset', 'cash'])
      else if (/\.effects\[\d+\]\.(value|cap)$/.test(path)) excluded.push({ path, reason: 'Effect modifier/cap, not an independent monetary flow.' })
      else if (/Vnd(?:\[\d+\])?$/.test(path)) add(path, 'VND (unmapped basis)', rate, [], 'No verified ledger route.', 'unmapped')
      return
    }
    if (/^channels\.retailSites\[\d+\]\./.test(path)) {
      if (rule('.openingCostVnd')) add(path, 'VND/site opening', rate, ['fixed_asset', 'cash', 'channel_fees'], 'Closing writes off fixed_asset to channel_fees.')
      else if (rule('.weeklyRentVnd')) add(path, 'VND/site/week', rate, ['rent', 'cash'])
      else if (rule('.weeklyFixedCashCostVnd')) add(path, 'VND/site/week including rent', rate, ['rent', 'channel_fees', 'cash'], 'Only fixed minus rent reaches channel_fees; do not double count.')
      else if (/Vnd$/.test(path)) add(path, 'VND (unmapped basis)', rate, [], undefined, 'unmapped')
      return
    }
    if (/^channels\.onlineChannels\[\d+\]\./.test(path)) {
      if (rule('.setupVnd')) add(path, 'VND/channel opening', rate, ['channel_fees', 'cash'])
      else if (rule('.weeklyFixedVnd')) add(path, 'VND/channel/week', rate, ['channel_fees', 'cash'])
      else if (rule('.platformFeeBps') || rule('.paymentFeeBps')) add(path, 'bps/gross delivered revenue', rate, ['channel_fees', 'revenue', 'receivable'])
      else if (/PerOrderVnd$/.test(path)) add(path, 'VND/order (dispatch, new customer or return as named)', rate, ['channel_fees', 'cash'], rate === null ? 'Unresolved to measure; not zero.' : undefined)
      else if (/Vnd$/.test(path)) add(path, 'VND (unmapped basis)', rate, [], undefined, 'unmapped')
      return
    }
    if (/^risk\.insurance\./.test(path)) {
      if (rule('.weeklyPremiumBpsOfAverageInventory')) add(path, 'bps/weekly average inventory cost', rate, ['insurance', 'cash'], 'Module posting exists; no main-round caller observed.', 'module only')
      else if (rule('.payoutBpsOfLostCost')) add(path, 'bps/covered lost inventory cost', rate, ['insurance', 'cash'], 'Payout credits insurance, not revenue; delayed by payoutDelayDays. No main-round caller observed.', 'module only')
      return
    }
    if (/^risk\.cards\[\d+\]\.(costVnd|recoveryFeeVnd)$/.test(path) || /^sector\.rules\[\d+\]\.feeVnd$/.test(path) || path === 'risk.disruption.trace.fineMultiplier') {
      add(path, path.endsWith('Multiplier') ? 'multiplier/card cost' : 'VND/incident or switch', rate, [], 'Content economics has no verified emitted canonical ledger posting.', 'unmapped')
      return
    }
    if (/Vnd$/.test(path) && /^(finance|risk|sector)\./.test(path)) add(path, 'VND (unmapped basis)', rate, [], undefined, 'unmapped')
  }
  for (const key of ['tech', 'channels', 'finance', 'risk', 'sector'] as const) visit(content[key], key)
  const accountsWithoutDriver = AccountSchema.options.filter(account => !drivers.some(driver => driver.accounts.includes(account)))
  return { contentVersion: content.contentVersion, drivers,
    edges: drivers.flatMap(driver => driver.accounts.map(account => ({ driver: driver.path, account, status: driver.status }))),
    accountsWithoutDriver, driversWithoutAccount: drivers.filter(driver => driver.accounts.length === 0).map(driver => driver.path), excluded,
    limits: ['Static routes are a reviewed account mapping, not evidence every optional feature is integrated or exercised.', 'Hiring/severance and advanced operation prices are host-supplied, not content drivers.', 'Consumer wallets, credit limits, scoring denominators and monetary effects are not new company cash sources.', ...(content.logisticsPerPackVnd === undefined ? ['logisticsPerPackVnd absent: engine fallback is 300 VND/GT pack.'] : [])],
  }
}

export type EconomyFlow = ReturnType<typeof analyzeEconomy>

export function flowMermaid(flow: EconomyFlow): string {
  const lines = ['flowchart LR', '  %% Sources -> pools -> sinks; credit-to-debit VND, liabilities use signed balances.', '  %% Opening capital is in flow.json snapshots; it is not a runtime posting.', '  %% Shapes: source stadium, pool cylinder, sink rectangle. No color encoding.']
  const ids = new Map(flow.money.nodes.map((node, index) => [node.id, `n${index}`]))
  for (const kind of ['source', 'pool', 'sink'] as const) {
    lines.push(`  subgraph ${kind}s["${kind}s"]`)
    for (const node of flow.money.nodes.filter(node => node.kind === kind)) {
      const label = node.label.replaceAll('"', '')
      lines.push(`    ${ids.get(node.id)}${kind === 'source' ? `(["${label}"])` : kind === 'pool' ? `[("${label}")]` : `["${label}"]`}`)
    }
    lines.push('  end')
  }
  const weekly = new Map<string, { from: string; to: string; week: number; companyId: string; vnd: number }>()
  for (const edge of flow.money.edges) {
    const key = JSON.stringify([edge.companyId, edge.week, edge.from, edge.to]), old = weekly.get(key)
    weekly.set(key, { ...edge, vnd: sum([old?.vnd ?? 0, edge.vnd]) })
  }
  for (const edge of weekly.values()) lines.push(`  ${ids.get(edge.from)} -->|"${edge.companyId.replaceAll(/[^a-zA-Z0-9_-]/g, '_')} W${edge.week}: ${edge.vnd} VND"| ${ids.get(edge.to)}`)
  lines.push('  subgraph pack_graph["Packs (separate units; lower bounds marked >=)"]')
  const packIds = new Map<string, string>()
  const packWeekly = new Map<string, PackEdge>()
  for (const edge of flow.packs.edges) {
    for (const pool of [edge.from, edge.to]) if (!packIds.has(pool)) {
      const id = `p${packIds.size}`; packIds.set(pool, id)
      lines.push(`    ${id}["${pool.replaceAll('_', ' ')}"]`)
    }
    const key = JSON.stringify([edge.companyId, edge.week, edge.from, edge.to, edge.evidence]), old = packWeekly.get(key)
    packWeekly.set(key, { ...edge, packs: sum([old?.packs ?? 0, edge.packs]) })
  }
  for (const edge of packWeekly.values()) lines.push(`    ${packIds.get(edge.from)} -->|"${edge.companyId} W${edge.week}: ${edge.evidence === 'lower bound' ? '&gt;= ' : ''}${edge.packs} packs"| ${packIds.get(edge.to)}`)
  lines.push('  end')
  return `${lines.join('\n')}\n`
}

export function flowSummary(flow: EconomyFlow): string {
  const checks = flow.checks
  const outside = checks.sinkShares.filter(row => row.status === 'outside band')
  const counts = new Map<string, number>()
  for (const row of checks.sinkShares) counts.set(row.status, (counts.get(row.status) ?? 0) + 1)
  return [
    `Economy flow | ${flow.contentVersion} | seed=${flow.seed} | weeks=${flow.weeks} | company=${flow.companyId ?? 'all'}`,
    `Conservation: ${checks.conservation.length ? `FAIL ${checks.conservation.length} pool mismatches` : 'PASS exact VND, every weekly pool'}`,
    `Money printing: ${checks.positiveCycles.length} observed positive closed cycles (not an exploit-proof)`,
    `Growing pools: ${flow.weeks < 8 ? 'NOT ASSESSED (<8 weeks)' : `${checks.growingPools.length} runs of >=8 weekly increases`}`,
    `Dead sinks: ${checks.deadSinks.length} company/account pairs (inactive features may be expected)`,
    `Sink shares: ${outside.length} outside band; ${counts.get('no band') ?? 0} no band; ${counts.get('no revenue') ?? 0} no revenue`,
    `Static: ${flow.static.drivers.length} drivers; ${flow.static.accountsWithoutDriver.length} accounts without driver; ${flow.static.driversWithoutAccount.length} unmapped drivers`,
    `Pack graph: ${flow.packs.edges.length} observed/lower-bound edges; incomplete midweek movements (see JSON limits)`,
    'Read flow.json for per-company/week findings, opening pools, rates and pack evidence.',
    'flow.mmd: labeled weekly VND; source/pool/sink shapes, no color-only meaning.',
  ].join('\n') + '\n'
}
