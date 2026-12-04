import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { fixtureBetaContent, type Account, type LedgerEntry } from '@tc/contracts'
import {
  moneyGraph, checkConservation, checkPositiveCycles, checkGrowingPools, checkDeadSinks,
  checkSinkShares, readSinkBands, staticContentGraph, flowMermaid, flowSummary, analyzeEconomy,
  type BalanceSnapshot,
} from '../src/economy-flow.ts'
import { runMatch, BETA_PRESET } from '../src/match.ts'

const entry = (txId: string, rows: [Account, number, number][], week = 1, companyId = 'player'): LedgerEntry => ({
  txId: txId.replaceAll(/[^A-Za-z0-9_-]/g, '_'), companyId, week, day: 1, cause: txId,
  lines: rows.map(([account, debit, credit]) => ({ account, debit, credit })),
})
const snapshots = (start: BalanceSnapshot['balances'], end: BalanceSnapshot['balances'], companyId = 'player'): BalanceSnapshot[] => [
  { week: 0, companyId, balances: start }, { week: 1, companyId, balances: end },
]

const trades = [
  entry('buy', [['inventory', 100, 0], ['cash', 0, 60], ['payable', 0, 40]]),
  entry('Giao hàng GT', [['receivable', 150, 0], ['revenue', 0, 150]]),
  entry('cogs', [['cogs', 100, 0], ['inventory', 0, 100]]),
  entry('collection', [['cash', 150, 0], ['receivable', 0, 150]]),
  entry('wages', [['wages', 15, 0], ['cash', 0, 10], ['payable', 0, 5]]),
]
const tradeGraph = () => moneyGraph(trades, snapshots({ cash: 100 }, { cash: 180, payable: -45, inventory: 0, receivable: 0 }))

