import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { RankedCompanySchema, fixtureInventoryCase, type ScoringV2 } from '@tc/contracts'
import { scoreFinalMatch, SCORING_V2_WEIGHTS_BPS, type FinalScoringInput } from '../src/scoring.ts'

function fixture(round = 52): FinalScoringInput & { scoringV2: ScoringV2; startingCashVnd: number } {
  const state = { ...structuredClone(fixtureInventoryCase.state), round, phase: 'FINISHED' as const, phaseDeadline: null,
    inventoryLots: [], receivables: [], payables: [], purchaseOrders: [], gtOrders: [], ledgerBalances: [], publicSignals: [], recentSales: [],
    companies: ['a', 'b', 'c'].map((id, index) => ({ ...structuredClone(fixtureInventoryCase.state.companies[0]),
      id, cash: [1200, 800, 1400][index], regionId: 'industrial', categoryId: index === 2 ? 'C01' : 'C07' })) }
  return {
    state, targets: { equityVnd: 1000, cumulativeProfitVnd: 1000, marketShareBps: 1000 }, startingCashVnd: 1000,
    scoringV2: { costOfCapitalBps: 1000, seatPar: ['C07', 'C01'].flatMap(categoryId => ([1, 2, 3] as const).map(occupancy => ({
      regionId: 'industrial', categoryId, occupancy, profitVnd: categoryId === 'C07' ? 1000 : 2000,
    }))) },
    companies: state.companies.map(company => ({ companyId: company.id, technologyInvestmentVnd: 0,
      otherAssetsVnd: 0, otherLiabilitiesVnd: 0, insolvent: false })),
    weeks: Array.from({ length: round }, (_, index) => ({ round: index + 1, totalMarketSellOutVnd: 200,
      companies: state.companies.map((company, i) => ({ companyId: company.id, regionId: company.regionId,
        categoryId: company.categoryId, shelfValueSold: [30, 70, 40][i], netProfitVnd: index === 0 ? [1100, 900, 2200][i] : 0,
        mandatoryOpexVnd: 300, operatingCashFlowVnd: [100, 50, 200][i], debtServiceDueVnd: 100 })) })),
  }
}
const own = (input: FinalScoringInput, id = 'a') => scoreFinalMatch(input).find(row => row.companyId === id)!

it('ERROR scoring-v2 hand-computed shared and solo seats, every component and weight week=52', () => {
  const input = fixture(), before = structuredClone(input)
  const result = scoreFinalMatch(input)
  expect(Object.values(SCORING_V2_WEIGHTS_BPS).reduce((sum, weight) => sum + weight, 0)).toBe(10000)
  const expected = [
    { tier: 'S', parProfitVnd: 1000, profitVsParBps: 11000, seatShareBps: 6000, evaVnd: 990,
      componentsBps: { profitVsPar: 11000, seatShare: 6000, capital: 11400, resilience: 10000 },
      weightedPartsBps: { profitVsPar: 5500, seatShare: 1200, capital: 1710, resilience: 1500 } },
    { tier: 'C', parProfitVnd: 1000, profitVsParBps: 9000, seatShareBps: 14000, evaVnd: 810,
      componentsBps: { profitVsPar: 9000, seatShare: 14000, capital: 9600, resilience: 5833 },
      weightedPartsBps: { profitVsPar: 4500, seatShare: 2800, capital: 1440, resilience: 874 } },
    { tier: 'S', parProfitVnd: 2000, profitVsParBps: 11000, seatShareBps: 10000, evaVnd: 2080,
      componentsBps: { profitVsPar: 11000, seatShare: 10000, capital: 11555, resilience: 15833 },
      weightedPartsBps: { profitVsPar: 5500, seatShare: 2000, capital: 1733, resilience: 2374 } },
  ]
  for (const [i, id] of ['a', 'b', 'c'].entries()) {
    const row = result.find(row => row.companyId === id)!
    expect(row.v2).toEqual(expected[i])
    expect(row.scoreBps).toBe([9910, 9614, 11607][i])
    const { scoringV2: _v2, startingCashVnd: _cash, ...legacy } = input
    const v1 = own(legacy, id)
    expect(row.componentsBps).toEqual(v1.componentsBps)
    expect(row.weightedPartsBps).toEqual(v1.weightedPartsBps)
    expect(RankedCompanySchema.parse(row)).toEqual(row)
  }
  expect(result.map(row => row.companyId)).toEqual(['c', 'a', 'b'])
  expect(input).toEqual(before)
  input.state.companies.reverse(); input.companies.reverse(); input.weeks.reverse()
  for (const week of input.weeks) week.companies.reverse()
  expect(scoreFinalMatch(input)).toEqual(result)
})

