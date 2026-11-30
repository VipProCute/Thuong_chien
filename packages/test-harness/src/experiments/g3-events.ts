import { ContentSchema, type Content } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { eventSchedule, marketModels, modifiersFor, newsFor, type ScheduledEvent } from '@tc/sim-core'
import { median, type Experiment, type Row } from '../experiment.ts'
import { matchConfig, playerCommands, runMatch, type PlayerOptions } from '../match.ts'
import { plans, seats } from './g2-balance.ts'
export { plans } from './g2-balance.ts'

export const defaultPlayer = (seat: { regionId: string; categoryId: string }): PlayerOptions => ({
  ...seat, policy: (state, content, previous) => [
    ...(state.round === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }] : []),
    ...playerCommands(state, content, previous, 14),
  ],
})

export function withoutEvent(content: Content, eventId: string): Content {
  return ContentSchema.parse({ ...content, events: content.events?.map(event => event.id !== eventId ? event : {
    ...event, phases: event.phases.map(phase => ({ ...phase, effects: phase.effects.map(effect => ({ ...effect, bps: 10_000 })) })),
  }) })
}

// Trace the registered model unchanged, including local supply (which recentSales omits).
export function tracedMatch(seed: number, content: Content, seat: { regionId: string; categoryId: string }) {
  const sales: { week: number; regionId: string; categoryId: string; packs: number }[] = []
  const model = marketModels['logit-v2']
  const regions = new Map(content.clusters.map(cluster => [cluster.id, cluster.regionId]))
  const categories = new Map(content.skus.map(sku => [sku.id, sku.categoryId]))
  const match = runMatch({ seed, weeks: 12, content, model: 'logit-v2', events: 'on', player: defaultPlayer(seat),
    models: { ...marketModels, 'logit-v2': { ...model, sellOutDay(input) {
      const result = model.sellOutDay(input)
      for (const sale of result.sales) sales.push({ week: Math.ceil(input.day / 7), regionId: regions.get(sale.clusterId)!,
        categoryId: categories.get(sale.skuId)!, packs: sale.qty })
      return result
    } } },
  })
  return { match, sales }
}

type Direction = { eventId: string; categoryId: string; phase: number; direction: 'UP' | 'DOWN' }
export type DirectionResult = Direction & { fired: number; moved: number; tied: number; deltas: number[]; failures: string[] }

// Expectations are independent of the modifier implementation, not inferred from its output.
export const directions: Direction[] = [
  { eventId: 'heat_wave', categoryId: 'C01', phase: 0, direction: 'UP' },
  { eventId: 'cold_rain_water', categoryId: 'C01', phase: 0, direction: 'DOWN' },
  { eventId: 'cold_rain_noodles', categoryId: 'C07', phase: 0, direction: 'UP' },
  { eventId: 'epidemic_wave', categoryId: 'C16', phase: 0, direction: 'UP' },
  { eventId: 'epidemic_wave', categoryId: 'C07', phase: 0, direction: 'UP' },
  ...['C01', 'C07', 'C06', 'C16'].map(categoryId => ({ eventId: 'factory_cuts', categoryId, phase: 0, direction: 'DOWN' as const })),
  { eventId: 'factory_overtime', categoryId: 'C01', phase: 0, direction: 'UP' },
  { eventId: 'factory_overtime', categoryId: 'C07', phase: 0, direction: 'UP' },
  { eventId: 'food_safety_scare', categoryId: 'C06', phase: 0, direction: 'DOWN' },
  { eventId: 'storm', categoryId: 'C01', phase: 0, direction: 'UP' },
  { eventId: 'storm', categoryId: 'C07', phase: 0, direction: 'UP' },
  { eventId: 'storm', categoryId: 'C01', phase: 1, direction: 'DOWN' },
  { eventId: 'storm', categoryId: 'C07', phase: 1, direction: 'DOWN' },
]

export function directionPass(result: DirectionResult): boolean {
  return result.fired > 0 && result.moved / result.fired >= 0.9
}

