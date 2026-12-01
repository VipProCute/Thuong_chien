import { createHash } from 'node:crypto'
import { loadContent } from '@tc/content'
import { SignedMoneyVndSchema, type Content } from '@tc/contracts'
import { median, type Experiment, type Row } from '../experiment.ts'
import { playerCommands, runMatch, type MatchResult } from '../match.ts'
import { prices, covers, seats, plans } from './g2-balance.ts'
export { plans } from './g2-balance.ts'

export const profiles = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'] as const
export type Profile = typeof profiles[number]
type Seat = ReturnType<typeof seats>[number]
type NpcObservation = { profile: Profile; seat: string; win: number; bankrupt: boolean; prices: number[]; covers: number[] }
type Outcome = { profit: number; margin: number; win: number; npcs: NpcObservation[] }
export type SeatMeasurement = { seat: string; sensibleWinRate: number; bestWinRate: number; profit: number;
  bestPlan: string; bestMargin: number; npcs: NpcObservation[] }
export type Strength = { sensibleWinRate: number; bestWinRate: number; maxMedianNetMargin: number;
  npcs: Record<Profile, { winRate: number; bankruptcyShare: number; priceIndex: number; cover: number; seats: Record<string, number> }> }

const policy = (price: number, cover: number): NonNullable<NonNullable<Experiment['arms'][number]['player']>['policy']> =>
  (state, content, previous) => [
    ...(state.round === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: price * 100 }] : []),
    ...playerCommands(state, content, previous, cover),
  ]

export function outcome(match: MatchResult, diagnostics = true): Outcome {
  const accounts = ['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance']
  const totals = match.states[0].companies.map(company => {
    const entries = match.ledger.filter(entry => entry.companyId === company.id).flatMap(entry => entry.lines)
    const profit = entries.filter(line => accounts.includes(line.account)).reduce((sum, line) => SignedMoneyVndSchema.parse(sum + line.credit - line.debit), 0)
    const revenue = entries.filter(line => line.account === 'revenue').reduce((sum, line) => SignedMoneyVndSchema.parse(sum + line.credit - line.debit), 0)
    return { company, profit, revenue }
  })
  const best = Math.max(...totals.map(row => row.profit)), winners = totals.filter(row => row.profit === best).length
  const player = totals.find(row => row.company.profile === 'PLAYER')!
  return { profit: player.profit, margin: player.revenue > 0 ? player.profit / player.revenue : Infinity,
    win: player.profit === best ? 1 / winners : 0,
    npcs: (diagnostics ? totals.filter(row => row.company.profile !== 'PLAYER') : []).map(({ company, profit }) => {
      const states = match.states.slice(1)
      return { profile: company.profile as Profile, seat: `${company.regionId}-${company.categoryId}`,
        win: profit === best ? 1 / winners : 0,
        bankrupt: states.some(state => state.companies.find(row => row.id === company.id)!.cash < 0
          || state.payables.some(row => row.companyId === company.id && row.supplierId === 'wages' && row.outstandingVnd > 0)),
        prices: states.map(state => state.companies.find(row => row.id === company.id)!.policies.priceIndexBps / 100),
        // Realised warehouse + incoming cover, not an unobservable candidate-grid label.
        covers: states.map(state => {
          const sold = state.recentSales.filter(row => row.supplierCompanyId === company.id).reduce((sum, row) => sum + row.qty, 0)
          const stock = state.inventoryLots.filter(row => row.location.kind === 'WAREHOUSE' && row.location.companyId === company.id)
            .reduce((sum, row) => sum + row.qty, 0)
          const pending = state.purchaseOrders.filter(row => row.companyId === company.id).reduce((sum, row) => sum + row.qty, 0)
          return (stock + pending) * 7 / Math.max(1, sold)
        }),
      }
    }),
  }
}

export function eventsOff(content: Content): Content {
  return { ...content, seasons: [], events: [], scenarioStarts: [] }
}