it('ERROR scoring-v2 absent seatShareWeeks preserves existing fixture bytes week=52', () => {
  const input = fixture()
  expect(input.scoringV2).not.toHaveProperty('seatShareWeeks')
  expect(createHash('sha256').update(JSON.stringify(scoreFinalMatch(input))).digest('hex')).toMatchInlineSnapshot(`"f52c197fab576aec4d441b59adcc8cf2f5b04f69cf39bac09f2a8fc3505e0de2"`)
})

it.each([[8999, 'D'], [9000, 'C'], [9699, 'C'], [9700, 'B'], [10299, 'B'], [10300, 'A'], [10999, 'A'], [11000, 'S']] as const)(
  'ERROR scoring-v2 tier boundary profitVsPar=%i tier=%s week=52', (profit, tier) => {
    const input = fixture()
    input.scoringV2.seatPar.forEach(row => { row.profitVnd = 10000 })
    input.weeks[0].companies[0].netProfitVnd = profit
    expect(own(input).v2).toMatchObject({ profitVsParBps: profit, tier })
  },
)

it('ERROR scoring-v2 insolvency forces D and last despite a higher score week=52', () => {
  const input = fixture()
  input.companies[2].insolvent = true
  const result = scoreFinalMatch(input)
  expect(result.at(-1)).toMatchObject({ companyId: 'c', insolvent: true, v2: { tier: 'D' } })
  expect(result.at(-1)!.scoreBps).toBeGreaterThan(result[0].scoreBps)
  expect(result[1].tieBreakReason).toBe('INSOLVENCY')
})

it('ERROR scoring-v2 negative profit and equity clamp ratios but preserve signed EVA week=52', () => {
  const input = fixture()
  input.weeks[0].companies[0].netProfitVnd = -100
  input.companies[0].otherLiabilitiesVnd = 2200
  const row = own(input)
  expect(row.equityVnd).toBe(-1000)
  expect(row.v2).toMatchObject({ profitVsParBps: 0, evaVnd: -150, tier: 'D', componentsBps: { capital: 0 } })
})

it.each([
  [-600_000_000, 0, 20000, 'S'],
  [-600_000_000, -600_000_000, 10000, 'B'],
  [-600_000_000, -570_000_000, 10500, 'A'],
  [-600_000_000, -630_000_000, 9500, 'C'],
  [-600_000_000, -1_200_000_000, 0, 'D'],
  [100_000_000, 150_000_000, 11000, 'S'],
  [100_000_000, 99_999_999, 9999, 'B'],
  [2_000_000_000, 2_200_000_000, 11000, 'S'],
  [0, 0, 10000, 'B'],
  [0, 50_000_000, 11000, 'S'],
] as const)('ERROR scoring-v2 differential par=%i profit=%i bps=%i tier=%s week=52', (par, profit, bps, tier) => {
  const input = fixture()
  input.startingCashVnd = 500_000_000
  input.scoringV2.costOfCapitalBps = 0
  input.scoringV2.seatPar.forEach(row => { row.profitVnd = par })
  input.weeks[0].companies[0].netProfitVnd = profit
  expect(own(input).v2).toMatchObject({ parProfitVnd: par, profitVsParBps: bps, tier,
    evaVnd: profit, componentsBps: { profitVsPar: bps, capital: bps } })
})

