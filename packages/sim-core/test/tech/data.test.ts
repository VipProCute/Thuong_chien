import { describe, expect, it } from 'vitest'
import {
  CompanyResearchStateSchema, ResearchOwnerViewSchema,
  type CompanyResearchState, type ResearchContent, type ResearchHistoryRow,
  type ResearchMatchState, type ResearchOwnerView, type TechOwnedProduct,
} from '@tc/contracts'
import {
  checkForecastPrerequisites, collectOwnResearchReport, diagnoseResearchHistory, getResearchOwnerView,
} from '../../src/tech/data.ts'

const content: ResearchContent = { historyWeeksByStar: [4, 12, 52], forecastMinHistoryWeeks: 4 }
const max = Number.MAX_SAFE_INTEGER
const stars: TechOwnedProduct['stars'][] = [1, 2, 3]

function report(round: number, companyId = 'owner'): ResearchHistoryRow {
  return {
    companyId, round,
    sectors: [
      { categoryId: 'old_sector', packsSold: 4, revenueVnd: 80, contributionVnd: -5 },
      { categoryId: 'new_sector', packsSold: 6, revenueVnd: 120, contributionVnd: 30 },
    ],
    cashVnd: 100, inventoryCostVnd: 200, receivablesVnd: 300, payablesVnd: 150, wagesVnd: 40, profitVnd: -20,
  }
}

function company(rounds: number[], throughRound = rounds.at(-1) ?? 0, companyId = 'owner'): CompanyResearchState {
  return { companyId, throughRound, history: rounds.map(round => report(round, companyId)) }
}

function match(owner: CompanyResearchState): ResearchMatchState {
  return {
    matchId: 'match', throughRound: owner.throughRound,
    companies: [owner, company([owner.throughRound].filter(round => round > 0), owner.throughRound, 'opponent')],
  }
}

function view(rounds = [1, 2, 3, 4], windowWeeks: ResearchOwnerView['windowWeeks'] = 4): ResearchOwnerView {
  return { matchId: 'match', ...company(rounds), windowWeeks }
}

function emptySales(round: number, profitVnd = 0): ResearchHistoryRow {
  return { ...report(round), sectors: [], profitVnd, wagesVnd: 0 }
}

describe('own report collection', () => {
  it.each(stars)('ERROR research-collection stars=%i week=1: starts empty and snapshots only the next own report', star => {
    const state = company([])
    const own = report(1)
    const before = structuredClone({ state, own })
    const next = collectOwnResearchReport(state, own, star)
    expect(next).toEqual({ ...company([1]), latestFreeRow: report(1) })
    expect({ state, own }).toEqual(before)
    own.sectors[0].packsSold = 999
    next.history[0].sectors[1].packsSold = 999
    expect(state.history).toEqual([])
    expect(next.history[0].sectors[0].packsSold).toBe(4)
    expect(own.sectors[1].packsSold).toBe(6)
    expect(CompanyResearchStateSchema.safeParse(next).success).toBe(true)
  })

  it('ERROR research-unequip week=5: stops paid collection, preserves stored rows, and never backfills gaps', () => {
    const start = company([1, 2])
    const before = structuredClone(start)
    const off = collectOwnResearchReport(start, report(3), null)
    const stillOff = collectOwnResearchReport(off, report(4), null)
    const on = collectOwnResearchReport(stillOff, report(5), 3)
    expect(start).toEqual(before)
    expect(off).toEqual({ ...company([1, 2], 3), latestFreeRow: report(3) })
    expect(stillOff).toEqual({ ...company([1, 2], 4), latestFreeRow: report(4) })
    expect(on).toEqual({ ...company([1, 2, 5]), latestFreeRow: report(5) })
    off.history[0].sectors[0].packsSold = 999
    expect(start.history[0].sectors[0].packsSold).toBe(4)
  })

  it('ERROR research-ledger-retention week=52: keeps every collected row even at one star through replay', () => {
    let state = company([])
    for (let round = 1; round <= 52; round++) {
      state = collectOwnResearchReport(JSON.parse(JSON.stringify(state)), report(round), 1)
    }
    expect(state).toEqual({ ...company(Array.from({ length: 52 }, (_, index) => index + 1)), latestFreeRow: report(52) })
    expect(getResearchOwnerView(match(state), 'owner', 1, content).history.map(row => row.round)).toEqual([49, 50, 51, 52])
  })

  it.each([
    ['foreign', { ...report(2), companyId: 'opponent' }],
    ['duplicate', report(1)],
    ['future', report(3)],
    ['zero', report(0)],
    ['past-end', report(53)],
  ])('ERROR research-collection %s week=2: rejects wrong ownership and non-next rounds', (_, own) => {
    expect(() => collectOwnResearchReport(company([1]), own, 1)).toThrow()
    expect(() => collectOwnResearchReport(company([1]), own, null)).toThrow()
  })

  it.each([-1, 0.5, max + 1, NaN, Infinity])('ERROR research-boundary value=%s week=1: rejects invalid VND and packs', value => {
    expect(() => collectOwnResearchReport(company([]), { ...report(1), cashVnd: value }, 1)).toThrow()
    const own = report(1)
    own.sectors[0].packsSold = value
    expect(() => collectOwnResearchReport(company([]), own, 1)).toThrow()
  })

  it('ERROR research-boundary week=1: rejects private fields, duplicate sectors, and unsafe sector totals', () => {
    expect(() => collectOwnResearchReport(company([]), { ...report(1), futureDemand: 1 } as ResearchHistoryRow, 1)).toThrow()
    const duplicate = report(1)
    duplicate.sectors.push(duplicate.sectors[0])
    expect(() => collectOwnResearchReport(company([]), duplicate, 1)).toThrow()
    for (const field of ['packsSold', 'revenueVnd', 'contributionVnd'] as const) {
      const own = report(1)
      own.sectors[0][field] = max
      own.sectors[1][field] = 1
      expect(() => collectOwnResearchReport(company([]), own, 1)).toThrow()
    }
    const own = report(1)
    own.sectors[0].contributionVnd = -max
    own.sectors[1].contributionVnd = -1
    expect(() => collectOwnResearchReport(company([]), own, 1)).toThrow()
  })
})

