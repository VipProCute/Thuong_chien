import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { fixtureContentMini, fixtureInventoryCase, type MatchState } from '@tc/contracts'
import { runMatch } from '../../test-harness/src/match.ts'
import { marketModels, resolveWeek, type MarketModel, type ShelfSale } from '../src/index.ts'
import { SCORING_WEIGHTS_BPS, scoreFinalMatch, type FinalScoringInput } from '../src/scoring.ts'

function fixture(round = 12): FinalScoringInput {
  const state: MatchState = {
    ...structuredClone(fixtureInventoryCase.state), round, phase: 'FINISHED', phaseDeadline: null,
    inventoryLots: [], receivables: [], payables: [], purchaseOrders: [], gtOrders: [],
    ledgerBalances: [], publicSignals: [], recentSales: [],
    companies: ['a_company', 'z_company'].map(id => ({
      ...structuredClone(fixtureInventoryCase.state.companies[0]), id, cash: 1000,
    })),
  }
  return {
    state, targets: { equityVnd: 1000, cumulativeProfitVnd: round * 10, marketShareBps: 1000 },
    companies: state.companies.map(company => ({
      companyId: company.id, technologyInvestmentVnd: 0, otherAssetsVnd: 0, otherLiabilitiesVnd: 0, insolvent: false,
    })),
    weeks: Array.from({ length: round }, (_, index) => ({
      round: index + 1, totalMarketSellOutVnd: 1000,
      companies: state.companies.map(company => ({
        companyId: company.id, shelfValueSold: 100, netProfitVnd: 10,
        mandatoryOpexVnd: 250, operatingCashFlowVnd: 100, debtServiceDueVnd: 100,
      })),
    })),
  }
}

it('ERROR scoring week=12: weights sum to 10000 and fixed targets give 100 points regardless of opponents', () => {
  const input = fixture()
  expect(Object.values(SCORING_WEIGHTS_BPS).reduce((sum, weight) => sum + weight, 0)).toBe(10000)
  const result = scoreFinalMatch(input)
  expect(result[0].componentsBps).toEqual({ equity: 10000, profit: 10000, marketShare: 10000, resilience: 10000 })
  expect(result[0].weightedPartsBps).toEqual({ equity: 4500, profit: 3000, marketShare: 1500, resilience: 1000 })
  expect(result[0].scoreBps).toBe(10000)
  input.state.companies[1].cash = 1_000_000
  expect(scoreFinalMatch(input).find(row => row.companyId === 'a_company')!.scoreBps).toBe(10000)
})

it('ERROR scoring week=12: caps every component at twice its target', () => {
  const input = fixture()
  input.state.companies[0].cash = 3000
  for (const week of input.weeks) Object.assign(week.companies[0], { netProfitVnd: 30, shelfValueSold: 300, operatingCashFlowVnd: 300 })
  const result = scoreFinalMatch(input)[0]
  expect(result.componentsBps).toEqual({ equity: 20000, profit: 20000, marketShare: 20000, resilience: 20000 })
  expect(result.scoreBps).toBe(20000)
})

it.each([12, 52])('ERROR scoring week=%i: averages only the final four weeks, skips empty map weeks and includes local supply', round => {
  const input = fixture(round)
  for (const week of input.weeks) {
    week.totalMarketSellOutVnd = 2000
    for (const company of week.companies) company.shelfValueSold = 1000
  }
  for (const [index, week] of input.weeks.slice(-4).entries()) {
    week.totalMarketSellOutVnd = index === 2 ? 0 : 3
    week.companies[0].shelfValueSold = [1, 2, 0, 1][index]
    week.companies[1].shelfValueSold = 0
  }
  // Shared history remains optional, but populated 52-week history must validate too.
  input.state.companyHistory = { a_company: input.weeks.map(week => ({
    round: week.round, priceIndexBps: 10000, packsSold: 0, revenueVnd: 0, stockoutDays: 0,
  })) }
  const result = scoreFinalMatch(input).find(row => row.companyId === 'a_company')!
  expect(result.lastFourWeekShareBps).toBe(4444)
  expect(result.cumulativeProfitVnd).toBe(round * 10)
})

it('ERROR scoring week=12: an entirely empty final window scores zero without reaching back to earlier trading weeks', () => {
  const input = fixture()
  for (const week of input.weeks.slice(-4)) {
    week.totalMarketSellOutVnd = 0
    for (const company of week.companies) company.shelfValueSold = 0
  }
  expect(scoreFinalMatch(input)[0].componentsBps.marketShare).toBe(0)
})

