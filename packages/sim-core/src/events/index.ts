import type { Content, Effect, EffectScope, MarketNews, MatchConfig, Season } from '@tc/contracts'
import { createRng, seedFor } from '../rng/index.ts'

export type ScheduledEvent = {
  eventId: string
  regionId: string
  categoryIds: string[]
  startRound: number
  phases: { fromRound: number; toRound: number; effects: Effect[] }[]
  warned: boolean
  falseWarning?: true
}

export type CohortModifiers = { demandBps: number; budgetBps: number; sensitivityBps: number }
export type SupplyModifiers = {
  supplierCostBps: number; leadTimeBps: number; deliveryCapacityBps: number; logisticsBps: number
}
export type EventModifiers = {
  cohort: Map<string, CohortModifiers>
  supply: Map<string, SupplyModifiers>
}

function overlaps(event: ScheduledEvent, regionId: string, categoryIds: string[], from: number, to: number): boolean {
  return event.regionId === regionId && event.categoryIds.some(id => categoryIds.includes(id))
    && event.phases.some(phase => phase.fromRound <= to && phase.toRound >= from)
}

export function eventSchedule(config: MatchConfig, content: Content): ScheduledEvent[] {
  if (config.events !== 'on' || !content.eventRules || !content.events?.length) return []
  const rng = createRng(seedFor(config.seed, 'events', 0))
  const rules = content.eventRules
  const schedule: ScheduledEvent[] = []
  for (let startRound = rules.firstWeek; startRound <= config.weeks;) {
    const candidates = content.events.map(event => {
      const categoryIds = event.scope.categoryIds ?? content.categories.map(category => category.id)
      const end = Math.min(config.weeks, startRound + event.phases.reduce((sum, phase) => sum + phase.weeks, 0) - 1)
      const regionIds = (event.scope.regionIds ?? content.regions.filter(region => region.open).map(region => region.id))
        .filter(regionId => !schedule.some(item => overlaps(item, regionId, categoryIds, startRound, end)))
      return { event, categoryIds, regionIds }
    }).filter(candidate => candidate.regionIds.length > 0 && candidate.categoryIds.length > 0)
    if (candidates.length > 0) {
      let ticket = rng.nextU32() / 0x100000000 * candidates.reduce((sum, candidate) => sum + candidate.event.weight, 0)
      const chosen = candidates.find(candidate => (ticket -= candidate.event.weight) < 0)!
      const { event, categoryIds, regionIds } = chosen
      let fromRound = startRound
      const phases: ScheduledEvent['phases'] = []
      for (const phase of event.phases) {
        if (fromRound > config.weeks) break
        const toRound = Math.min(config.weeks, fromRound + phase.weeks - 1)
        phases.push({ fromRound, toRound, effects: phase.effects.map(effect => ({ ...effect })) })
        fromRound = toRound + 1
      }
      schedule.push({
        eventId: event.id, regionId: regionIds[rng.nextInt(regionIds.length)], categoryIds: [...categoryIds],
        startRound, phases, warned: rng.nextInt(10_000) < rules.warningAccuracyBps,
      })
    }
    startRound += rules.gapWeeks.min + rng.nextInt(rules.gapWeeks.max - rules.gapWeeks.min + 1)
  }

  // Draw false alarms after real events so warning accuracy cannot move the event calendar.
  for (const event of [...schedule]) {
    if (rng.nextInt(10_000) < rules.warningAccuracyBps) continue
    const rounds: number[] = []
    for (let round = Math.max(2, rules.firstWeek); round <= config.weeks; round++) {
      if (!schedule.some(item => overlaps(item, event.regionId, event.categoryIds, round, round)
        || (item.falseWarning && item.regionId === event.regionId && item.startRound === round
          && item.categoryIds.some(id => event.categoryIds.includes(id))))) rounds.push(round)
    }
    if (rounds.length > 0) schedule.push({
      eventId: event.eventId, regionId: event.regionId, categoryIds: [...event.categoryIds],
      startRound: rounds[rng.nextInt(rounds.length)], phases: [], warned: true, falseWarning: true,
    })
  }
  return schedule.sort((a, b) => a.startRound - b.startRound)
}

function weekOfYear(config: MatchConfig, round: number): number {
  return ((config.startWeekOfYear! - 1 + round - 1) % 52 + 52) % 52 + 1
}

export function seasonOf(config: MatchConfig, content: Content, round: number): Season[] {
  if (config.startWeekOfYear === undefined) return []
  const week = weekOfYear(config, round)
  return (content.seasons ?? []).filter(season => season.fromWeek <= season.toWeek
    ? week >= season.fromWeek && week <= season.toWeek
    : week >= season.fromWeek || week <= season.toWeek)
}

