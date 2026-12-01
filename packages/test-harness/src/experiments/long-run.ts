import { median, type Experiment, type Row } from '../experiment.ts'
import type { MatchResult } from '../match.ts'

// T208: does the economy wind down over a year (T207 saw the state shrink 263 kB -> 152 kB)? Diagnostic only; nothing here changes the engine.
const profitAccounts = ['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance']

function extra(match: MatchResult, week: number, companyId: string): Record<string, number | ''> {
  const state = match.states[week]
  const company = state.companies.find(item => item.id === companyId)!
  const lines = match.ledger.filter(entry => entry.week === week && entry.companyId === companyId).flatMap(entry => entry.lines)
  const net = (accounts: string[]) => lines.filter(line => accounts.includes(line.account)).reduce((sum, line) => sum + line.credit - line.debit, 0)
  const outstanding = (rows: { companyId: string; outstandingVnd: number }[]) => rows.filter(row => row.companyId === companyId).reduce((sum, row) => sum + row.outstandingVnd, 0)
  return {
    companyCashVnd: company.cash, companyProfitVnd: net(profitAccounts), companyRevenueVnd: net(['revenue']),
    stockUnits: state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === companyId).reduce((sum, lot) => sum + lot.qty, 0),
    openPos: state.purchaseOrders.filter(po => po.companyId === companyId).length,
    payablesVnd: outstanding(state.payables), receivablesVnd: outstanding(state.receivables),
    alerts: company.profile === 'PLAYER' ? match.reports[week - 1].alerts.length : '',
    // Same bankruptcy test as npc-strength: negative cash or unpaid wages.
    bankrupt: Number(company.cash < 0 || state.payables.some(row => row.companyId === companyId && row.supplierId === 'wages' && row.outstandingVnd > 0)),
  }
}

const num = (row: Row, key: string) => Number(row.extra?.[key] ?? 0)
const blocks = (weeks: number) => Array.from({ length: Math.ceil(weeks / 4) }, (_, i) => [4 * i + 1, Math.min(weeks, 4 * i + 4)] as const)

/** Median over seeds of the mean over weeks [from, to] of `pick`, for one profile. */
function level(rows: Row[], profile: string, from: number, to: number, pick: (row: Row) => number): number {
  const bySeed = new Map<number, number[]>()
  for (const row of rows) if (row.profile === profile && row.week >= from && row.week <= to) bySeed.set(row.seed, [...bySeed.get(row.seed) ?? [], pick(row)])
  return Math.round(median([...bySeed.values()].map(values => values.reduce((a, b) => a + b, 0) / values.length)))
}

export function summary(rows: Row[]): string {
  const weeks = Math.max(...rows.map(row => row.week)), profiles = [...new Set(rows.map(row => row.profile))]
  const metrics: [string, (row: Row) => number][] = [['packs/wk', row => row.packsSold], ['revenue', row => num(row, 'companyRevenueVnd')],
    ['stock', row => num(row, 'stockUnits')], ['cash', row => num(row, 'companyCashVnd')], ['bankrupt', row => num(row, 'bankrupt')]]
  const lines = ['Median over seeds of the 4-week mean, per profile (packs/wk | revenue | stock | cash | bankrupt)']
  for (const [from, to] of blocks(weeks)) {
    lines.push(`W${String(from).padStart(2, '0')}-${String(to).padStart(2, '0')} ` + profiles.map(profile =>
      `${profile}: ${metrics.map(([, pick]) => level(rows, profile, from, to, pick)).join(' | ')}`).join('  '))
  }
  const [first, last] = [blocks(weeks)[0], blocks(weeks).at(-1)!]
  lines.push('', `Change W${first[0]}-${first[1]} -> W${last[0]}-${last[1]} (negative = decline; peak = best 4-week block of packs/wk):`)
  for (const profile of profiles) {
    const change = (pick: (row: Row) => number) => { const a = level(rows, profile, first[0], first[1], pick), b = level(rows, profile, last[0], last[1], pick); return a === 0 ? 'n/a' : `${Math.round(100 * (b - a) / a)}%` }
    const [packs, revenue, stock, cash, bankrupt] = metrics.map(([, pick]) => change(pick))
    const peak = Math.max(...blocks(weeks).map(([from, to]) => level(rows, profile, from, to, row => row.packsSold))), packsNow = level(rows, profile, last[0], last[1], row => row.packsSold)
    const stockoutLate = profile === 'PLAYER' ? ` stockoutDays/wk ${level(rows, profile, first[0], first[1], row => Number(row.stockoutDays))} -> ${level(rows, profile, last[0], last[1], row => Number(row.stockoutDays))};` : ''
    const bankruptLate = level(rows, profile, last[0], last[1], row => num(row, 'bankrupt'))
    const cause = bankruptLate > 0 ? 'insolvency (cash exhausted)' : stock !== 'n/a' && parseInt(stock) <= -40 ? 'stock depletion (restocking stalls)' : 'demand or price side (stock and cash intact)'
    lines.push(`${profile}: packs ${packs} (vs peak ${peak ? Math.round(100 * (packsNow - peak) / peak) : 'n/a'}%), revenue ${revenue}, stock ${stock}, cash ${cash};${stockoutLate} likely cause: ${cause}`)
  }
  return lines.join('\n')
}

const experiment: Experiment = {
  name: 'long-run', seeds: Array.from({ length: 10 }, (_, index) => index + 1), weeks: 52, events: 'on', extra, summary,
  arms: [{ id: 'baseline', model: 'logit-v2', npc: 'utility-v1' }],
}
export default experiment