describe('DWH owner windows', () => {
  it('ERROR research-free week=5: replaces the free row, never backfills DWH, and preserves paid history on downgrade', () => {
    let owner = company([])
    expect(getResearchOwnerView(match(owner), 'owner', null, content).history).toEqual([])
    for (let round = 1; round <= 3; round++) {
      owner = collectOwnResearchReport(owner, report(round), null)
      const reloaded = JSON.parse(JSON.stringify(match(owner))) as ResearchMatchState
      const free = getResearchOwnerView(reloaded, 'owner', null, content)
      expect(free).toMatchObject({ windowWeeks: 1, history: [report(round)] })
      expect(owner.history).toEqual([])
      expect(getResearchOwnerView(reloaded, 'owner', 3, content).history).toEqual([])
      expect(checkForecastPrerequisites(free, content).blockers).toEqual(['DWH_INACTIVE', 'INSUFFICIENT_HISTORY'])
      free.history[0].cashVnd = 999
      expect(owner.latestFreeRow).toEqual(report(round))
    }
    owner = collectOwnResearchReport(owner, report(4), 3)
    expect(getResearchOwnerView(match(owner), 'owner', 3, content).history).toEqual([report(4)])
    expect(getResearchOwnerView(match(owner), 'owner', null, content).history).toEqual([report(4)])
    owner = collectOwnResearchReport(owner, report(5), null)
    expect(getResearchOwnerView(match(owner), 'owner', null, content).history).toEqual([report(5)])
    expect(getResearchOwnerView(match(owner), 'owner', 1, content).history).toEqual([report(4)])
    expect(getResearchOwnerView(match(owner), 'owner', 3, content).history).toEqual([report(4)])
    expect(owner.history).toEqual([report(4)])
  })

  it.each(stars)('ERROR research-window stars=%i week=52: applies exact calendar age without deleting history', star => {
    const state = match(company(Array.from({ length: 52 }, (_, index) => index + 1)))
    const before = structuredClone(state)
    const result = getResearchOwnerView(state, 'owner', star, content)
    const weeks = content.historyWeeksByStar[star - 1]
    expect(result.windowWeeks).toBe(weeks)
    expect(result.history.map(row => row.round)).toEqual(Array.from({ length: weeks }, (_, index) => 53 - weeks + index))
    expect(ResearchOwnerViewSchema.safeParse(result).success).toBe(true)
    expect(state).toEqual(before)
    result.history[0].cashVnd = 999
    expect(state).toEqual(before)
  })

  it('ERROR research-window week=52: downgrade, unequip and re-equip do not erase the stored ledger', () => {
    const state = match(company([1, 40, 41, 48, 49, 52], 52))
    expect(getResearchOwnerView(state, 'owner', 3, content).history.map(row => row.round)).toEqual([1, 40, 41, 48, 49, 52])
    expect(getResearchOwnerView(state, 'owner', 2, content).history.map(row => row.round)).toEqual([41, 48, 49, 52])
    expect(getResearchOwnerView(state, 'owner', 1, content).history.map(row => row.round)).toEqual([49, 52])
    expect(getResearchOwnerView(state, 'owner', null, content)).toEqual({
      matchId: 'match', companyId: 'owner', throughRound: 52, windowWeeks: 0, history: [],
    })
    expect(getResearchOwnerView(state, 'owner', 3, content).history).toEqual(state.companies[0].history)
    expect(state.companies[0].history).toHaveLength(6)
  })

  it('ERROR research-window week=3: empty, short and sparse histories are not padded or counted as continuous', () => {
    expect(getResearchOwnerView(match(company([])), 'owner', 3, content).history).toEqual([])
    expect(getResearchOwnerView(match(company([1, 3])), 'owner', 3, content).history.map(row => row.round)).toEqual([1, 3])
    expect(getResearchOwnerView(match(company([1], 10)), 'owner', 1, content).history).toEqual([])
  })

  it('ERROR research-privacy week=4: opponent reports cannot affect the owner view or BI', () => {
    const state = match(company([1, 2, 3, 4]))
    const own = getResearchOwnerView(state, 'owner', 1, content)
    state.companies[1].history[0].cashVnd = max
    state.companies[1].history[0].sectors[0].revenueVnd = 12345
    expect(getResearchOwnerView(state, 'owner', 1, content)).toEqual(own)
    expect(diagnoseResearchHistory(getResearchOwnerView(state, 'owner', 1, content), 3)).toEqual(diagnoseResearchHistory(own, 3))
    expect(JSON.stringify(own)).not.toContain('opponent')
    expect(() => getResearchOwnerView(state, 'unknown', 3, content)).toThrow('Unknown research owner')
  })

  it.each([
    company([1, 1], 4), company([2, 1], 4), company([5], 4),
    { ...company([1], 4), history: [report(1, 'opponent')] },
  ])('ERROR research-privacy week=4: rejects duplicate, unordered, future or foreign stored rows %#', owner => {
    expect(() => getResearchOwnerView(match(owner), 'owner', 3, content)).toThrow()
  })

  it('ERROR research-boundary week=4: rejects mismatched match rounds, duplicate companies and private stored fields', () => {
    const state = match(company([1, 2, 3, 4]))
    state.companies[1].throughRound = 3
    expect(() => getResearchOwnerView(state, 'owner', 1, content)).toThrow()
    state.companies[1] = state.companies[0]
    expect(() => getResearchOwnerView(state, 'owner', 1, content)).toThrow()
    expect(() => getResearchOwnerView({ ...match(company([1])), seed: 7 } as ResearchMatchState, 'owner', 1, content)).toThrow()
  })
})