it.each([[-1, 9540], [45, 10000], [50, 10050], [51, 10060]] as const)(
  'ERROR scoring-v2 negative parEVA uses a continuous differential profit=%i capital=%i week=52', (profit, capital) => {
    const input = fixture()
    input.scoringV2.seatPar.forEach(row => { row.profitVnd = 100 })
    input.state.companies[0].cash = 0
    input.weeks[0].companies[0].netProfitVnd = profit
    // parEVA = 100 - (1000 + 50)*.1 = -5; EVA = profit - 50; scale = 1000.
    expect(own(input).v2!.componentsBps.capital).toBe(capital)
  },
)

it('ERROR scoring-v2 zero parEVA scales the differential by starting cash week=52', () => {
  const input = fixture()
  input.scoringV2.costOfCapitalBps = 4000
  input.scoringV2.seatPar.forEach(row => { row.profitVnd = 500 })
  input.weeks[0].companies[0].netProfitVnd = 500
  expect(own(input).v2!.componentsBps.capital).toBe(10600)
})

it.each([[-1, 0], [0, 10000], [1, 20000]] as const)(
  'ERROR scoring-v2 zero par and starting cash stay defined profit=%i bps=%i week=52', (profit, bps) => {
    const input = fixture()
    input.startingCashVnd = 0
    input.scoringV2.costOfCapitalBps = 0
    input.scoringV2.seatPar.forEach(row => { row.profitVnd = 0 })
    input.weeks[0].companies[0].netProfitVnd = profit
    expect(own(input).v2).toMatchObject({ profitVsParBps: bps, componentsBps: { capital: bps } })
  },
)

it('ERROR scoring-v2 weekly seat shares skip empty seats, average fractions exactly, then clamp week=3', () => {
  const input = fixture(3)
  input.weeks[0].companies[0].shelfValueSold = 1
  input.weeks[0].companies[1].shelfValueSold = 2
  input.weeks[1].companies[0].shelfValueSold = 2
  input.weeks[1].companies[1].shelfValueSold = 1
  input.weeks[2].companies.forEach(row => { row.shelfValueSold = 0 })
  expect(own(input).v2!.seatShareBps).toBe(10000)
  expect(own(input, 'c').v2!.seatShareBps).toBe(10000)
  input.weeks.forEach(week => { week.companies.forEach(row => { row.shelfValueSold = 0 }) })
  expect(own(input).v2!.seatShareBps).toBe(0)
  expect(own(input, 'c').v2!.seatShareBps).toBe(0)
})

it('ERROR scoring-v2 trailing four rewards late share without changing full-history financials week=8', () => {
  const input = fixture(8)
  for (const week of input.weeks) {
    week.companies[0].shelfValueSold = week.round <= 4 ? 10 : 80
    week.companies[1].shelfValueSold = week.round <= 4 ? 90 : 20
  }
  const full = own(input)
  input.scoringV2.seatShareWeeks = 4
  const before = structuredClone(input), recent = own(input)
  expect(full.v2!.seatShareBps).toBe(9000)
  expect(recent.v2!.seatShareBps).toBe(16000)
  expect(recent.scoreBps).toBe(full.scoreBps + 1400)
  expect(recent.v2).toEqual({ ...full.v2, seatShareBps: 16000,
    componentsBps: { ...full.v2!.componentsBps, seatShare: 16000 },
    weightedPartsBps: { ...full.v2!.weightedPartsBps, seatShare: 3200 } })
  expect(recent.cumulativeProfitVnd).toBe(1100)
  expect(recent.componentsBps).toEqual(full.componentsBps)
  expect(recent.weightedPartsBps).toEqual(full.weightedPartsBps)
  expect(input).toEqual(before)
  const result = scoreFinalMatch(input)
  input.weeks.reverse()
  expect(scoreFinalMatch(input)).toEqual(result)
})

it('ERROR scoring-v2 trailing window skips zero seat trade, not zero own trade, and averages exact fractions week=8', () => {
  const input = fixture(8)
  input.scoringV2.seatShareWeeks = 4
  const sales = [[100, 0], [100, 0], [0, 100], [2, 1], [1, 2], [0, 0], [9, 1], [0, 0]]
  for (const [index, week] of input.weeks.entries()) {
    week.companies[0].shelfValueSold = sales[index][0]
    week.companies[1].shelfValueSold = sales[index][1]
  }
  // Trading weeks 3, 4, 5, 7: 2 * (0 + 2/3 + 1/3 + 9/10) / 4 = .95.
  expect(own(input).v2!.seatShareBps).toBe(9500)
  input.weeks.reverse()
  expect(own(input).v2!.seatShareBps).toBe(9500)
})