it('ERROR scoring week=12: uses the arithmetic mean of weekly value shares, not pooled turnover or wholesale revenue', () => {
  const input = fixture()
  for (const [index, week] of input.weeks.slice(-4).entries()) {
    week.totalMarketSellOutVnd = index === 0 ? 100 : 1000
    week.companies[0].shelfValueSold = index === 0 ? 100 : 0
    week.companies[1].shelfValueSold = 0
  }
  expect(scoreFinalMatch(input)[0].lastFourWeekShareBps).toBe(2500)
})

it('ERROR scoring week=12: equity values owned tech at 40%, includes outstanding debt and excludes GT shelf assets', () => {
  const input = fixture()
  Object.assign(input.companies[0], { technologyInvestmentVnd: 1003, otherAssetsVnd: 90, otherLiabilitiesVnd: 70 })
  const lot = structuredClone(fixtureInventoryCase.state.inventoryLots[0])
  input.state.inventoryLots = [
    { ...lot, owner: { kind: 'COMPANY', companyId: 'a_company' }, location: { kind: 'WAREHOUSE', companyId: 'a_company', regionId: 'industrial' }, qty: 3, unitCostVnd: 10, costRemainderVnd: 2 },
    { ...lot, id: 'sold_gt', owner: { kind: 'OUTLET', outletId: 'gt_factory_01' }, location: { kind: 'SHELF', outletId: 'gt_factory_01' }, supplierCompanyId: 'a_company' },
  ]
  input.state.receivables = [{ id: 'ar', companyId: 'a_company', outletId: 'gt_factory_01', invoiceId: 'invoice', amountVnd: 500, outstandingVnd: 100, dueDay: 90 }]
  input.state.payables = [{ id: 'ap', companyId: 'a_company', supplierId: 'supplier', purchaseOrderId: 'po', amountVnd: 600, outstandingVnd: 200, dueDay: 90 }]
  const result = scoreFinalMatch(input)[0]
  expect(result.technologyLiquidationVnd).toBe(401)
  expect(result.equityVnd).toBe(1000 + 32 + 401 + 90 + 100 - 70 - 200)
  expect(result.cumulativeProfitVnd).toBe(120)
})

it('ERROR scoring week=12: cash coverage and debt service use final-four-week totals, not profit or earlier weeks', () => {
  const input = fixture()
  for (const week of input.weeks.slice(0, -4)) Object.assign(week.companies[0], { mandatoryOpexVnd: 9000, operatingCashFlowVnd: -9000, debtServiceDueVnd: 9000 })
  for (const week of input.weeks.slice(-4)) Object.assign(week.companies[0], { mandatoryOpexVnd: 500, operatingCashFlowVnd: 50, debtServiceDueVnd: 200 })
  const result = scoreFinalMatch(input).find(row => row.companyId === 'a_company')!
  expect([result.mandatoryOpex4WeeksVnd, result.operatingCashFlow4WeeksVnd, result.debtServiceDue4WeeksVnd]).toEqual([2000, 200, 800])
  expect([result.cashCoverageBps, result.debtServiceBps, result.componentsBps.resilience]).toEqual([5000, 2500, 3750])
})

it('ERROR scoring week=12: zero denominators are neutral, not maximum resilience', () => {
  const input = fixture()
  for (const week of input.weeks) Object.assign(week.companies[0], { mandatoryOpexVnd: 0, operatingCashFlowVnd: -50, debtServiceDueVnd: 0 })
  const result = scoreFinalMatch(input)[0]
  expect([result.cashCoverageBps, result.debtServiceBps, result.componentsBps.resilience]).toEqual([10000, 10000, 10000])
})

it('ERROR scoring week=12: negative equity, profit and operating cash flow cannot subtract score', () => {
  const input = fixture()
  input.companies[0].otherLiabilitiesVnd = 2000
  for (const week of input.weeks) Object.assign(week.companies[0], { netProfitVnd: -10, operatingCashFlowVnd: -100 })
  const result = scoreFinalMatch(input).find(row => row.companyId === 'a_company')!
  expect(result.equityVnd).toBe(-1000)
  expect(result.cumulativeProfitVnd).toBe(-120)
  expect([result.componentsBps.equity, result.componentsBps.profit, result.debtServiceBps]).toEqual([0, 0, 0])
  expect(result.insolvent).toBe(false)
})

it('ERROR scoring week=12: insolvent companies rank below solvent companies even with a higher score', () => {
  const input = fixture()
  input.state.companies[0].cash = 10000
  input.companies[0].insolvent = true
  const result = scoreFinalMatch(input)
  expect(result.map(row => row.companyId)).toEqual(['z_company', 'a_company'])
  expect(result[0].scoreBps).toBeLessThan(result[1].scoreBps)
  expect(result[0].tieBreakReason).toBe('INSOLVENCY')
  expect(result[1].tieBreakReason).toBeNull()
})

