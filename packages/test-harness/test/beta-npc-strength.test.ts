import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import * as core from '@tc/sim-core'
import { averageRanks, componentSummary, createExperiment, lastToTopTwo, rankSummary, spearman, summary, winnerShares } from '../src/experiments/beta-npc-strength.ts'
import { experimentContent, priceCoverArms, profiles, runBetaExperiment, toBetaCsv, type BetaRow } from '../src/experiments/beta-common.ts'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

function rows(): BetaRow[] {
  return [1, 10].flatMap(seed => priceCoverArms().flatMap(arm => ['PLAYER', ...profiles].flatMap((profile, index) =>
    Array.from({ length: 52 }, (_, i): BetaRow => ({
      arm: arm.id, seed, week: i + 1, sampleSeat: 'seat', companyId: profile, profile,
      regionId: 'region', categoryId: 'category', priceIndexBps: 10000, gtPacksSold: 0,
      revenueVnd: 0, profitVnd: (seed === 1 ? arm.id === 'p110-c21' : arm.id === 'p95-c7') ? 10 : 0, cashVnd: 0, marginBps: '', fillBps: '', fillWeightPacks: 0,
      bankrupt: 0, unpaidWages: 0, techInvestmentVnd: 0, techFeesVnd: 0, ownedTech: 0, equippedTech: 0,
      marketplaceRevenueVnd: '', d2cRevenueVnd: '', ownedStoreRevenueVnd: '', finalRank: i === 51 ? (seed === 1 ? (index === 0 ? 1 : index + 1) : (index < 2 ? 1 : index + 1)) : '', stateHash: 'x',
    })))))
}

function tracedRows(): BetaRow[] {
  return rows().filter(row => row.arm === 'p100-c14').map(row => ({ ...row,
    rankTrace: row.week === 52 ? JSON.stringify(Array.from({ length: 52 }, (_, index) =>
      index === 25 ? (row.profile === 'PLAYER' ? 8 : row.finalRank === 8 ? 1 : Number(row.finalRank)) : Number(row.finalRank))) : '',
  }))
}

