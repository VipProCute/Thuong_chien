import { afterEach, describe, expect, it, vi } from 'vitest'
import { ContentSchema, fixtureContentMini, fixtureContentSeasonsEvents, fixtureMarketNews } from '@tc/contracts'
import { createRng, eventSchedule, seedFor } from '@tc/sim-core'
import * as matches from '../src/match.ts'
import { checkInvariants } from '../src/invariants.ts'
import { runPlan } from '../src/plan.ts'

const content = ContentSchema.parse({
  ...fixtureContentSeasonsEvents,
  seasons: [{ ...fixtureContentSeasonsEvents.seasons![0], effects: [
    { target: 'budget', bps: 12_000 }, { target: 'sensitivity', bps: 11_000 },
    { target: 'supplierCost', bps: 11_000 }, { target: 'leadTime', bps: 15_000 },
    { target: 'deliveryCapacity', bps: 8000 }, { target: 'logistics', bps: 12_000 },
  ] }],
})
const basePlan = { contentVersion: content.contentVersion, regionId: 'industrial', categoryId: 'C07', seeds: 1, weeks: 5 }

afterEach(() => vi.restoreAllMocks())

describe('event match configuration', () => {
  it.each([0, 1, 42, 0xffff_ffff])('ERROR start-week seed=%i week=0: uses the independent seeded scenario stream', seed => {
    const expected = content.scenarioStarts![createRng(seedFor(seed, 'start-week', 0)).nextInt(content.scenarioStarts!.length)]
    const config = matches.matchConfig(seed, content, 'logit-v1', 'utility-v1', 'on')
    expect(config, `ERROR start-week seed=${seed} week=0`).toMatchObject({ events: 'on', startWeekOfYear: expected, marketModel: 'logit-v1', npcModel: 'utility-v1' })
    expect(matches.matchConfig(seed, content, 'logit-v1', 'utility-v1', 'on')).toEqual(config)
  })

  it('ERROR event-defaults seed=1 week=0: omission remains off and empty scenario starts fall back to 1', () => {
    expect(matches.matchConfig(1, content)).not.toHaveProperty('events')
    expect(matches.matchConfig(1, content)).not.toHaveProperty('startWeekOfYear')
    expect(matches.matchConfig(1, content, undefined, undefined, 'off')).not.toHaveProperty('startWeekOfYear')
    for (const scenarioStarts of [[], undefined]) {
      expect(matches.matchConfig(1, { ...content, scenarioStarts }, undefined, undefined, 'on').startWeekOfYear).toBe(1)
    }
  })

  it('ERROR event-validation seed=1 week=1: invalid mode and start-week overrides are rejected', () => {
    expect(() => matches.runMatch({ seed: 1, weeks: 1, content, events: 'invalid' as never })).toThrow()
    for (const startWeekOfYear of [0, 53, 1.5]) {
      expect(() => matches.runMatch({ seed: 1, weeks: 1, content, events: 'on', startWeekOfYear })).toThrow()
    }
  })

  it('ERROR event-off seed=1 week=5: explicit off preserves legacy hashes and news', () => {
    const legacy = matches.runMatch({ seed: 1, weeks: 5, content })
    const off = matches.runMatch({ seed: 1, weeks: 5, content, events: 'off' })
    expect(off.stateHashes).toEqual(legacy.stateHashes)
    expect(off.reports).toEqual(legacy.reports)
    expect(off.reports.every(report => !report.marketNews?.length)).toBe(true)
    expect(checkInvariants(off)).toEqual([])
  })

  it('ERROR event-replay seed=42 week=5: events and an explicit start-week survive replay and report projection', () => {
    const match = matches.runMatch({ seed: 42, weeks: 5, content, events: 'on', startWeekOfYear: 52, npc: 'utility-v1' })
    expect(match.events).toBe('on')
    expect(match.startWeekOfYear).toBe(52)
    expect(checkInvariants(match)).toEqual([])
    const replay = match.rerun()
    expect(replay.stateHashes).toEqual(match.stateHashes)
    expect(replay.states).toEqual(match.states)
    expect(replay.reports).toEqual(match.reports)
  })
})