export function measureSeat(content: Content, seat: Seat, seeds: number[], rows?: Row[]): SeatMeasurement {
  content = eventsOff(content)
  const grouped = new Map<string, Row[]>()
  for (const row of rows ?? []) if (row.profile === 'PLAYER' && row.arm.startsWith(`${seat.id}-p`)) {
    const key = `${row.arm}:${row.seed}`
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(row)
  }
  const run = (price: number, cover: number) => seeds.map(seed => outcome(runMatch({ seed, weeks: 12, content,
    model: 'logit-v2', npc: 'utility-v1', player: { ...seat, policy: policy(price, cover) } })))
  let defaults: Outcome[] | undefined
  const plans = prices.flatMap(price => covers.map(cover => {
    const arm = `${seat.id}-p${price}-c${cover}`
    let outcomes: Outcome[] | undefined
    const totals = rows ? seeds.map(seed => {
      const selected = grouped.get(`${arm}:${seed}`) ?? []
      if (selected.length !== 12) throw new Error(`ERROR npc-strength-missing-${arm} seed=${seed} week=1..12`)
      const profit = selected.reduce((sum, row) => SignedMoneyVndSchema.parse(sum + Number(row.profitVnd)), 0)
      const revenue = selected.reduce((sum, row) => SignedMoneyVndSchema.parse(sum + Number(row.revenueVnd)), 0)
      return { profit, margin: revenue > 0 ? profit / revenue : Infinity }
    }) : (outcomes = run(price, cover))
    if (price === 100 && cover === 14) defaults = outcomes
    return { price, cover, profit: median(totals.map(row => row.profit)), margin: median(totals.map(row => row.margin)), outcomes }
  }))
  // G2 ranks plans by median twelve-week profit; fixed grid order breaks exact ties.
  const best = plans.reduce((best, plan) => plan.profit > best.profit ? plan : best)
  defaults ??= run(100, 14)
  const bestOutcomes = best.outcomes ?? (best.price === 100 && best.cover === 14 ? defaults : run(best.price, best.cover))
  return { seat: seat.id, sensibleWinRate: defaults.reduce((sum, row) => sum + row.win, 0) / seeds.length,
    bestWinRate: bestOutcomes.reduce((sum, row) => sum + row.win, 0) / seeds.length,
    profit: median(defaults.map(row => row.profit)), bestPlan: `${best.price}/${best.cover}`,
    bestMargin: Math.max(...plans.map(plan => plan.margin)), npcs: defaults.flatMap(row => row.npcs) }
}

export type PlanMeasurement = { price: number; cover: number; profit: number; margin: number; winRate: number; npcs: NpcObservation[] }

// Content is already events-off in each worker; only the sensible plan contributes NPC diagnostics.
export function measurePlan(content: Content, seat: Seat, seeds: number[], price: number, cover: number): PlanMeasurement {
  if (!prices.includes(price) || !covers.includes(cover) || !seeds.length) throw new Error('ERROR npc-strength: invalid plan or empty seeds')
  const outcomes = seeds.map(seed => outcome(runMatch({ seed, weeks: 12, content,
    model: 'logit-v2', npc: 'utility-v1', player: { ...seat, policy: policy(price, cover) } }), price === 100 && cover === 14))
  return { price, cover, profit: median(outcomes.map(row => row.profit)), margin: median(outcomes.map(row => row.margin)),
    winRate: outcomes.reduce((sum, row) => sum + row.win, 0) / seeds.length, npcs: outcomes.flatMap(row => row.npcs) }
}

export function combinePlans(seat: string, plans: PlanMeasurement[]): SeatMeasurement {
  const sensible = plans.find(plan => plan.price === 100 && plan.cover === 14)
  if (!sensible || plans.length !== prices.length * covers.length) throw new Error('ERROR npc-strength: incomplete plan grid')
  const best = plans.reduce((best, plan) => plan.profit > best.profit ? plan : best)
  return { seat, sensibleWinRate: sensible.winRate, bestWinRate: best.winRate, profit: sensible.profit,
    bestPlan: `${best.price}/${best.cover}`, bestMargin: Math.max(...plans.map(plan => plan.margin)), npcs: sensible.npcs }
}

export function aggregate(measurements: SeatMeasurement[]): Strength {
  if (!measurements.length) throw new Error('ERROR npc-strength: no seats')
  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  return { sensibleWinRate: average(measurements.map(row => row.sensibleWinRate)),
    bestWinRate: average(measurements.map(row => row.bestWinRate)),
    maxMedianNetMargin: Math.max(...measurements.map(row => row.bestMargin)),
    npcs: Object.fromEntries(profiles.map(profile => {
      const rows = measurements.flatMap(row => row.npcs).filter(row => row.profile === profile)
      return [profile, { winRate: average(rows.map(row => row.win)), bankruptcyShare: average(rows.map(row => Number(row.bankrupt))),
        priceIndex: median(rows.flatMap(row => row.prices)), cover: median(rows.flatMap(row => row.covers)),
        seats: Object.fromEntries([...new Set(rows.map(row => row.seat))].sort().map(seat => [seat, rows.filter(row => row.seat === seat).length / rows.length])),
      }]
    })) as Strength['npcs'] }
}

