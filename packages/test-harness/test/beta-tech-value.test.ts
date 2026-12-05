import { describe, expect, it } from 'vitest'
import type { BetaRow } from '../src/experiments/beta-common.ts'
import { summary } from '../src/experiments/beta-tech-value.ts'

function pair(seed: number, deltas: number[] = [], options: {
  seat?: string; shift?: number; baseline?: number; investment?: number; fee?: number
} = {}): BetaRow[] {
  return ['none', 'tech'].flatMap(arm => Array.from({ length: 52 }, (_, index): BetaRow => {
    const bought = arm === 'tech'
    return {
      arm, seed, week: index + 1, sampleSeat: options.seat ?? 'seat-a', companyId: 'player', profile: 'PLAYER',
      regionId: 'urban', categoryId: 'C01', priceIndexBps: 10000, gtPacksSold: 0,
      revenueVnd: 1000, profitVnd: (options.baseline ?? 100) + (bought ? deltas[index] ?? 0 : 0),
      cashVnd: bought ? 4000 : 5000, marginBps: '', fillBps: '', fillWeightPacks: 0, bankrupt: 0, unpaidWages: 0,
      techInvestmentVnd: bought && index === 0 ? options.investment ?? 100 : 0,
      techFeesVnd: bought ? options.fee ?? 0 : 0, ownedTech: Number(bought), equippedTech: Number(bought),
      marketplaceRevenueVnd: '', d2cRevenueVnd: '', ownedStoreRevenueVnd: '', finalRank: '', stateHash: 'synthetic',
      ...(options.shift === undefined ? {} : { profileShift: options.shift }),
    }
  }))
}

const seatLine = (rows: BetaRow[], seat = 'seat-a') => summary(rows).split('\n').find(line => line.startsWith(`${seat} |`))!
const cells = (rows: BetaRow[], seat = 'seat-a') => {
  const lines = summary(rows).split('\n')
  return Object.fromEntries(lines[1].split(' | ').map((header, index) => [header, seatLine(rows, seat).split(' | ')[index]]))
}
function paybackPair(seed: number, elapsed: number | null): BetaRow[] {
  return pair(seed, elapsed === null ? [] : [...Array<number>(elapsed).fill(0), 100])
}
function noPurchase(seed: number): BetaRow[] {
  return pair(seed).map(row => ({ ...row, techInvestmentVnd: 0, ownedTech: 0, equippedTech: 0 }))
}