describe('event plans', () => {
  it('ERROR forced-plan seed=1 week=4: scopes one warned event to the plan region and reports its news and alert', () => {
    const forced = ContentSchema.parse({ ...content, events: [
      { ...content.events![0], scope: { ...content.events![0].scope, regionIds: [] } },
      { ...content.events![0], id: 'decoy', weight: 1000 },
    ] })
    const before = structuredClone(forced)
    const captured: matches.MatchResult[] = []
    const realRunMatch = matches.runMatch
    vi.spyOn(matches, 'runMatch').mockImplementation(input => {
      const match = realRunMatch(input)
      captured.push(match)
      return match
    })
    const result = runPlan({ ...basePlan, seeds: 2, forceEventId: 'stockpile', startWeekOfYear: 52 }, forced)
    expect(result.summary.invariantViolations).toBe(0)
    expect(captured).toHaveLength(2)
    for (const match of captured) {
      const label = `ERROR forced-plan seed=${match.seed} week=4`
      expect(match.events, label).toBe('on')
      expect(match.startWeekOfYear, label).toBe(52)
      const schedule = eventSchedule(matches.matchConfig(match.seed, match.content, match.model, match.npc, match.events), match.content)
      expect(schedule, label).toHaveLength(1)
      expect(schedule[0], label).toMatchObject({ eventId: 'stockpile', regionId: 'industrial', categoryIds: ['C07'], startRound: 4, warned: true })
      expect(match.content.seasons, label).toEqual(content.seasons)
      expect(match.content.events![0].phases, label).toEqual(content.events![0].phases)
      expect(match.reports[3].marketNews, label).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'EVENT', id: 'stockpile', regionIds: ['industrial'] })]))
      expect(match.reports[3].alerts, label).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'MARKET_EVENT' })]))
      expect(match.reports.slice(0, 2).every(report => !report.marketNews?.some(news => news.id === 'stockpile')), label).toBe(true)
      expect(checkInvariants(match), label).toEqual([])
      expect(match.rerun().reports, label).toEqual(match.reports)
    }
    expect(forced).toEqual(before)
  })

  it('ERROR event-plan seed=1 week=5: unforced events and the start-week reach the match unchanged', () => {
    const realRunMatch = matches.runMatch
    const captured: matches.MatchResult[] = []
    vi.spyOn(matches, 'runMatch').mockImplementation(input => {
      const match = realRunMatch(input)
      captured.push(match)
      return match
    })
    const result = runPlan({ ...basePlan, events: 'on', startWeekOfYear: 20 }, content)
    expect(captured[0].events).toBe('on')
    expect(captured[0].startWeekOfYear).toBe(20)
    expect(captured[0].content.events).toEqual(content.events)
    expect(result.summary.invariantViolations).toBe(0)
    expect(captured[0].reports.some(report => report.marketNews?.some(news => news.kind === 'EVENT'))).toBe(true)
  })

  it('ERROR forced-plan-invalid seed=1 week=0: unknown event ids fail before running matches', () => {
    expect(() => runPlan({ ...basePlan, forceEventId: 'missing' }, content)).toThrow('unknown event=missing')
    expect(() => runPlan({ ...basePlan, forceEventId: 'stockpile' }, fixtureContentMini)).toThrow('unknown event=stockpile')
  })
})

describe('event invariants', () => {
  it.each(['EVENT', 'WARNING'] as const)('ERROR future-event-%s seed=1 week=2: rejects news two rounds before the event starts', kind => {
    const fixture = { ...content, eventRules: { firstWeek: 4, gapWeeks: { min: 13, max: 13 }, warningAccuracyBps: 10_000 } }
    const result = matches.runMatch({ seed: 1, weeks: 3, content: fixture, events: 'on' })
    expect(checkInvariants(result)).toEqual([])
    result.reports[1].marketNews = [{ ...fixtureMarketNews, kind }]
    expect(checkInvariants(result)).toContain('ERROR future-event seed=1 week=2 company=player event=stockpile')
  })

  it('ERROR repeated-event-warning seed=1 week=2: an earlier occurrence cannot legitimize a future warning', () => {
    const fixture = { ...content, eventRules: { firstWeek: 1, gapWeeks: { min: 3, max: 3 }, warningAccuracyBps: 10_000 } }
    const result = matches.runMatch({ seed: 1, weeks: 2, content: fixture, events: 'on' })
    result.reports[1].marketNews = [{ ...fixtureMarketNews, kind: 'WARNING' }]
    expect(checkInvariants(result)).toContain('ERROR future-event seed=1 week=2 company=player event=stockpile')
  })

  it('ERROR event-sweep seed=1..200 week=12: 200 complete matches have zero invariant violations', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const model = seed % 2 ? 'logit-v1' : 'logit-v2'
      const match = matches.runMatch({ seed, weeks: 12, content, events: 'on', model })
      expect(match.states.at(-1)?.phase, `ERROR event-sweep seed=${seed} week=12`).toBe('FINISHED')
      expect(checkInvariants(match), `ERROR event-sweep seed=${seed} week=12`).toEqual([])
    }
  }, 600_000)
})