describe('BI evidence', () => {
  it('ERROR bi-summary week=4: totals flows but uses only the latest observed stock balances', () => {
    const own = view()
    const before = structuredClone(own)
    const result = diagnoseResearchHistory(own, 1)
    expect(result).toEqual({
      level: 1, observedWeeks: 4,
      summary: {
        packsSold: 40, revenueVnd: 800, contributionVnd: 100, wagesVnd: 160, profitVnd: -80,
        closing: { round: 4, cashVnd: 100, inventoryCostVnd: 200, receivablesVnd: 300, payablesVnd: 150 },
      },
      diagnoses: [], sectors: [],
    })
    expect(own).toEqual(before)
  })

  it('ERROR bi-warnings week=4: level two states observed losses and cash/payables comparison, not due dates or causality', () => {
    const result = diagnoseResearchHistory(view(), 2)
    expect(result.diagnoses).toEqual([
      { kind: 'NET_LOSS', round: 4, categoryId: null, observedVnd: -20, comparisonVnd: 0 },
      { kind: 'CASH_BELOW_PAYABLES', round: 4, categoryId: null, observedVnd: 100, comparisonVnd: 150 },
    ])
    expect(result.sectors).toEqual([])
    expect(result.summary).toEqual(diagnoseResearchHistory(view(), 1).summary)
  })

  it('ERROR bi-deeper-analysis week=4: adds sector attribution and wage/contribution evidence without inventing causes', () => {
    const result = diagnoseResearchHistory(view(), 3)
    expect(result.sectors).toEqual([
      { categoryId: 'new_sector', packsSold: 24, revenueVnd: 480, contributionVnd: 120 },
      { categoryId: 'old_sector', packsSold: 16, revenueVnd: 320, contributionVnd: -20 },
    ])
    expect(result.diagnoses).toEqual([
      ...diagnoseResearchHistory(view(), 2).diagnoses,
      { kind: 'NEGATIVE_SECTOR_CONTRIBUTION', round: 4, categoryId: 'old_sector', observedVnd: -5, comparisonVnd: 0 },
      { kind: 'WAGES_EXCEED_CONTRIBUTION', round: 4, categoryId: null, observedVnd: 40, comparisonVnd: 25 },
    ])
    const reordered = view()
    for (const row of reordered.history) row.sectors.reverse()
    expect(diagnoseResearchHistory(reordered, 3)).toEqual(result)
  })

  it('ERROR bi-evidence week=4: no warnings at equality, no stale loss warning, and no fake zero-demand diagnosis', () => {
    const own = view()
    Object.assign(own.history[3], { sectors: [], cashVnd: 150, payablesVnd: 150, wagesVnd: 0, profitVnd: 0 })
    expect(diagnoseResearchHistory(own, 3).diagnoses).toEqual([])
    Object.assign(own.history[3], { sectors: [{ categoryId: 'new_sector', packsSold: 1, revenueVnd: 40, contributionVnd: 40 }], wagesVnd: 40 })
    expect(diagnoseResearchHistory(own, 3).diagnoses).toEqual([])
    expect(diagnoseResearchHistory(view([1, 4]), 3).observedWeeks).toBe(2)
  })

  it.each(stars)('ERROR bi-empty stars=%i week=0: no fabricated pre-match history or diagnoses', star => {
    expect(diagnoseResearchHistory(view([], 52), star)).toEqual({
      level: star, observedWeeks: 0, summary: null, diagnoses: [], sectors: [],
    })
  })

  it('ERROR bi-scope week=52: inactive BI reveals no analysis and higher BI never expands the active DWH window', () => {
    expect(diagnoseResearchHistory(view(), null)).toEqual({ level: 0, observedWeeks: 4, summary: null, diagnoses: [], sectors: [] })
    const state = match(company([1, 40, 49, 52]))
    const own = getResearchOwnerView(state, 'owner', 1, content)
    const result = diagnoseResearchHistory(own, 3)
    expect(result.observedWeeks).toBe(2)
    expect(result.summary?.revenueVnd).toBe(400)
    const off = getResearchOwnerView(state, 'owner', null, content)
    expect(diagnoseResearchHistory(off, 3).summary).toBeNull()
  })

  it('ERROR bi-overflow week=2: accepts safe integer boundaries and exact signed cancellation', () => {
    const own = view([1, 2], 52)
    own.history = [emptySales(1, max), emptySales(2, -max)]
    own.history[1].cashVnd = max
    own.history[1].sectors = [{ categoryId: 'one', packsSold: max, revenueVnd: max, contributionVnd: -max }]
    expect(diagnoseResearchHistory(own, 3).summary).toEqual({
      packsSold: max, revenueVnd: max, contributionVnd: -max, wagesVnd: 0, profitVnd: 0,
      closing: { round: 2, cashVnd: max, inventoryCostVnd: 200, receivablesVnd: 300, payablesVnd: 150 },
    })
    own.history = [emptySales(1, max), emptySales(2, max), emptySales(3, -max)]
    own.throughRound = 3
    expect(diagnoseResearchHistory(own, 1).summary?.profitVnd).toBe(max)
  })

  it.each(['packsSold', 'revenueVnd', 'contributionVnd', 'wagesVnd', 'profitVnd'] as const)(
    'ERROR bi-overflow field=%s week=2: rejects unsafe totals across individually valid weekly reports', field => {
      const own = view([1, 2])
      own.history = [emptySales(1), emptySales(2)]
      if (field === 'wagesVnd' || field === 'profitVnd') {
        own.history[0][field] = max
        own.history[1][field] = 1
      } else {
        own.history[0].sectors = [{ categoryId: 'one', packsSold: 0, revenueVnd: 0, contributionVnd: 0, [field]: max }]
        own.history[1].sectors = [{ categoryId: 'one', packsSold: 0, revenueVnd: 0, contributionVnd: 0, [field]: 1 }]
      }
      expect(() => diagnoseResearchHistory(own, 3)).toThrow('Research arithmetic overflow')
    },
  )

  it('ERROR bi-overflow week=2: rejects negative underflow and a sector overflow concealed by another sector', () => {
    const own = view([1, 2])
    own.history = [emptySales(1, -max), emptySales(2, -1)]
    expect(() => diagnoseResearchHistory(own, 1)).toThrow('Research arithmetic overflow')
    own.history = [1, 2].map(round => ({
      ...emptySales(round),
      sectors: [
        { categoryId: 'one', packsSold: 0, revenueVnd: 0, contributionVnd: round === 1 ? max : 1 },
        { categoryId: 'two', packsSold: 0, revenueVnd: 0, contributionVnd: round === 1 ? -max : -1 },
      ],
    }))
    expect(diagnoseResearchHistory(own, 2).summary?.contributionVnd).toBe(0)
    expect(() => diagnoseResearchHistory(own, 3)).toThrow('Research arithmetic overflow')
  })
})