it.each([[1, 13333], [4, 10000], [52, 10000]])(
  'ERROR scoring-v2 window=%i averages available trading weeks or returns zero week=3', (seatShareWeeks, expected) => {
    const input = fixture(3)
    input.scoringV2.seatShareWeeks = seatShareWeeks
    input.weeks[0].companies[0].shelfValueSold = 1
    input.weeks[0].companies[1].shelfValueSold = 2
    input.weeks[1].companies[0].shelfValueSold = 2
    input.weeks[1].companies[1].shelfValueSold = 1
    input.weeks[2].companies.forEach(row => { row.shelfValueSold = 0 })
    expect(own(input).v2!.seatShareBps).toBe(expected)
    expect(own(input, 'c').v2!.seatShareBps).toBe(10000)
    input.weeks.forEach(week => { week.companies.forEach(row => { row.shelfValueSold = 0 }) })
    expect(own(input).v2!.seatShareBps).toBe(0)
    expect(own(input, 'c').v2!.seatShareBps).toBe(0)
  },
)

it.each(['seat', 'par'])('ERROR scoring-v2 trailing window still validates early %s week=8', kind => {
  const input = fixture(8)
  input.scoringV2.seatShareWeeks = 4
  if (kind === 'seat') {
    delete input.weeks[0].companies[0].regionId
    delete input.weeks[0].companies[0].categoryId
  } else input.weeks[0].companies[0].regionId = 'missing'
  expect(() => scoreFinalMatch(input)).toThrow(kind === 'seat' ? /Missing scoring v2 seat/ : /Missing scoring v2 par/)
})

it('ERROR scoring-v2 sector and region switches use each historical seat and occupancy week=3', () => {
  const input = fixture(3)
  // Week 1 shared C07: 1000; week 2 solo C01: 2000; week 3 a different region: 4800.
  input.scoringV2.seatPar.push({ regionId: 'other', categoryId: 'C07', occupancy: 1, profitVnd: 4800 })
  input.weeks[1].companies[0].categoryId = 'C01'
  input.weeks[1].companies[2].categoryId = 'C07'
  input.weeks[2].companies[0].regionId = 'other'
  input.state.companies[0].categoryId = 'irrelevant_final_seat'
  input.weeks[0].companies[0].netProfitVnd = 150
  expect(own(input).v2).toMatchObject({ parProfitVnd: 150, profitVsParBps: 10000, seatShareBps: 8666 })
})

it('ERROR scoring-v2 occupancy 3+ uses par bucket 3 but actual company count for share week=1', () => {
  const input = fixture(1)
  input.state.companies.push({ ...input.state.companies[0], id: 'd' })
  input.companies.push({ ...input.companies[0], companyId: 'd' })
  input.weeks[0].companies[2].categoryId = 'C07'
  input.weeks[0].companies.push({ ...input.weeks[0].companies[0], companyId: 'd', shelfValueSold: 0 })
  input.weeks[0].companies[0].shelfValueSold = 90
  input.scoringV2.seatPar.find(row => row.categoryId === 'C07' && row.occupancy === 3)!.profitVnd = 5200
  expect(own(input).v2).toMatchObject({ parProfitVnd: 100, seatShareBps: 18000 })
})

it('ERROR scoring-v2 retains fractional par and half-VND capital until the final output week=1', () => {
  const input = fixture(1)
  input.startingCashVnd = 0
  input.scoringV2.costOfCapitalBps = 0
  input.scoringV2.seatPar.forEach(row => { row.profitVnd = 53 })
  input.weeks[0].companies[0].netProfitVnd = 1
  expect(own(input).v2).toMatchObject({ parProfitVnd: 1, profitVsParBps: 9811, evaVnd: 1, componentsBps: { capital: 9811 } })
  input.scoringV2.costOfCapitalBps = 5000
  input.startingCashVnd = 1
  input.state.companies[0].cash = 2
  // EVA = 1 - (1.5 * .5 / 52) = 205/208; parEVA = 53/52 - (1 + 53/104)*.5/52.
  expect(own(input).v2).toMatchObject({ evaVnd: 0, componentsBps: { capital: 9809 } })
})