describe('T411 risks and horizon components', () => {
  it('ERROR beta-risks-options seed=1 week=0: requires events on and rejects invalid risk modes before any match', () => {
    expect(createExperiment().risks).toBe('off')
    expect(() => createExperiment({ risks: 'on' })).toThrow('Risks on requires events on')
    expect(() => createExperiment({ risks: 'on', events: 'off' })).toThrow('Risks on requires events on')
    expect(() => createExperiment({ risks: 'invalid' as never, events: 'on' })).toThrow()
    const fixture = rows().filter(row => row.seed === 1 && row.arm === 'p100-c14')
    const enabled = createExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'], events: 'on', risks: 'on' })
    expect(enabled.summary(fixture).split('\n')[0]).toContain('events/seasons on; risks on')
    const base = loadContent('an-phu-beta'), metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: 'test' }
    expect(() => runBetaExperiment({ ...enabled, events: 'off' }, base, metadata, { testWeeks: 1 })).toThrow(/Risks on requires/)
    expect(() => runBetaExperiment({ ...enabled, name: 'beta-balance' }, base, metadata, { testWeeks: 1 })).toThrow(/requires beta-npc-strength/)
  })

  it('ERROR beta-components-scorer seed=1 week=4,13,26,52: samples raw parts from the rank scorer on one synthetic trajectory', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('TC_THREADS', '1')
    const realResolve = core.resolveWeek
    let first: ReturnType<typeof realResolve>
    // One real week supplies a valid tiny scoring fixture; later weeks repeat it, not a second economy simulation.
    vi.spyOn(core, 'validateCommands').mockReturnValue({ accepted: [], rejected: [] })
    vi.spyOn(core, 'roundCommands').mockReturnValue([])
    vi.spyOn(core, 'resolveWeek').mockImplementation((state, commands, config, content) => {
      first ??= realResolve(state, commands, config, content)
      const scoring = first.state.scoring!
      return { ...first, report: { ...first.report, round: state.round }, state: { ...first.state, round: state.round,
        scoring: { ...scoring, weeks: Array.from({ length: state.round }, (_, index) => ({ ...scoring.weeks[0], round: index + 1 })) } } }
    })
    const scorer = vi.spyOn(core, 'scoreFinalMatch')
    const experiment = createExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'] })
    const result = runBetaExperiment(experiment, loadContent('an-phu-beta'),
      { gitCommit: 'test', contractsVersion: 'test', startedAt: 'test' })
    expect(scorer).toHaveBeenCalledTimes(52)
    expect(result.rows.filter(row => row.week < 52).every(row => row.componentTrace === '')).toBe(true)
    const final = result.rows.filter(row => row.week === 52)
    for (const row of final) {
      const trace = JSON.parse(row.componentTrace!)
      expect(trace).toHaveLength(4)
      for (const [index, week] of [4, 13, 26, 52].entries()) {
        const ranked = scorer.mock.results[week - 1].value.find((rank: { companyId: string }) => rank.companyId === row.companyId)
        const parts = ranked.v2.componentsBps
        expect(trace[index]).toEqual([parts.profitVsPar, parts.seatShare, parts.capital, parts.resilience])
        expect(scorer.mock.calls[week - 1][0].state.phase).toBe('FINISHED')
      }
    }
    expect(toBetaCsv(result.rows).split('\n')[0]).toContain('componentTrace')
    expect(result.manifest.measurement.componentTrace).toContain('W4, W13, W26')
  })

  it('ERROR beta-components-summary seed=fixture week=4,52: reports separate exact raw means and rejects malformed traces', () => {
    const data = rows().filter(row => row.seed === 1 && row.arm === 'p100-c14').map(row => ({ ...row,
      componentTrace: row.week === 52 ? JSON.stringify(row.profile === 'PLAYER'
        ? [[10000, 2000, 3000, 4000], [1, 2, 3, 4], [4, 3, 2, 1], [11000, 3000, 4000, 5000]]
        : [[8000, 4000, 6000, 10000], [1, 2, 3, 4], [4, 3, 2, 1], [9000, 5000, 7000, 11000]]) : '',
    }))
    const result = componentSummary(data)
    expect(result).toContain('PLAYER [10000.00,2000.00,3000.00,4000.00] → [11000.00,3000.00,4000.00,5000.00]')
    expect(result).toContain('NPCs [8000.00,4000.00,6000.00,10000.00] → [9000.00,5000.00,7000.00,11000.00]')
    expect(summary(data, [], ['p100-c14'])).toContain(result)
    const malformed = data.map(row => ({ ...row, componentTrace: row.week === 52 ? '[[]]' : '' }))
    expect(() => componentSummary(malformed)).toThrow('ERROR beta-strength-components seed=1 week=52')
    expect(componentSummary(rows())).toContain('n/a (unavailable component traces)')
  })

  it('ERROR beta-risks-cards seed=1 week=1..8: existing NPC tuning submits cards in a short overlapping-seat fixture', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('TC_THREADS', '1')
    // Legal same-sector picks isolate the card wiring; production B-6 keeps its spreading setupPicks.
    vi.spyOn(core, 'setupPicks').mockImplementation(state => state.companies.map(company =>
      ({ companyId: company.id, regionId: 'industrial', categoryId: 'C07' })))
    const commands = vi.spyOn(core, 'roundCommands'), initial = vi.spyOn(core, 'createInitialState'), resolve = vi.spyOn(core, 'resolveWeek')
    const experiment = createExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'], npcModel: 'utility-v3', events: 'on', risks: 'on' })
    const base = loadContent('an-phu-beta')
    const result = runBetaExperiment(experiment, base,
      { gitCommit: 'test', contractsVersion: 'test', startedAt: 'test' }, { testWeeks: 8 })
    const setup = initial.mock.results[0].value.riskState!
    const [config, content, players] = initial.mock.calls[0]
    expect(content.npcCardTuning).toEqual(base.npcCardTuning)
    expect(setup.seasonWindows).toEqual(core.riskSetupFromContent(content, config, players)!.seasonWindows)
    expect(setup.settings).toEqual({ disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false })
    expect(setup.hazardSchedule.length).toBeGreaterThan(0)
    const submissions = commands.mock.results.flatMap(row => row.value).filter(row => row.command.type === 'PLAY_DISRUPTION_CARD')
    expect(submissions.length).toBeGreaterThan(0)
    expect(submissions.every(row => row.companyId !== 'player')).toBe(true)
    expect(resolve.mock.results.at(-1)!.value.state.riskState!.cardResolutions).toHaveLength(submissions.length)
    expect(commands.mock.calls.every(([, , , policy]) => Array.isArray(policy) && policy.every(row =>
      !['BUY_OFFER', 'BUY_DIRECT_ACTIVE', 'REROLL_SHOP', 'SET_INVENTORY_INSURANCE'].includes(row.type)))).toBe(true)
    expect(result.manifest.risks).toBe('on')
    expect(result.manifest.limits.join('\n')).toContain('player buys no defenses')
  }, 120_000)

  it('ERROR beta-risks-off-bytes seed=1 week=1: preserves the legacy rows and CSV bytes apart from new component telemetry', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('TC_THREADS', '1')
    const experiment = createExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'], events: 'on' })
    const result = runBetaExperiment(experiment, loadContent('an-phu-beta'),
      { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-12T00:00:00.000Z' }, { testWeeks: 1 })
    const legacy = result.rows.map(({ componentTrace: _components, ...row }) => row)
    expect(createHash('sha256').update(JSON.stringify(legacy)).digest('hex')).toBe('ebc8338c57e9f5b82b3123bdf5f27116dba23fa2fe9843fc6efa5366891da915')
    expect(createHash('sha256').update(toBetaCsv(legacy)).digest('hex')).toBe('c9e6d119e061cc829336aabda207e0a8bb8f1a6b595af3d71b8b6bbea8f551f3')
    const explicit = runBetaExperiment(createExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'], events: 'on', risks: 'off' }),
      loadContent('an-phu-beta'), { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-12T00:00:00.000Z' }, { testWeeks: 1 })
    expect(toBetaCsv(explicit.rows)).toBe(toBetaCsv(result.rows))
    expect({ ...explicit.manifest, elapsedMs: 0 }).toEqual({ ...result.manifest, elapsedMs: 0 })
  })
})

describe('B-6 rank traces', () => {
  it('ERROR beta-rank-math seed=fixture week=4: uses average tied ranks and Pearson of ranks, not the untied shortcut', () => {
    expect(averageRanks([40, 10, 10, 30])).toEqual([4, 1.5, 1.5, 3])
    expect(spearman([1, 1, 3, 4], [1, 2, 2, 4])).toBeCloseTo(5 / 6, 12)
    expect(spearman([1, 2, 3], [30, 20, 10])).toBe(-1)
    expect(spearman([1, 2, 3], [10, 20, 30])).toBe(1)
    expect(spearman([1, 1], [1, 2])).toBeNull()
    expect(() => spearman([1], [1, 2])).toThrow()
    expect(() => averageRanks([NaN])).toThrow()
  })

  it('ERROR beta-rank-comeback seed=fixture week=26: counts matches once, including tied-last, and uses week 26 not week 27', () => {
    const traces = Array.from({ length: 8 }, (_, index) => Array(52).fill(index + 1) as number[])
    expect(lastToTopTwo(traces)).toBe(false)
    traces[0][25] = 8
    expect(lastToTopTwo(traces)).toBe(true)
    traces[1][25] = 8
    expect(lastToTopTwo(traces)).toBe(true)
    traces[0][25] = 1; traces[1][25] = 2; traces[0][26] = 8
    expect(lastToTopTwo(traces)).toBe(false)
    expect(() => lastToTopTwo([[1, 2]])).toThrow()
  })

  it('ERROR beta-rank-summary seed=1,10 week=1..52: pools companies, bootstraps seeds, counts pivots and fails malformed traces', () => {
    const data = tracedRows()
    for (const row of data) if (row.seed === 10 && row.profile === 'PLAYER' && row.week >= 30) row.categoryId = 'new-sector'
    const result = rankSummary(data).join('\n')
    expect(result).toContain('matches=2; companies=16; seeds=2')
    expect(result).toContain('B-6a week-4 vs final Spearman=1.0000; 95% CI=[1.0000, 1.0000]; FAIL')
    expect(result).toContain('Week-13 vs final Spearman')
    expect(result).toContain('switched-sector companies=1; matches with pivots=1')
    expect(result).toContain('B-6b week-26 last → final top-two (including pivots)=1.0000')
    expect(result).toContain('matches=2; comebacks=2')
    expect(result).toContain('matches=1; comebacks=1')
    expect(rankSummary(data)).toEqual(rankSummary([...data].reverse()))
    const single = rankSummary(data.filter(row => row.seed === 1)).join('\n')
    expect(single).toContain('95% CI=n/a (fewer than 2 seeds')
    expect(rankSummary(rows()).join('\n')).toContain('FAIL (unavailable weekly rank traces)')
    const incomplete = tracedRows().slice(1)
    expect(() => rankSummary(incomplete)).toThrow(/ERROR beta-strength-trace seed=1 week=1..52/)
    for (const rankTrace of ['invalid', '[1]', JSON.stringify(Array(52).fill(9)), JSON.stringify(Array(52).fill(8))]) {
      const invalid = tracedRows(); invalid.find(row => row.week === 52)!.rankTrace = rankTrace
      expect(() => rankSummary(invalid)).toThrow(/beta-strength-trace/)
    }
  })

  it('ERROR beta-rank-gates seed=1..5 week=4..52: hand-made 20% comeback passes, but excluding its pivot match fails', () => {
    const data = [1, 2, 3, 4, 5].flatMap(seed => rows().filter(row => row.seed === 1 && row.arm === 'p100-c14').map(row => {
      const rank = row.finalRank === '' ? 0 : row.finalRank
      const trace = Array(52).fill(rank) as number[]
      trace[3] = [1, 2, 3, 8, 7, 6, 5, 4][rank - 1]
      if (seed === 1) trace[25] = rank === 1 ? 8 : rank === 8 ? 1 : rank
      return { ...row, seed, categoryId: seed === 1 && row.profile === 'PLAYER' && row.week >= 30 ? 'pivot' : row.categoryId,
        rankTrace: row.week === 52 ? JSON.stringify(trace) : '' }
    }))
    const result = rankSummary(data).join('\n')
    expect(result).toContain('B-6a week-4 vs final Spearman=0.5238; 95% CI=[0.5238, 0.5238]; PASS')
    expect(result).toMatch(/including pivots\)=0.2000;[^\n]+PASS/)
    expect(result).toContain('matches=5; comebacks=1')
    expect(result).toMatch(/without pivot matches=0.0000;[^\n]+FAIL/)
    expect(result).toContain('matches=4; comebacks=0')
  })

  it.each([['off', 'off'], ['on', 'off'], ['on', 'on']] as const)('ERROR beta-rank-wiring seed=1 week=1..2 events=%s risks=%s: serial and worker traces agree with recorded modes', (events, risks) => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const experiment = createExperiment({ seeds: 1, seats: 1, arms: ['p100-c14', 'p105-c14'], events, risks })
    const base = loadContent('an-phu-beta')
    const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-05T00:00:00.000Z' }
    vi.stubEnv('TC_THREADS', '1')
    const scorer = vi.spyOn(core, 'scoreFinalMatch'), initial = vi.spyOn(core, 'createInitialState')
    const serial = runBetaExperiment(experiment, base, metadata, { testWeeks: 2 })
    expect(initial).toHaveBeenCalledTimes(2)
    for (const [config, content] of initial.mock.calls) {
      expect(config.events).toBe(events)
      expect(content).toEqual(experimentContent(base, events, risks))
      if (events === 'on') {
        const starts = base.scenarioStarts!
        const expected = starts[core.createRng(core.seedFor(1, 'start-week', 0)).nextInt(starts.length)]
        expect(config.startWeekOfYear).toBe(expected)
        expect(serial.manifest.effectiveConfig.startWeekOfYear).toBe(expected)
      } else {
        expect(config).not.toHaveProperty('startWeekOfYear')
        expect(serial.manifest.effectiveConfig).not.toHaveProperty('startWeekOfYear')
      }
    }
    expect(serial.manifest.risks).toBe(risks)
    expect(serial.manifest.limits).toContain(risks === 'on'
      ? 'Events/seasons and risks on: content disruption/cyber/hazards enabled, peace off, default card fees/security prices and existing NPC tuning; player buys no defenses (no added security policy); NPC model: utility-v2.'
      : events === 'on'
      ? 'Events/seasons are on with content scenario starts chosen by the seeded start-week stream; cards/hazards/cyber are off (risk content removed); NPC model: utility-v2.'
      : 'Events/seasons/cards/hazards/cyber are off for balance isolation (risk content removed); NPC model: utility-v2.')
    expect(scorer).toHaveBeenCalledTimes(4)
    expect(scorer.mock.calls.every(([input]) => input.scoringV2 && input.state.phase === 'FINISHED')).toBe(true)
    expect(serial.manifest.effectiveConfig.events).toBe(events)
    if (events === 'off') {
      const plain = runBetaExperiment({ ...experiment, name: 'beta-balance' }, base, metadata, { testWeeks: 2 })
      expect(serial.rows.map(({ rankTrace, componentTrace, ...row }) => row)).toEqual(plain.rows)
      expect(plain.rows.every(row => row.rankTrace === undefined)).toBe(true)
    }
    expect(serial.rows.filter(row => row.week === 1).every(row => row.rankTrace === '')).toBe(true)
    for (const arm of experiment.arms) {
      const final = serial.rows.filter(row => row.arm === arm.id && row.week === 2)
      expect(final.every(row => JSON.parse(row.rankTrace!).length === 2)).toBe(true)
      for (const week of [0, 1]) {
        const ranks = final.map(row => JSON.parse(row.rankTrace!)[week]).sort((a, b) => a - b)
        expect(ranks).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
      }
    }
    vi.stubEnv('TC_THREADS', '2')
    const parallel = runBetaExperiment(experiment, base, metadata, { testWeeks: 2 })
    expect(toBetaCsv(parallel.rows)).toBe(toBetaCsv(serial.rows))
    expect({ ...parallel.manifest, elapsedMs: 0 }).toEqual({ ...serial.manifest, elapsedMs: 0 })
    expect(toBetaCsv(serial.rows)).toContain('rankTrace')
    expect(toBetaCsv(serial.rows)).toContain('componentTrace')
  }, 120_000)
})