it('ERROR scoring week=12: equal scores break on raw equity even above the scoring cap', () => {
  const input = fixture()
  input.state.companies[0].cash = 3000
  input.state.companies[1].cash = 4000
  const result = scoreFinalMatch(input)
  expect(result[0].scoreBps).toBe(result[1].scoreBps)
  expect(result[0].companyId).toBe('z_company')
  expect(result[0].tieBreakReason).toBe('EQUITY')
})

it('ERROR scoring week=12: equity ties use exact uncapped cash coverage', () => {
  const input = fixture()
  for (const week of input.weeks) {
    week.companies[0].mandatoryOpexVnd = 2
    week.companies[1].mandatoryOpexVnd = 1
  }
  const result = scoreFinalMatch(input)
  expect(result[0].scoreBps).toBe(result[1].scoreBps)
  expect(result[0].companyId).toBe('z_company')
  expect(result[0].tieBreakReason).toBe('CASH_COVERAGE')
})

it('ERROR scoring week=12: exact ties use stable ID, ignore input ordering and never mutate inputs', () => {
  const input = fixture()
  const before = structuredClone(input)
  const expected = scoreFinalMatch(input)
  expect(input).toEqual(before)
  expect(expected.map(row => [row.rank, row.companyId, row.tieBreakReason])).toEqual([[1, 'a_company', 'COMPANY_ID'], [2, 'z_company', null]])
  input.state.companies.reverse()
  input.companies.reverse()
  input.weeks.reverse()
  for (const week of input.weeks) week.companies.reverse()
  expect(scoreFinalMatch(input)).toEqual(expected)
})

it('ERROR scoring week=12: no tie reason when total score alone decides', () => {
  const input = fixture()
  input.weeks[0].companies[0].netProfitVnd = 20
  const result = scoreFinalMatch(input)
  expect(result[0].scoreBps).toBeGreaterThan(result[1].scoreBps)
  expect(result[0].tieBreakReason).toBeNull()
})

it.each(['equityVnd', 'cumulativeProfitVnd', 'marketShareBps'] as const)('ERROR scoring week=12: rejects nonpositive target %s', key => {
  const input = fixture()
  input.targets[key] = 0
  expect(() => scoreFinalMatch(input)).toThrow()
})

it.each(['missing week', 'duplicate week', 'future week', 'missing company', 'duplicate company', 'unknown company', 'missing finance', 'duplicate state company', 'unfinished', 'sell-out exceeds map', 'unsafe input', 'fractional input'])(
  'ERROR scoring week=12: rejects %s at the input boundary', kind => {
    const input = fixture()
    if (kind === 'missing week') input.weeks.pop()
    if (kind === 'duplicate week') input.weeks[0].round = 2
    if (kind === 'future week') input.weeks[0].round = 13
    if (kind === 'missing company') input.weeks[0].companies.pop()
    if (kind === 'duplicate company') input.weeks[0].companies[1].companyId = 'a_company'
    if (kind === 'unknown company') input.weeks[0].companies[1].companyId = 'unknown'
    if (kind === 'missing finance') input.companies.pop()
    if (kind === 'duplicate state company') input.state.companies[1].id = 'a_company'
    if (kind === 'unfinished') input.state.phase = 'REPORT'
    if (kind === 'sell-out exceeds map') input.weeks[0].totalMarketSellOutVnd = 199
    if (kind === 'unsafe input') input.state.companies[0].cash = Number.MAX_SAFE_INTEGER + 1
    if (kind === 'fractional input') input.weeks[0].companies[0].shelfValueSold = 0.5
    expect(() => scoreFinalMatch(input)).toThrow()
  },
)

it.each(['assets', 'liabilities', 'profit', 'opex', 'cash flow', 'debt service', 'map total'])(
  'ERROR scoring week=12: rejects %s aggregate overflow', kind => {
    const input = fixture()
    const max = Number.MAX_SAFE_INTEGER
    if (kind === 'assets') input.companies[0].otherAssetsVnd = max
    if (kind === 'liabilities') {
      input.companies[0].otherLiabilitiesVnd = max
      input.state.payables = [{ id: 'ap', companyId: 'a_company', supplierId: 'supplier', purchaseOrderId: 'po', amountVnd: 1, outstandingVnd: 1, dueDay: 90 }]
    }
    if (kind === 'profit') for (const week of input.weeks) week.companies[0].netProfitVnd = -max
    if (kind === 'opex') for (const week of input.weeks) week.companies[0].mandatoryOpexVnd = max
    if (kind === 'cash flow') for (const week of input.weeks) week.companies[0].operatingCashFlowVnd = max
    if (kind === 'debt service') for (const week of input.weeks) week.companies[0].debtServiceDueVnd = max
    if (kind === 'map total') for (const row of input.weeks[0].companies) row.shelfValueSold = max
    // The contract week schema rejects the map total before the scorer's own overflow check.
    expect(() => scoreFinalMatch(input)).toThrow(kind === 'map total' ? 'Company sell-out exceeds whole-map sell-out' : RangeError)
  },
)