export function publicNewsOnly(schedule: ScheduledEvent[], news: ReturnType<typeof newsFor>, round: number): boolean {
  return news.every(item => item.kind === 'SEASON' || schedule.some(event => event.eventId === item.id
    && item.regionIds.length === 1 && item.regionIds[0] === event.regionId
    && JSON.stringify(item.categoryIds) === JSON.stringify(event.categoryIds)
    && (item.kind === 'WARNING' ? event.warned && event.startRound === round + 1
      : event.phases.some(phase => phase.fromRound <= round + 1 && phase.toRound >= round))))
}

export function evaluate(seeds: number[], input: Content, rows?: Row[]) {
  const content = ContentSchema.parse(input)
  if (!seeds.length) throw new Error('ERROR G3-empty-seeds seed=none week=1..12')
  const legacy = { ...content }
  delete legacy.scenarioStarts; delete legacy.seasons; delete legacy.events
  delete legacy.eventRules; delete legacy.modifierClampBps
  const results: DirectionResult[] = directions.map(direction => ({ ...direction, fired: 0, moved: 0, tied: 0, deltas: [], failures: [] }))
  const checks = [true, true, true, true, true, true]
  const profits = new Map(seats(content).map(seat => [seat.id, Array.from({ length: 12 }, () => [] as number[])]))
  let minModifier = 10_000, maxModifier = 10_000
  const clamp = content.modifierClampBps ?? { min: 5000, max: 20_000 }
  for (const seed of seeds) {
    const config = matchConfig(seed, content, 'logit-v2', undefined, 'on')
    const schedule = eventSchedule(config, content)
    checks[0] &&= JSON.stringify(schedule) === JSON.stringify(eventSchedule(config, content))
    checks[4] &&= schedule.every(event => event.startRound >= 4)
    for (let week = 1; week <= 12; week++) {
      checks[0] &&= JSON.stringify(newsFor(config, content, schedule, week)) === JSON.stringify(newsFor(config, content, eventSchedule(config, content), week))
      const modifiers = modifiersFor(config, content, schedule, week)
      const values = [...modifiers.cohort.values(), ...modifiers.supply.values()].flatMap(value => Object.values(value))
      minModifier = Math.min(minModifier, ...values); maxModifier = Math.max(maxModifier, ...values)
      checks[3] &&= values.every(value => Number.isInteger(value) && value >= clamp.min && value <= clamp.max)
    }
    const on = new Map(seats(content).map(seat => {
      const traced = tracedMatch(seed, content, seat)
      traced.match.reports.forEach((report, index) => {
        profits.get(seat.id)![index].push(report.kpi.profitLastWeek)
        checks[5] &&= publicNewsOnly(schedule, report.marketNews ?? [], index + 1)
      })
      const off = runMatch({ seed, weeks: 12, content, model: 'logit-v2', events: 'off', player: defaultPlayer(seat) })
      const g2 = runMatch({ seed, weeks: 12, content: legacy, model: 'logit-v2', player: defaultPlayer(seat) })
      checks[1] &&= JSON.stringify(off.stateHashes) === JSON.stringify(g2.stateHashes)
      if (rows) {
        const control = rows.filter(row => row.seed === seed && row.arm === seat.id && row.profile === 'PLAYER')
        checks[1] &&= control.length === 12 && control.every((row, index) => row.profitVnd === g2.reports[index].kpi.profitLastWeek
          && row.packsSold === g2.reports[index].clusterSku.reduce((sum, item) => sum + item.shelfSold, 0))
      }
      return [seat.id, traced] as const
    }))
    const first = on.values().next().value!
    const replay = runMatch({ seed, weeks: 12, content, model: 'logit-v2', events: 'on', player: defaultPlayer(seats(content)[0]) })
    checks[0] &&= JSON.stringify(first.match.reports.map(report => report.marketNews)) === JSON.stringify(replay.reports.map(report => report.marketNews))
      && JSON.stringify(first.match.stateHashes) === JSON.stringify(replay.stateHashes)
    const neutral = new Map<string, ReturnType<typeof tracedMatch>>()
    for (const result of results) {
      const occurrences = schedule.filter(event => !event.falseWarning && event.eventId === result.eventId && event.phases[result.phase])
      if (!occurrences.length) continue
      let delta = 0
      for (const occurrence of occurrences) {
        const seat = { regionId: occurrence.regionId, categoryId: result.categoryId }
        const key = `${seat.regionId}-${seat.categoryId}`
        const neutralKey = `${result.eventId}:${key}`
        if (!neutral.has(neutralKey)) {
          const variant = withoutEvent(content, result.eventId)
          const variantSchedule = eventSchedule(config, variant)
          checks[0] &&= JSON.stringify(schedule.map(event => ({ ...event, phases: event.phases.map(phase => ({ ...phase, effects: [] })) })))
            === JSON.stringify(variantSchedule.map(event => ({ ...event, phases: event.phases.map(phase => ({ ...phase, effects: [] })) })))
          neutral.set(neutralKey, tracedMatch(seed, variant, seat))
        }
        const phase = occurrence.phases[result.phase]
        const total = (trace: ReturnType<typeof tracedMatch>) => trace.sales.filter(sale => sale.regionId === seat.regionId
          && sale.categoryId === seat.categoryId && sale.week >= phase.fromRound && sale.week <= phase.toRound)
          .reduce((sum, sale) => sum + sale.packs, 0)
        delta += total(on.get(key)!) - total(neutral.get(neutralKey)!)
      }
      result.fired++
      result.deltas.push(delta)
      if (delta === 0) result.tied++
      if (result.direction === 'UP' ? delta > 0 : delta < 0) result.moved++
      else result.failures.push(`seed=${seed} delta=${delta}`)
    }
  }
  // Supply-only events (cost, lead time, logistics, capacity) do not set a sell-out direction; sim-core events-wiring tests cover their cost effects.
  const demandSide = (event: NonNullable<Content['events']>[number]) => event.phases.some(phase => phase.effects.some(effect => ['demand', 'budget', 'sensitivity'].includes(effect.target)))
  checks[2] = results.every(directionPass) && (content.events ?? []).filter(demandSide).every(event => results.some(result => result.eventId === event.id))
  const balance = [...profits].map(([seat, weeks]) => ({ seat, weekly: weeks.slice(5).map(median) }))
  const positiveSeats = balance.filter(seat => seat.weekly.every(profit => profit > 0)).length
  return { checks, directions: results, balance, positiveSeats, minModifier, maxModifier, text: [
    `G3 seeds=${seeds.join(',')} (${seeds.length}), logit-v2, price=100 cover=14, events=on`,
    ...checks.map((pass, index) => `${pass ? 'PASS' : 'FAIL'} G3.${String.fromCharCode(97 + index)} ${[
      'deterministic schedule, news and replay; neutralized effects preserve schedule',
      'events off: G2 state hashes identical in all seats',
      'each event/category/phase moves sell-out on >=90% of firing seeds (ties fail)',
      `combined modifiers=${minModifier}..${maxModifier}, clamp=${clamp.min}..${clamp.max}`,
      'no event starts in weeks 1–3', 'report news contains no event beyond round+1',
    ][index]}`),
    ...results.map(result => `${directionPass(result) ? 'PASS' : 'FAIL'} ${result.eventId}/${result.categoryId}/phase${result.phase + 1} ${result.direction}: ${result.moved}/${result.fired} seeds (${result.fired ? (100 * result.moved / result.fired).toFixed(1) : '0.0'}%), ties=${result.tied}, median delta=${result.deltas.length ? median(result.deltas) : 'n/a'} packs${result.failures.length ? `; wrong/tied: ${result.failures.join(', ')}` : ''}`),
    `REPORT events-on positive median profit every W6–12: ${positiveSeats}/${balance.length} seats (target >=6; not asserted)`,
    ...balance.map(seat => `${seat.seat} W6–12 median profit: ${seat.weekly.join(', ')}`),
  ].join('\n') }
}

export function summary(rows: Row[]): string {
  return evaluate([...new Set(rows.map(row => row.seed))].sort((a, b) => a - b), loadContent('an-phu-m1'), rows).text
}

// CSV arms are G2 controls; the summary traces paired on/neutral arms for event attribution.
const experiment: Experiment = {
  name: 'g3-events', seeds: Array.from({ length: 50 }, (_, index) => index + 1), weeks: 12, events: 'off', plans,
  arms: seats(loadContent('an-phu-m1')).map(seat => ({ id: seat.id, model: 'logit-v2', player: { ...seat },
    planId: 'cover-price', params: { priceIndexBps: 10_000, coverDays: 14 } })), summary,
}
export default experiment