function matches(scope: EffectScope, regionId: string, categoryId: string): boolean {
  return (scope.regionIds === undefined || scope.regionIds.includes(regionId))
    && (scope.categoryIds === undefined || scope.categoryIds.includes(categoryId))
}

export function modifiersFor(config: MatchConfig, content: Content, schedule: ScheduledEvent[], round: number): EventModifiers {
  const result: EventModifiers = { cohort: new Map(), supply: new Map() }
  if (config.events !== 'on') return result
  const sources: { scope: EffectScope; effects: Effect[] }[] = [...seasonOf(config, content, round)]
  for (const event of schedule) {
    for (const phase of event.phases) {
      if (phase.fromRound <= round && phase.toRound >= round) sources.push({
        scope: { regionIds: [event.regionId], categoryIds: event.categoryIds }, effects: phase.effects,
      })
    }
  }
  const clamp = content.modifierClampBps ?? { min: 5000, max: 20_000 }
  for (const region of content.regions) {
    for (const category of content.categories) {
      const effects = sources.filter(source => matches(source.scope, region.id, category.id)).flatMap(source => source.effects)
      const valueFor = (target: Effect['target']): number => {
        let numerator = 10_000n
        let denominator = 1n
        for (const effect of effects) {
          if (effect.target !== target) continue
          numerator *= BigInt(effect.bps)
          denominator *= 10_000n
        }
        const rounded = (numerator + denominator / 2n) / denominator
        return Number(rounded < BigInt(clamp.min) ? BigInt(clamp.min) : rounded > BigInt(clamp.max) ? BigInt(clamp.max) : rounded)
      }
      const cohort = { demandBps: valueFor('demand'), budgetBps: valueFor('budget'), sensitivityBps: valueFor('sensitivity') }
      if (Object.values(cohort).some(value => value !== 10_000)) {
        for (const group of content.cohorts.filter(group => group.regionId === region.id)) {
          result.cohort.set(`${group.id}:${category.id}`, { ...cohort })
        }
      }
      const supply = {
        supplierCostBps: valueFor('supplierCost'), leadTimeBps: valueFor('leadTime'),
        deliveryCapacityBps: valueFor('deliveryCapacity'), logisticsBps: valueFor('logistics'),
      }
      if (Object.values(supply).some(value => value !== 10_000)) result.supply.set(`${region.id}:${category.id}`, supply)
    }
  }
  return result
}

// Public sign of demand/budget effects; other targets (costs, capacity) do not set a demand direction.
export function demandDirection(effects: readonly { target: string; bps: number }[]): MarketNews['demandDirection'] {
  const signs = new Set(effects.filter(effect => (effect.target === 'demand' || effect.target === 'budget') && effect.bps !== 10_000).map(effect => effect.bps > 10_000))
  return signs.size === 1 ? (signs.has(true) ? 'UP' : 'DOWN') : 'MIXED'
}

export function newsFor(config: MatchConfig, content: Content, schedule: ScheduledEvent[], round: number): MarketNews[] {
  if (config.events !== 'on') return []
  const news: MarketNews[] = seasonOf(config, content, round).map(season => {
    const week = weekOfYear(config, round)
    return {
      kind: 'SEASON', id: season.id, name: season.name, text: season.name,
      regionIds: [...(season.scope.regionIds ?? content.regions.filter(region => region.open).map(region => region.id))],
      categoryIds: [...(season.scope.categoryIds ?? content.categories.map(category => category.id))],
      weeksLeft: (season.toWeek - week + 52) % 52 + 1,
      demandDirection: demandDirection(season.effects),
    }
  })
  for (const item of schedule) {
    const active = item.phases.some(phase => phase.fromRound <= round && phase.toRound >= round)
    const warning = item.startRound === round + 1 && item.warned
    if (!active && !warning) continue
    const event = content.events?.find(event => event.id === item.eventId)
    if (!event) continue
    news.push({
      kind: active ? 'EVENT' : 'WARNING', id: event.id, name: event.name, text: event.newsText,
      regionIds: [item.regionId], categoryIds: [...item.categoryIds],
      weeksLeft: active ? item.phases[item.phases.length - 1].toRound - round + 1 : 0,
      // Active: the current phase; warning: the first phase that will start.
      demandDirection: demandDirection((item.phases.find(phase => phase.fromRound <= round && phase.toRound >= round) ?? event.phases[0]).effects),
    })
  }
  return news
}