it('ERROR scoring week=12: accepts safe money values even when ratio and liquidation products exceed safe-number precision', () => {
  const input = fixture()
  input.state.companies[0].cash = 0
  input.companies[0].technologyInvestmentVnd = Number.MAX_SAFE_INTEGER
  const result = scoreFinalMatch(input)[0]
  expect(result.technologyLiquidationVnd).toBe(Number(BigInt(Number.MAX_SAFE_INTEGER) * 2n / 5n))
  expect(result.componentsBps.equity).toBe(20000)
})

// T271 wiring: the round records engine-owned scoring inputs and publishes one final ranking.
describe('round integration', () => {
  const anPhu = loadContent('an-phu-m1')
  const targets = { equityVnd: 1_000_000_000, cumulativeProfitVnd: 500_000_000, marketShareBps: 1250 }

  it('ERROR scoring-m11 seed=1 week=12: whole-map sell-out includes local supply, rows match the reports, ranking is the scorer on the final state', () => {
    const sales = new Map<number, ShelfSale[]>()
    const base = marketModels['logit-v2']
    const spy: MarketModel = { ...base, sellOutDay: input => {
      const result = base.sellOutDay(input)
      const week = Math.ceil(input.day / 7)
      sales.set(week, [...sales.get(week) ?? [], ...result.sales])
      return result
    } }
    const match = runMatch({ seed: 1, weeks: 12, content: { ...anPhu, scoringTargets: targets }, models: { 'logit-v2': spy } })
    const final = match.states[12]
    expect(final.scoring!.weeks.map(week => week.round)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1))
    for (const week of final.scoring!.weeks) {
      const rows = sales.get(week.round)!, value = (rows: ShelfSale[]) => rows.reduce((sum, row) => sum + row.shelfValueVnd, 0)
      const label = `ERROR scoring-m11 seed=1 week=${week.round}`
      expect(value(rows.filter(row => row.supplierCompanyId === 'local')), label).toBeGreaterThan(0)
      expect(week.totalMarketSellOutVnd, label).toBe(value(rows))
      for (const row of week.companies) expect(row.shelfValueSold, label).toBe(value(rows.filter(sale => sale.supplierCompanyId === row.companyId)))
      const report = match.reports[week.round - 1], player = week.companies.find(row => row.companyId === 'player')!
      expect(player.netProfitVnd, label).toBe(report.kpi.profitLastWeek)
      expect(player.shelfValueSold, label).toBe(report.shelfValueSold)
      expect(player.mandatoryOpexVnd, label).toBeGreaterThan(0)
      expect(player.debtServiceDueVnd, label).toBe(0)
    }
    expect(match.reports.slice(0, 11).every(report => report.finalResult === undefined)).toBe(true)
    expect(match.reports[11].finalResult).toEqual({ round: 12, rankings: scoreFinalMatch({ state: final, targets, companies: final.scoring!.companies, weeks: final.scoring!.weeks }) })
  }, 60_000)

  it('ERROR scoring-off seed=1 week=1: content without targets adds no scoring state or report fields', () => {
    const match = runMatch({ seed: 1, weeks: 1, content: anPhu })
    expect(match.states[1]).not.toHaveProperty('scoring')
    expect(match.reports[0]).not.toHaveProperty('scoring')
    expect(match.reports[0]).not.toHaveProperty('finalResult')
  })

  it('ERROR scoring-insolvency seed=1 week=1: only a payable due before this round and still open marks insolvency', () => {
    const content = { ...fixtureContentMini, scoringTargets: targets }
    const verdict = (dueDay: number) => {
      const state = structuredClone(fixtureInventoryCase.state)
      state.payables.push({ id: 'ap_old', companyId: 'company_player', supplierId: 'noodle_supplier', purchaseOrderId: 'po_old', amountVnd: 1e12, outstandingVnd: 1e12, dueDay })
      return resolveWeek(state, [], fixtureInventoryCase.config, content).state.scoring!.companies[0].insolvent
    }
    expect(verdict(0)).toBe(true)
    expect(verdict(7)).toBe(false)
  })
})