it.each(['par', 'seat', 'starting cash', 'unsafe starting cash', 'cost'])('ERROR scoring-v2 rejects missing or invalid %s week=1', kind => {
  const input = fixture(1)
  if (kind === 'par') input.scoringV2.seatPar = []
  if (kind === 'seat') delete input.weeks[0].companies[0].regionId
  if (kind === 'starting cash') delete (input as FinalScoringInput).startingCashVnd
  if (kind === 'unsafe starting cash') input.startingCashVnd = Number.MAX_SAFE_INTEGER + 1
  if (kind === 'cost') input.scoringV2.costOfCapitalBps = 5001
  expect(() => scoreFinalMatch(input)).toThrow(kind === 'par' ? /Missing scoring v2 par.*industrial.*C07.*2/ : undefined)
})

it('ERROR scoring-v2 clamps every component and the composite at 20000 week=52', () => {
  const input = fixture()
  input.scoringV2.costOfCapitalBps = 0
  for (const week of input.weeks) {
    week.companies.forEach(row => { row.categoryId = 'C07'; row.shelfValueSold = 0 })
    Object.assign(week.companies[0], { shelfValueSold: 200, mandatoryOpexVnd: 100, operatingCashFlowVnd: 1000 })
  }
  input.weeks[0].companies[0].netProfitVnd = 10000
  expect(own(input).v2!.componentsBps).toEqual({ profitVsPar: 20000, seatShare: 20000, capital: 20000, resilience: 20000 })
  expect(own(input).scoreBps).toBe(20000)
})

it.each(['EQUITY', 'CASH_COVERAGE', 'COMPANY_ID'] as const)('ERROR scoring-v2 equal scores retain v1 tie-break %s week=52', reason => {
  const input = fixture()
  input.scoringV2.costOfCapitalBps = 0
  input.state.companies.forEach(company => { company.cash = 10000 })
  for (const week of input.weeks) week.companies.forEach(row => {
    Object.assign(row, { categoryId: 'C07', shelfValueSold: 10, mandatoryOpexVnd: 1, operatingCashFlowVnd: 100 })
  })
  if (reason === 'EQUITY') input.companies[0].otherAssetsVnd = 1
  if (reason === 'CASH_COVERAGE') for (const week of input.weeks) {
    week.companies[1].mandatoryOpexVnd = 2
    week.companies[2].mandatoryOpexVnd = 2
  }
  // Equalize profit and capital components without letting v1 transparency affect ranking.
  input.weeks[0].companies.forEach(row => { row.netProfitVnd = 3000 })
  const result = scoreFinalMatch(input)
  expect(result[0].scoreBps).toBe(result[1].scoreBps)
  expect(result[0].companyId).toBe('a')
  expect(result[0].tieBreakReason).toBe(reason)
})

it('ERROR scoring-v2 rejects unsafe signed EVA output week=52', () => {
  const input = fixture()
  input.startingCashVnd = Number.MAX_SAFE_INTEGER
  input.scoringV2.costOfCapitalBps = 5000
  input.weeks[0].companies[0].netProfitVnd = Number.MIN_SAFE_INTEGER
  expect(() => scoreFinalMatch(input)).toThrow('Scoring overflow')
})

it('ERROR scoring-v2 uses BigInt products and permits large but safe final money week=52', () => {
  const input = fixture()
  const max = Number.MAX_SAFE_INTEGER
  input.startingCashVnd = max
  input.scoringV2.seatPar.forEach(row => { row.profitVnd = max })
  input.state.companies[0].cash = max
  input.weeks[0].companies[0].netProfitVnd = max
  const row = own(input)
  expect(row.v2).toMatchObject({ parProfitVnd: max, profitVsParBps: 10000, evaVnd: Number(BigInt(max) * 9n / 10n) })
  expect(Number.isSafeInteger(row.scoreBps)).toBe(true)
})