export function energy(result: Strength): number {
  const distance = (value: number, low: number, high: number) => Math.max(low - value, 0, value - high) ** 2
  let value = distance(result.sensibleWinRate, 0.2, 0.4) + distance(result.bestWinRate, 0, 0.6)
    + distance(result.maxMedianNetMargin, -Infinity, 0.25)
  for (const profile of profiles) {
    value += distance(result.npcs[profile].winRate, 0.15, 0.4) + distance(result.npcs[profile].bankruptcyShare, 0, 0.02)
  }
  for (let i = 0; i < profiles.length; i++) for (let j = i + 1; j < profiles.length; j++) {
    const a = result.npcs[profiles[i]], b = result.npcs[profiles[j]]
    if (Math.abs(a.priceIndex - b.priceIndex) <= 1 && Math.abs(a.cover - b.cover) <= 1) value += 0.01
  }
  return value
}

export function report(measurements: SeatMeasurement[], seeds: number[]) {
  const result = aggregate(measurements)
  const checks = [result.sensibleWinRate >= 0.2 && result.sensibleWinRate <= 0.4, result.bestWinRate <= 0.6,
    ...profiles.map(profile => result.npcs[profile].winRate >= 0.15 && result.npcs[profile].winRate <= 0.4),
    ...profiles.map(profile => result.npcs[profile].bankruptcyShare <= 0.02), result.maxMedianNetMargin <= 0.25]
  const pct = (value: number) => `${(value * 100).toFixed(2)}%`
  const labels = [`sensible 100/14 wins=${pct(result.sensibleWinRate)} (20–40%)`,
    `best G2-grid plan wins=${pct(result.bestWinRate)} (<=60%)`,
    ...profiles.map(profile => `${profile} wins=${pct(result.npcs[profile].winRate)} (15–40%)`),
    ...profiles.map(profile => `${profile} bankrupt=${pct(result.npcs[profile].bankruptcyShare)} (<=2%)`),
    `maximum median net margin=${pct(result.maxMedianNetMargin)} (<=25%)`]
  return { result, checks, text: [`NPC strength utility-v1, logit-v2, events off, seeds=${seeds.join(',')}; energy=${energy(result).toFixed(8)}`,
    ...checks.map((pass, i) => `${pass ? 'PASS' : 'FAIL'} ${labels[i]}`),
    'Seat | sensible wins | best wins | best price/cover | median 12-week profit VND',
    ...measurements.map(row => `${row.seat} | ${pct(row.sensibleWinRate)} | ${pct(row.bestWinRate)} | ${row.bestPlan} | ${row.profit}`),
    ...profiles.map(profile => { const row = result.npcs[profile]
      return `${profile}: median price=${row.priceIndex.toFixed(2)}%, realised cover=${row.cover.toFixed(2)} days; setup ${Object.entries(row.seats).map(([seat, share]) => `${seat}=${pct(share)}`).join(', ')}`
    }),
  ].join('\n') }
}

export function evaluateStrength(content: Content, seeds: number[], rows?: Row[]) {
  const result = report(seats(content).map(seat => measureSeat(content, seat, seeds, rows)), seeds)
  const fingerprint = createHash('sha256').update(JSON.stringify(eventsOff(content))).digest('hex')
  return { ...result, text: `Events-off content SHA256=${fingerprint}\n${result.text}` }
}

export function summary(rows: Row[]): string {
  return evaluateStrength(loadContent('an-phu-m1'), [...new Set(rows.map(row => row.seed))].sort((a, b) => a - b), rows).text
}

const experiment: Experiment = {
  name: 'npc-strength', seeds: Array.from({ length: 50 }, (_, index) => index + 1), weeks: 12, plans,
  arms: seats(loadContent('an-phu-m1')).flatMap(seat => prices.flatMap(price => covers.map(cover => ({
    id: `${seat.id}-p${price}-c${cover}`, content: eventsOff, model: 'logit-v2', npc: 'utility-v1', player: { ...seat },
    planId: 'cover-price', params: { priceIndexBps: price * 100, coverDays: cover },
  })))), summary,
}
export default experiment