describe('Forecast prerequisites only', () => {
  it('ERROR forecast-prerequisites week=4: requires active DWH and four distinct observed weeks', () => {
    expect(checkForecastPrerequisites(view(), content)).toEqual({ eligible: true, observedWeeks: 4, requiredWeeks: 4, blockers: [] })
    expect(checkForecastPrerequisites(view([1, 2, 3]), content)).toEqual({
      eligible: false, observedWeeks: 3, requiredWeeks: 4, blockers: ['INSUFFICIENT_HISTORY'],
    })
    expect(checkForecastPrerequisites(view([], 0), content)).toEqual({
      eligible: false, observedWeeks: 0, requiredWeeks: 4, blockers: ['DWH_INACTIVE', 'INSUFFICIENT_HISTORY'],
    })
  })

  it('ERROR forecast-prerequisites week=52: sparse observations count only within the entitled window', () => {
    const state = match(company([1, 40, 49, 52]))
    expect(checkForecastPrerequisites(getResearchOwnerView(state, 'owner', 3, content), content).eligible).toBe(true)
    expect(checkForecastPrerequisites(getResearchOwnerView(state, 'owner', 1, content), content).observedWeeks).toBe(2)
    expect(checkForecastPrerequisites(getResearchOwnerView(state, 'owner', null, content), content).eligible).toBe(false)
  })
})