describe('economy flow hand-built postings', () => {
  it('ERROR conservation seed=1 week=1: compound entries preserve exact signed account deltas, not gross edge sums', () => {
    const graph = tradeGraph()
    expect(checkConservation(graph)).toEqual([])
    expect(graph.edges.filter(edge => edge.txId === 'buy').map(edge => [edge.from, edge.to, edge.vnd])).toEqual([
      ['cash', 'inventory', 60], ['payable', 'inventory', 40],
    ])
    expect(graph.edges.some(edge => edge.from === 'revenue_GT' && edge.vnd === 150)).toBe(true)
    graph.snapshots[1].balances.cash = 181
    expect(checkConservation(graph)).toEqual([{ companyId: 'player', week: 1, account: 'cash', expectedVnd: 80, actualVnd: 81 }])
  })

  it('ERROR conservation-company seed=1 week=1: opposite errors cannot cancel across companies', () => {
    const graph = moneyGraph([entry('a', [['cash', 10, 0], ['loan', 0, 10]]), entry('b', [['cash', 10, 0], ['loan', 0, 10]], 1, 'other')], [
      ...snapshots({}, { cash: 9, loan: -10 }), ...snapshots({}, { cash: 11, loan: -10 }, 'other'),
    ])
    expect(checkConservation(graph).map(row => row.companyId)).toEqual(['player', 'other'])
    expect(() => checkConservation({ ...graph, snapshots: graph.snapshots.slice(1) })).toThrow('Missing balance snapshot')
  })

  it('rejects unbalanced postings, duplicate transactions, unsafe amounts and overflow', () => {
    expect(() => moneyGraph([entry('bad', [['cash', 2, 0], ['equity', 0, 1]])], [])).toThrow()
    expect(() => moneyGraph([trades[0], trades[0]], [])).toThrow('Duplicate ledger')
    expect(() => moneyGraph([entry('overflow', [['cash', Number.MAX_SAFE_INTEGER + 1, 0], ['equity', 0, Number.MAX_SAFE_INTEGER + 1]])], [])).toThrow()
    const max = Number.MAX_SAFE_INTEGER
    const graph = moneyGraph([entry('a', [['cash', max, 0], ['equity', 0, max]]), entry('b', [['cash', 1, 0], ['equity', 0, 1]])], snapshots({}, {}))
    expect(() => checkConservation(graph)).toThrow('overflow')
  })

  it('ERROR printing seed=1 week=1: flags profitable cash/asset/cash loops without a sink', () => {
    const buy = entry('buy', [['tech_asset', 100, 0], ['cash', 0, 100]])
    const sell = entry('sell', [['cash', 120, 0], ['tech_asset', 0, 100], ['revenue', 0, 20]])
    expect(checkPositiveCycles(moneyGraph([buy, sell], []))).toEqual([{ companyId: 'player', fromWeek: 1, toWeek: 1, gainVnd: 20 }])
    expect(checkPositiveCycles(tradeGraph())).toEqual([])
    const loss = entry('loss', [['cash', 40, 0], ['tech_fees', 60, 0], ['tech_asset', 0, 100]])
    expect(checkPositiveCycles(moneyGraph([buy, loss], []))).toEqual([])
    const equity = entry('funding', [['cash', 1000, 0], ['equity', 0, 1000]])
    const loan = entry('loan', [['cash', 1000, 0], ['loan', 0, 1000]])
    const even = entry('even', [['cash', 100, 0], ['tech_asset', 0, 100]])
    expect(checkPositiveCycles(moneyGraph([buy, equity, loan, even], []))).toEqual([])
  })

  it('ERROR growth seed=1 week=8: needs eight consecutive increases, includes increasing debt, and breaks on a flat week', () => {
    const rows = Array.from({ length: 10 }, (_, week) => ({ companyId: 'player', week, balances: { cash: week, loan: -week } }))
    expect(checkGrowingPools(moneyGraph([], rows))).toEqual([
      { companyId: 'player', account: 'cash', fromWeek: 0, toWeek: 9 },
      { companyId: 'player', account: 'loan', fromWeek: 0, toWeek: 9 },
    ])
    expect(checkGrowingPools(moneyGraph([], rows.slice(0, 8)))).toEqual([])
    const broken = rows.map(row => ({ ...row, balances: { cash: row.week < 5 ? row.week : row.week - 1 } }))
    expect(checkGrowingPools(moneyGraph([], broken))).toEqual([])
    expect(() => checkGrowingPools(moneyGraph([], rows), 7)).toThrow('eight')
  })

  it('ERROR dead-sinks seed=1 week=1: treats premium and payout separately and reports inactive sinks', () => {
    const graph = moneyGraph([
      entry('payout', [['cash', 30, 0], ['insurance', 0, 30]]),
      entry('rent', [['rent', 10, 0], ['cash', 0, 10]]),
    ], snapshots({}, {}))
    expect(graph.nodes.find(node => node.id === 'insurance_payout')?.kind).toBe('source')
    expect(checkDeadSinks(graph)).toContainEqual({ companyId: 'player', account: 'insurance' })
    expect(checkDeadSinks(graph).some(row => row.account === 'rent')).toBe(false)
  })

  it('ERROR sink-shares seed=1 week=1: uses supplied inclusive bands, exact boundaries, no band and no revenue', () => {
    const shares = checkSinkShares(tradeGraph(), { wages: { minBps: 1000, maxBps: 1000 }, cogs: { minBps: 0, maxBps: 5000 } })
    expect(shares.find(row => row.account === 'wages')).toMatchObject({ status: 'within band', shareBps: 1000 })
    expect(shares.find(row => row.account === 'cogs')?.status).toBe('outside band')
    expect(shares.find(row => row.account === 'rent')?.status).toBe('no band')
    expect(checkSinkShares(moneyGraph([], snapshots({}, {})), { wages: { minBps: 0, maxBps: 1000 } }).find(row => row.account === 'wages')?.status).toBe('no revenue')
    expect(() => checkSinkShares(tradeGraph(), { wages: { minBps: 10, maxBps: 1 } })).toThrow('Invalid sink band')
    const fractional = moneyGraph([entry('small', [['cash', 3, 0], ['revenue', 0, 3]]), entry('fee', [['wages', 1, 0], ['cash', 0, 1]])], snapshots({}, {}))
    expect(checkSinkShares(fractional, { wages: { minBps: 0, maxBps: 3333 } }).find(row => row.account === 'wages')?.status).toBe('outside band')
  })

  it('reads only the named sink-bands table, never unrelated Beta percentage gates', () => {
    expect(readSinkBands('margin <=25%, fill 60–90%')).toEqual({})
    const table = '### Economy sink bands\n| Sink | Min bps | Max bps |\n| --- | --- | --- |\n| `wages` | 500 | 2000 |\n\n## Other\n'
    expect(readSinkBands(table)).toEqual({ wages: { minBps: 500, maxBps: 2000 } })
    expect(() => readSinkBands(table.replace('500 |', 'bad |'))).toThrow('Invalid economy sink band row')
  })

  it('lists static rates and flags host-only accounts/unposted content drivers without inventing zero rates', () => {
    const content = loadContent('an-phu-beta'), graph = staticContentGraph(content)
    expect(graph.drivers.find(row => row.path === 'startingCashVnd')).toMatchObject({ rate: 500_000_000, unit: 'VND/company opening' })
    expect(graph.drivers.find(row => row.path === 'logisticsPerPackVnd')?.rate).toBe(100)
    expect(graph.drivers.find(row => row.path === 'roles[0].baseWeeklyWageVnd')?.accounts).toContain('wages')
    // T262c loan offers give Beta interest/loan a content driver.
    expect(graph.accountsWithoutDriver).toEqual(expect.arrayContaining(['hiring', 'severance']))
    expect(graph.accountsWithoutDriver).not.toContain('interest')
    expect(graph.driversWithoutAccount).toContain('sector.rules[0].feeVnd')
    expect(graph.drivers.some(row => row.status === 'module only' && row.accounts.includes('insurance'))).toBe(true)
    expect(graph.edges.some(row => row.driver.includes('unitCostVnd') && row.account === 'cogs')).toBe(true)
    expect(graph.drivers.some(row => row.path.includes('weeklyWalletVnd'))).toBe(false)
    const mini = staticContentGraph(fixtureBetaContent)
    expect(mini.drivers.find(row => row.path === 'finance.loanOffers[0].rateBpsPerPeriod')).toMatchObject({ rate: 100, accounts: ['interest', 'loan'] })
    expect(mini.drivers.find(row => row.path === 'channels.onlineChannels[0].weeklyFixedVnd')).toMatchObject({ rate: null, unit: 'VND/channel/week' })
    expect(mini.drivers.find(row => row.path === 'tech.rules.sellRefundBps')?.accounts).toEqual(['tech_asset', 'cash', 'tech_fees'])
  })
})