describe('T396 NPC strength events', () => {
  it.each(['off', 'on'] as const)('ERROR beta-strength-tech-events seed=1 week=1 events=%s: tech-policy limits record the actual mode', events => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('TC_THREADS', '1')
    const experiment = createExperiment({ events, player: 'tech1', seeds: 1, seats: 1, arms: ['p100-c14'] })
    const result = runBetaExperiment(experiment, loadContent('an-phu-beta'),
      { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-11T00:00:00.000Z' }, { testWeeks: 1 })
    const limit = result.manifest.limits.find(limit => limit.startsWith('Technology'))!
    expect(limit).toContain(`${events === 'on' ? 'risks' : 'events/risks'} off leaves security passives unmeasured`)
    if (events === 'on') expect(limit).not.toContain('events/risks off')
  })

  it('ERROR beta-strength-events-default seed=1 week=1: omitted and explicit off give identical rows, manifest and summary', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('TC_THREADS', '1')
    const options = { seeds: 1, seats: 1, arms: ['p100-c14'] }
    const omitted = createExperiment(options), explicit = createExperiment({ ...options, events: 'off' })
    expect(omitted.events).toBe('off')
    const base = loadContent('an-phu-beta')
    const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-11T00:00:00.000Z' }
    const before = runBetaExperiment(omitted, base, metadata, { testWeeks: 1 })
    const after = runBetaExperiment(explicit, base, metadata, { testWeeks: 1 })
    expect(toBetaCsv(after.rows)).toBe(toBetaCsv(before.rows))
    expect({ ...after.manifest, elapsedMs: 0 }).toEqual({ ...before.manifest, elapsedMs: 0 })
    const fixture = rows().filter(row => row.seed === 1 && row.arm === 'p100-c14')
    expect(omitted.summary(fixture)).toBe(summary(fixture, [], ['p100-c14'], [0]))
    expect(explicit.summary(fixture)).toBe(omitted.summary(fixture))
    const enabled = createExperiment({ ...options, events: 'on' }).summary(fixture)
    expect(enabled.split('\n')[0]).toBe('NPC strength Beta: canonical final ranks, split ties; events/seasons on; risks off. Point estimates are not acceptance evidence.')
    expect(enabled.slice(enabled.indexOf('\n'))).toBe(omitted.summary(fixture).slice(omitted.summary(fixture).indexOf('\n')))
    expect(() => createExperiment({ events: 'invalid' as never })).toThrow()
    expect(() => runBetaExperiment({ ...explicit, name: 'beta-balance', events: 'on' }, base, metadata, { testWeeks: 1 })).toThrow('Events on requires beta-npc-strength')
  })
})

