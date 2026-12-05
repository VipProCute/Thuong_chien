import { describe, expect, it } from 'vitest'
import type { BetaRow } from '../src/experiments/beta-common.ts'
import { summary } from '../src/experiments/beta-tech-value.ts'

function pair(seed: number, deltas: number[] = [], options: {
  seat?: string; shift?: number; baseline?: number; investment?: number; fee?: number
} = {}): BetaRow[] {
  return ['no-tech', 'buy-tech'].flatMap(arm => Array.from({ length: 52 }, (_, index): BetaRow => {
    const bought = arm === 'buy-tech'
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

function paybackPair(seed: number, elapsed: number | null): BetaRow[] {
  return pair(seed, elapsed === null ? [] : [...Array<number>(elapsed).fill(0), 100])
}

describe('T342 paired technology measurements (synthetic saved rows only)', () => {
  it('ERROR beta-tech-wins seed=1..3 week=1..52: strict profit wins retain ties in denominator and report per-seat Wilson CI', () => {
    const rows = [...pair(1, [1]), ...pair(2), ...pair(3, [-1]),
      ...pair(1, [], { seat: 'seat-b' }), ...pair(2, [], { seat: 'seat-b' }), ...pair(3, [], { seat: 'seat-b' })]
    expect(seatLine(rows)).toContain(' | 1/3 | 0.3333 | [0.0615, 0.7923] | 1 | 0/3 | n/a | 3')
    expect(seatLine(rows, 'seat-b')).toContain(' | 0/3 | 0.0000 | [0.0000, 0.5615] | 3 | 0/3 | n/a | 3')
    expect(summary(rows)).toContain('strict total 52-week paired P&L delta > 0; ties stay in N')
    expect(summary(rows)).toContain('without using unlocked controls')
    expect(summary(rows)).toContain('full B-2 acceptance')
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
    expect(() => summary(rows.filter(row => row.arm !== 'no-tech' || row.profileShift !== 1)))
      .toThrow(/ERROR beta-missing-pair.*seed=1.*week=1\.\.52/)
  })

  it('ERROR beta-tech-missing seed=1 week=1..52: rejects missing arms, missing weeks and duplicate weeks', () => {
    const rows = pair(1)
    for (const arm of ['buy-tech', 'no-tech']) {
      expect(() => summary(rows.filter(row => row.arm === arm))).toThrow(/ERROR beta-missing-pair.*seed=1.*week=1\.\.52/)
    }
    expect(() => summary(rows.slice(1))).toThrow(/ERROR beta-incomplete seed=1 week=1\.\.52/)
    expect(() => summary(rows.map(row => row.arm === 'buy-tech' && row.week === 2 ? { ...row, week: 1 } : row)))
      .toThrow(/ERROR beta-incomplete seed=1 week=1\.\.52/)
  })

  it('ERROR beta-tech-week-match seed=1 week=1..52: rejects mismatched or noninteger week sets', () => {
    const rows = pair(1)
    expect(() => summary(rows.map(row => row.arm === 'no-tech' && row.week === 2 ? { ...row, week: 2.5 } : row)))
      .toThrow(/ERROR beta-tech-weeks seed=1 week=1\.\.52/)
    expect(() => summary(rows.map(row => row.week === 2 ? { ...row, week: 2.5 } : row)))
      .toThrow(/ERROR beta-tech-weeks seed=1 week=1\.\.52/)
  })

  it.each(['techInvestmentVnd', 'ownedTech', 'equippedTech'] as const)(
    'ERROR beta-tech-actual-%s seed=1 week=1: requires recorded purchase, ownership and equipment together', field => {
      expect(() => summary(pair(1).map(row => ({ ...row, [field]: 0 }))))
        .toThrow(/ERROR beta-tech-no-purchase seed=1 week=1/)
    })

  it('ERROR beta-tech-capex-fees seed=1 week=1..3: acquisition is actual capex and recurring fees stay in P&L exactly once', () => {
    // Each paired profit delta is already net of the recorded 10 VND weekly fee.
    const rows = pair(1, [40, 40, 45], { investment: 125, fee: 10 })
    expect(seatLine(rows)).toContain('125.0000 | -1000.0000 | 125.0000 | 520.0000')
    expect(seatLine(rows)).toContain(' | 1/1 | 2.0000 | 0')
    expect(summary(rows)).toContain('Fees are already in P&L, never subtracted twice')
    const moreCapital = rows.map(row => row.arm === 'buy-tech' && row.week === 2 ? { ...row, techInvestmentVnd: 1 } : row)
    expect(seatLine(moreCapital)).toContain('126.0000 | 520.0000')
    expect(seatLine(moreCapital)).toContain(' | 0/1 | n/a | 1')
  })

  it.each([0, 1, 51])('ERROR beta-tech-elapsed elapsed=%i seed=1 week=1..52: purchase week is elapsed zero, equality repays', elapsed => {
    expect(seatLine(paybackPair(1, elapsed))).toContain(` | 1/1 | ${elapsed.toFixed(4)} | 0`)
  })

  it('ERROR beta-tech-first-crossing seed=1 week=1..52: records first payback even if later paired profit falls', () => {
    expect(seatLine(pair(1, [100, -200]))).toContain(' | 1/1 | 0.0000 | 0')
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
  })
})