describe('economy flow real four-week matches', () => {
  it('ERROR economy-m1 seed=1 week=4: conserves to the VND and produces weekly labeled Mermaid and a one-screen summary', () => {
    const result = runMatch({ seed: 1, weeks: 4, content: loadContent('an-phu-m1') })
    const flow = analyzeEconomy(result)
    expect(flow.weeks).toBe(4)
    expect(flow.checks.conservation).toEqual([])
    expect(flow.money.edges.length).toBeGreaterThan(0)
    expect(flow.packs.edges.some(edge => edge.from === 'warehouse' && edge.to === 'GT_shelf')).toBe(true)
    expect(flow.packs.edges.some(edge => edge.from === 'GT_shelf' && edge.to === 'sold')).toBe(true)
    expect(flowMermaid(flow)).toContain('flowchart LR')
    expect(flowMermaid(flow)).toMatch(/W1: \d+ VND/)
    expect(flowSummary(flow)).toContain('Conservation: PASS exact VND')
    expect(flowSummary(flow).split('\n').length).toBeLessThan(20)
    const selected = analyzeEconomy(result, {}, 'player')
    expect(selected.money.edges.every(edge => edge.companyId === 'player')).toBe(true)
    expect(selected.packs.pools.every(row => row.companyId === 'player')).toBe(true)
    expect(() => analyzeEconomy(result, {}, 'missing')).toThrow('Unknown company')
    const changed = structuredClone(result.states)
    changed[1].companies[0].cash++
    expect(analyzeEconomy({ ...result, states: changed }).checks.conservation).toContainEqual(expect.objectContaining({ companyId: changed[1].companies[0].id, week: 1, account: 'cash' }))
  }, 120_000)

  it('ERROR economy-beta seed=1 week=4: attempts one Beta smoke and conserves to the VND', () => {
    const result = runMatch({ ...BETA_PRESET, seed: 1, weeks: 4, content: loadContent('an-phu-beta') })
    const flow = analyzeEconomy(result)
    expect(flow.weeks).toBe(4)
    expect(flow.checks.conservation).toEqual([])
  }, 120_000)
})