describe('T346 paired technology measurements (tiny synthetic saved rows only)', () => {
  it('ERROR beta-tech-wins seed=1..3 week=1..52: strict annual profit wins retain ties and pool paired observations in ALL', () => {
    const rows = [...pair(1, [1]), ...pair(2), ...pair(3, [-1]),
      ...pair(1, [], { seat: 'seat-b' }), ...pair(2, [], { seat: 'seat-b' }), ...pair(3, [], { seat: 'seat-b' })]
    expect(seatLine(rows)).toContain(' | 1/3 | 0.3333 | [0.0615, 0.7923] | 1 | 0/3 | n/a | 3')
    expect(seatLine(rows, 'seat-b')).toContain(' | 0/3 | 0.0000 | [0.0000, 0.5615] | 3 | 0/3 | n/a | 3')
    expect(cells(rows, 'ALL')).toMatchObject({ 'profit wins n/N': '1/6', 'profit ties': '4', 'profit win share': '0.1667' })
    expect(summary(rows)).toContain('strict total 52-week paired P&L delta > 0; ties stay in N')
    expect(summary(rows)).toContain('not independent seeds')
    expect(summary(rows)).toContain('not the B-2 tier-1 <=6-week gate')
    expect(summary(rows)).toContain('cannot attribute individual family tier-1 ROI')
  })

  it('ERROR beta-tech1-isolation seed=1..2 week=1..52: tier-1 payback uses its own paired arm, never whole-plan returns or spend', () => {
    const tier1 = [...pair(1, [50, 50]), ...pair(2, [0, 100])].filter(row => row.arm === 'tech')
      .map(row => ({ ...row, arm: 'tech1' }))
    const rows = [...pair(1), ...pair(2), ...tier1]
    const lines = summary(rows).split('\n')
    const start = lines.findIndex(line => line.startsWith('Isolated tier-1 trial:'))
    const header = lines[start + 1].split(' | '), values = lines[start + 2].split(' | ')
    const isolated = Object.fromEntries(header.map((key, index) => [key, values[index]]))
    expect(cells(rows)).toMatchObject({ 'paid back n/N': '0/2', 'median whole-plan payback elapsed weeks': 'n/a', 'profit ties': '2' })
    expect(isolated).toMatchObject({ 'paid back n/N': '2/2', 'median tier-1 payback elapsed weeks': '1.0000',
      'total tech spend VND': '200', 'profit wins n/N': '2/2', 'censored n': '0' })
    expect(summary(rows)).toContain('without tier-2 ERP or upgrade spend')
    expect(() => summary(rows.filter(row => row.arm !== 'tech1' || row.seed !== 2))).toThrow(/ERROR beta-missing-pair/)
  })

  it('ERROR beta-tech-legacy seed=1 week=1..52: legacy holding-arm fixtures retain the same numeric summary', () => {
    const rows = pair(1, [100])
    const legacy = rows.map(row => ({ ...row, arm: row.arm === 'tech' ? 'buy-tech' : 'no-tech' }))
    expect(seatLine(legacy)).toBe(seatLine(rows))
    expect(summary(legacy)).toContain('legacy holding fixture')
    expect(summary(legacy)).toContain('without using unlocked controls')
    expect(() => summary([...rows, ...legacy])).toThrow(/ERROR beta-tech-arm/)
  })

  it('ERROR beta-tech-order seed=1..2 week=1..52: shuffled rows preserve week-aligned paybacks and all summary values', () => {
    const rows = [...pair(1, [40, 40, 20]), ...pair(2, [20, 80])]
    const shuffled = [...rows.filter((_, index) => index % 2).reverse(), ...rows.filter((_, index) => index % 2 === 0).reverse()]
    expect(summary(shuffled)).toBe(summary(rows))
    expect(seatLine(shuffled)).toContain(' | 2/2 | 1.5000 | 0')
  })

  it('ERROR beta-tech-grouping seed=1 week=1..52: pairs profile shifts as well as seat and seed', () => {
    const rows = [...pair(1, [100], { shift: 0, baseline: 100 }), ...pair(1, [-100], { shift: 1, baseline: 500 })]
    expect(seatLine(rows)).toContain(' | 1/2 | 0.5000 | [0.0945, 0.9055] | 0 | 1/2 | n/a | 1')
    expect(() => summary(rows.filter(row => row.arm !== 'none' || row.profileShift !== 1)))
      .toThrow(/ERROR beta-missing-pair.*seed=1.*week=1\.\.52/)
  })

  it('ERROR beta-tech-missing seed=1 week=1..52: rejects missing arms, missing weeks, duplicates and nonplayer-only input', () => {
    const rows = pair(1)
    for (const arm of ['tech', 'none']) {
      expect(() => summary(rows.filter(row => row.arm === arm))).toThrow(/ERROR beta-missing-pair.*seed=1.*week=1\.\.52/)
    }
    expect(() => summary(rows.slice(1))).toThrow(/ERROR beta-incomplete seed=1 week=1\.\.52/)
    expect(() => summary([...rows, rows[0]])).toThrow(/ERROR beta-incomplete/)
    expect(() => summary(rows.map(row => row.arm === 'tech' && row.week === 2 ? { ...row, week: 1 } : row)))
      .toThrow(/ERROR beta-incomplete seed=1 week=1\.\.52/)
    expect(() => summary([])).toThrow(/ERROR beta-empty/)
    expect(() => summary(rows.map(row => ({ ...row, profile: 'BALANCED' })))).toThrow(/ERROR beta-empty/)
  })

  it.each([0, 53, 2.5, NaN, Infinity])('ERROR beta-tech-week-match seed=1 week=%s: rejects invalid week sets in one or both arms', week => {
    const rows = pair(1)
    expect(() => summary(rows.map(row => row.arm === 'none' && row.week === 2 ? { ...row, week } : row)))
      .toThrow(/ERROR beta-tech-weeks seed=1 week=1\.\.52/)
    expect(() => summary(rows.map(row => row.week === 2 ? { ...row, week } : row)))
      .toThrow(/ERROR beta-tech-weeks seed=1 week=1\.\.52/)
  })

  it('ERROR beta-tech-no-purchase seed=1..3 week=1..52: cash-constrained no-purchase cases censor, never falsely repay or throw', () => {
    const rows = [...noPurchase(1), ...paybackPair(2, 2), ...noPurchase(3)]
    expect(cells(rows)).toMatchObject({ 'paid back n/N': '1/3', 'median whole-plan payback elapsed weeks': 'n/a',
      'censored n': '2', 'no purchase n': '2', 'median tech spend VND': '0.0000', 'total tech spend VND': '100' })
    expect(cells(noPurchase(1))).toMatchObject({ 'paid back n/N': '0/1', 'no purchase n': '1', 'total tech spend VND': '0' })
    expect(cells(pair(1, [100], { investment: 0 }))).toMatchObject({ 'paid back n/N': '0/1', 'no purchase n': '1' })
  })

  it('ERROR beta-tech-purchase seed=1 week=1: ownership/capex is authoritative, equipment is not needed to count an acquisition', () => {
    expect(cells(pair(1, [100]).map(row => ({ ...row, equippedTech: 0 }))))
      .toMatchObject({ 'paid back n/N': '1/1', 'no purchase n': '0' })
    expect(() => summary(pair(1).map(row => ({ ...row, ownedTech: 0, equippedTech: 0 })))).toThrow(/ERROR beta-tech-no-purchase/)
    expect(() => summary(pair(1).map(row => row.arm === 'tech' ? { ...row, equippedTech: 2 } : row))).toThrow(/ERROR beta-tech-purchase-state/)
  })

  it('ERROR beta-tech-capex-fees seed=1 week=1..3: actual acquisition plus fees is spend, capex stays outside P&L and fees count once', () => {
    // Each paired profit delta is already net of the recorded 10 VND weekly fee.
    const rows = pair(1, [40, 40, 45], { investment: 125, fee: 10 })
    expect(seatLine(rows)).toContain('125.0000 | -1000.0000 | 125.0000 | 520.0000')
    expect(cells(rows)).toMatchObject({ 'paid back n/N': '1/1', 'median whole-plan payback elapsed weeks': '2.0000',
      'median tech spend VND': '645.0000', 'total tech spend VND': '645' })
    expect(summary(rows)).toContain('Fees are already in P&L, never subtracted twice')
    const moreCapital = rows.map(row => row.arm === 'tech' && row.week === 2 ? { ...row, techInvestmentVnd: 1 } : row)
    expect(seatLine(moreCapital)).toContain('126.0000 | 520.0000')
    expect(seatLine(moreCapital)).toContain(' | 0/1 | n/a | 1')
    expect(cells([...rows, ...pair(1, [], { seat: 'seat-b', fee: 1 })], 'ALL')['total tech spend VND']).toBe('797')
  })

  it('ERROR beta-tech-whole-plan seed=1 week=1..3: subsequent investment including ERP tier 2 delays whole-plan payback', () => {
    const rows = pair(1, [50, 50, 100]).map(row => row.arm === 'tech' && row.week === 2
      ? { ...row, techInvestmentVnd: 100, ownedTech: 2, equippedTech: 2 } : row)
    expect(cells(rows)).toMatchObject({ 'median acquisition VND': '200.0000', 'median whole-plan payback elapsed weeks': '2.0000' })
    expect(summary(rows)).toContain('including ERP tier 2 and upgrades')
  })

  it('ERROR beta-tech-delayed seed=1 week=4..5: excludes pre-acquisition profit and starts elapsed time at the actual acquisition', () => {
    const rows = pair(1, [1000, 1000, 1000, 40, 60]).map(row => row.arm !== 'tech' ? row : ({ ...row,
      techInvestmentVnd: row.week === 4 ? 100 : 0, ownedTech: Number(row.week >= 4), equippedTech: Number(row.week >= 4) }))
    expect(cells(rows)['median whole-plan payback elapsed weeks']).toBe('1.0000')
  })

  it.each([0, 1, 51])('ERROR beta-tech-elapsed elapsed=%i seed=1 week=1..52: acquisition week is elapsed zero, equality repays', elapsed => {
    expect(seatLine(paybackPair(1, elapsed))).toContain(` | 1/1 | ${elapsed.toFixed(4)} | 0`)
  })

  it('ERROR beta-tech-first-crossing seed=1 week=1..52: retains first crossing even if later profit/capex reverses it', () => {
    const rows = pair(1, [100, -200]).map(row => row.arm === 'tech' && row.week === 2 ? { ...row, techInvestmentVnd: 200 } : row)
    expect(seatLine(rows)).toContain(' | 1/1 | 0.0000 | 0')
  })

  it.each([
    { elapsed: [null], median: 'n/a', paid: 0 },
    { elapsed: [null, null], median: 'n/a', paid: 0 },
    { elapsed: [0, null], median: 'n/a', paid: 1 },
    { elapsed: [0, 2, null], median: '2.0000', paid: 2 },
    { elapsed: [0, 2, null, null], median: 'n/a', paid: 2 },
    { elapsed: [0, 2, 4, null], median: '3.0000', paid: 3 },
    { elapsed: [0, 2, 4, 6], median: '3.0000', paid: 4 },
  ])('ERROR beta-tech-censored seed=1..4 week=52: full-cohort median $elapsed is $median', ({ elapsed, median, paid }) => {
    const rows = elapsed.flatMap((value, index) => paybackPair(index + 1, value))
    expect(seatLine(rows)).toContain(` | ${paid}/${elapsed.length} | ${median} | ${elapsed.length - paid}`)
    expect(cells(rows, 'ALL')['median whole-plan payback elapsed weeks']).toBe(median)
  })

  it('ERROR beta-tech-v2 seed=1..2 week=52: reports paired canonical score, v2 parts and rank rather than v1 parts or unpaired levels', () => {
    const rows = [1, 2].flatMap(seed => pair(seed)).map(row => row.week !== 52 ? row : ({ ...row,
      scoreBps: row.arm === 'tech' ? 7000 + row.seed * 100 : 6500,
      v2ProfitScoreBps: row.arm === 'tech' ? 3000 + row.seed * 100 : 2500,
      v2SeatShareScoreBps: 2000, v2CapitalScoreBps: 1000, v2ResilienceScoreBps: 1000,
      equityScoreBps: 9999, profitScoreBps: 9999, marketShareScoreBps: 9999, resilienceScoreBps: 9999,
      finalRank: row.arm === 'tech' ? row.seed : 3,
    }))
    for (const seat of ['seat-a', 'ALL']) expect(cells(rows, seat)).toMatchObject({
      'median v2 score delta bps': '650.0000', 'median rank delta': '-1.5000', 'median v2 profit vs par delta bps': '650.0000',
      'median v2 seat share delta bps': '0.0000', 'median v2 capital delta bps': '0.0000', 'median v2 resilience delta bps': '0.0000',
    })
    const missing = rows.map(row => row.arm === 'tech' && row.seed === 2 ? { ...row, scoreBps: undefined } : row)
    expect(cells(missing)['median v2 score delta bps']).toBe('n/a')
    expect(cells(missing)['median rank delta']).toBe('-1.5000')
    expect(cells(pair(1))['median rank delta']).toBe('n/a')
    expect(cells(rows.map(row => ({ ...row, v2CapitalScoreBps: undefined })))['median v2 score delta bps']).toBe('n/a')
    const highScore = rows.map(row => row.week === 52 ? { ...row, scoreBps: row.arm === 'tech' ? 20_000 : 12_000 } : row)
    expect(cells(highScore)['median v2 score delta bps']).toBe('8000.0000')
    expect(() => summary(rows.map(row => ({ ...row, scoreBps: 20_001 })))).toThrow()
    expect(() => summary(rows.map(row => ({ ...row, scoreBps: NaN })))).toThrow()
    expect(() => summary(rows.map(row => ({ ...row, finalRank: 0 })))).toThrow()
  })

  it.each(['profitVnd', 'cashVnd', 'techInvestmentVnd', 'techFeesVnd'] as const)(
    'ERROR beta-tech-money-%s seed=1 week=1: rejects fractional/unsafe money rather than rounding', field => {
      for (const value of [0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
        expect(() => summary(pair(1).map((row, index) => index === 0 ? { ...row, [field]: value } : row))).toThrow()
      }
    })

  it('ERROR beta-tech-overflow seed=1 week=1..52: rejects overflow in annual totals, paired deltas and spend', () => {
    expect(() => summary(pair(1).map(row => ({ ...row, profitVnd: Number.MAX_SAFE_INTEGER })))).toThrow()
    const extreme = pair(1, [], { baseline: 0 }).map(row => ({ ...row,
      profitVnd: row.week === 1 ? (row.arm === 'tech' ? Number.MAX_SAFE_INTEGER : -1) : 0 }))
    expect(() => summary(extreme)).toThrow()
    expect(() => summary(pair(1, [], { investment: Number.MAX_SAFE_INTEGER, fee: 1 }))).toThrow()
    expect(() => summary(pair(1).map(row => ({ ...row, techFeesVnd: -1 })))).toThrow()
  })
})