describe('shared trust boundaries', () => {
  it.each([
    { ...view(), history: [report(1), report(1)] },
    { ...view(), history: [report(5)] },
    { ...view(), history: [report(4, 'opponent')] },
    { ...view(), history: [{ ...report(4), privatePolicy: 1 }] },
    { ...view(), throughRound: 10, history: [report(1)] },
    { ...view(), windowWeeks: 0 },
    { ...view(), hiddenDemand: 999 },
  ])('ERROR research-boundary week=4: BI and Forecast reject forged scope, future or private data %#', own => {
    expect(() => diagnoseResearchHistory(own as ResearchOwnerView, 3)).toThrow()
    expect(() => checkForecastPrerequisites(own as ResearchOwnerView, content)).toThrow()
  })

  it.each([0, 4, 1.5, undefined])('ERROR research-boundary stars=%s week=1: active entitlements have no permissive default', star => {
    const invalid = star as TechOwnedProduct['stars']
    expect(() => collectOwnResearchReport(company([]), report(1), invalid)).toThrow()
    expect(() => getResearchOwnerView(match(company([1])), 'owner', invalid, content)).toThrow()
    expect(() => diagnoseResearchHistory(view([1]), invalid)).toThrow()
  })

  it('ERROR research-content week=4: validates supplied research content instead of inventing window or Forecast values', () => {
    const invalid = { historyWeeksByStar: [4, 12, 51], forecastMinHistoryWeeks: 3 } as unknown as ResearchContent
    expect(() => getResearchOwnerView(match(company([1])), 'owner', 1, invalid)).toThrow()
    expect(() => checkForecastPrerequisites(view(), invalid)).toThrow()
  })

  it('ERROR research-replay week=4: projections and prerequisites replay identically without mutating inputs', () => {
    const own = view()
    const before = structuredClone({ own, content })
    const first = { bi: diagnoseResearchHistory(own, 3), forecast: checkForecastPrerequisites(own, content) }
    const reloaded = JSON.parse(JSON.stringify(own)) as ResearchOwnerView
    expect({ bi: diagnoseResearchHistory(reloaded, 3), forecast: checkForecastPrerequisites(reloaded, content) }).toEqual(first)
    expect({ own, content }).toEqual(before)
    first.bi.summary!.closing.cashVnd = 999
    first.bi.sectors[0].packsSold = 999
    expect({ own, content }).toEqual(before)
  })
})