describe('H02 NPC strength', () => {
  it('ERROR beta-strength-ties seed=1 week=52: splits winners and conserves one win', () => {
    expect(winnerShares([1, 1, 3, 4, 5, 6, 7, 8])).toEqual([0.5, 0.5, 0, 0, 0, 0, 0, 0])
    expect(winnerShares(Array(8).fill(1)).reduce((a, b) => a + b, 0)).toBe(1)
    expect(() => winnerShares([2, 2, 3, 4, 5, 6, 7, 8])).toThrow()
  })
  it('ERROR beta-strength-holdout seed=1 week=0: separates seed ranges and records options', () => {
    const experiment = createExperiment({ seeds: 2, seats: 1, holdoutFrom: 10, npcModel: 'utility-v3', player: 'service' })
    expect(experiment.trainingSeeds).toEqual([1, 2])
    expect(experiment.holdoutSeeds).toEqual([10, 11])
    expect(experiment.seeds).toEqual([1, 2, 10, 11])
    expect(experiment.npcModel).toBe('utility-v3')
    expect(experiment.arms.every(arm => arm.player === 'service')).toBe(true)
    expect(() => createExperiment({ seeds: 2, holdoutFrom: 2 })).toThrow(/disjoint/)
    expect(() => createExperiment({ seeds: 2, holdoutFrom: 0xffffffff })).toThrow()
  })
  it('ERROR beta-strength-summary seed=1 week=52: freezes the training plan and evaluates targets', () => {
    const result = summary(rows(), [10])
    expect(result).toContain('training best grid=p110-c21')
    expect(result).toContain('In-sample best plan win share=1.0000')
    expect(result).toContain('Held-out best plan win share=0.5000 PASS')
    expect(result).toContain('Sensible player win share=0.5000 FAIL')
    expect(result).toContain('NPC bankruptcy share=0.0000 PASS')
    expect(result).toContain(`${profiles[0]} | 0.5000 | 1 | 0.5000 | FAIL`)
    expect(result).toContain('too small')
    const noRank = rows(); noRank.find(row => row.seed === 10 && row.arm === 'p100-c14' && row.week === 52)!.finalRank = ''
    expect(() => summary(noRank, [10])).toThrow(/rank/)
  })
  it('ERROR beta-strength-options seed=invalid week=0: rejects invalid CLI options before any match', () => {
    const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
    for (const args of [
      ['beta-npc-strength', '--player', 'wrong'], ['beta-npc-strength', '--npc-model', '!'],
      ['beta-npc-strength', '--holdout-from', '-1'], ['beta-npc-strength', '--seeds', '2', '--holdout-from', '2'],
      ['beta-balance', '--npc-model', 'utility-v2'], ['beta-balance', '--holdout-from', '10'],
      ['beta-npc-strength', '--events', 'invalid'], ['beta-npc-strength', '--events'],
      ['beta-balance', '--events', 'on'], ['beta-balance', '--events', 'off'],
      ['beta-price-response', '--events', 'on'], ['beta-tech-value', '--events', 'on'],
    ]) {
      const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 30000 })
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('ERROR experiment:')
    }
  })
})
