import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import * as core from '@tc/sim-core'
import { BETA_PRESET } from '../src/match.ts'
import price, { createExperiment, summary } from '../src/experiments/beta-price-response.ts'
import { defineBetaExperiment, runBetaExperiment, toBetaCsv, type BetaRow } from '../src/experiments/beta-common.ts'

const base = loadContent('an-phu-beta')
const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-04T00:00:00.000Z' }
const header = 'G1 Beta diagnostic: GT packs, 52 weeks, cover14, events/risks off; per sampled region × industry (not a pooled industry claim).'

// Repeat short-run rows only to exercise saved-row summary formatting, not to claim a full-year result.
function savedYear(rows: BetaRow[]): BetaRow[] {
  return rows.flatMap(row => Array.from({ length: 52 }, (_, index) => ({ ...row, week: index + 1 })))
}

beforeEach(() => { vi.stubEnv('TC_THREADS', '1'); vi.spyOn(console, 'log').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('H08 price-response player and NPC selection', () => {
  it('ERROR beta-price-default-bytes seed=1 week=1: preserves the historical definition, CSV, manifest and summary', () => {
    vi.spyOn(core, 'roundCommands').mockReturnValue([])
    vi.spyOn(core, 'resolveWeek').mockImplementation(state => ({ state, ledger: [], stateHash: 'stub',
      report: { matchId: state.matchId, companyId: 'player', round: state.round,
        kpi: { cash: 100, profitLastWeek: 0, marketShareBps: 0 }, alerts: [], competitors: [], clusterSku: [],
        revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0 } }))
    const options = { seeds: 1, seats: 1 }
    const legacy = defineBetaExperiment('beta-price-response', [95, 100, 105, 110].map(price =>
      ({ id: `p${price}`, priceIndexBps: price * 100, coverDays: 14 })), summary, options)
    const current = createExperiment(options)
    expect(current).toEqual(legacy)
    expect(price.summary).toBe(summary)
    const before = runBetaExperiment(legacy, base, metadata, { testWeeks: 1 })
    const after = runBetaExperiment(current, base, metadata, { testWeeks: 1 })
    expect(toBetaCsv(after.rows)).toBe(toBetaCsv(before.rows))
    expect(JSON.stringify({ ...after.manifest, elapsedMs: 0 })).toBe(JSON.stringify({ ...before.manifest, elapsedMs: 0 }))
    expect(after.manifest.playerPolicies).toEqual({ p95: 'baseline', p100: 'baseline', p105: 'baseline', p110: 'baseline' })
    expect(after.manifest.npcModel).toBe(BETA_PRESET.npc)
    expect(after.manifest).not.toHaveProperty('diagnostics')
    expect(toBetaCsv(after.rows).split('\n')[0]).not.toContain('setupSlot')
    const rows = savedYear(after.rows)
    expect(current.summary(rows)).toBe(legacy.summary(rows))
    expect(current.summary(rows)).toBe([header, 'Seat | packs@95/100/105/110 | arc elasticity | G1 sample',
      `${current.seats[0].id} | 0/0/0/0 | n/a | FAIL`,
      'Thresholds restated from G1; full Beta acceptance also needs stock/capacity and channel ablations.'].join('\n'))
    for (const selection of [{ player: 'baseline' as const }, { player: 'service' as const }, { npcModel: 'utility-v3' as const }]) {
      const selected = createExperiment({ ...options, ...selection })
      const text = selected.summary(rows)
      expect(text.split('\n')[0]).toBe(`${header} Player=${'player' in selection ? selection.player : 'baseline'}; NPC model=${'npcModel' in selection ? selection.npcModel : BETA_PRESET.npc}.`)
      expect(text.split('\n').slice(1)).toEqual(current.summary(rows).split('\n').slice(1))
    }
  })

  it.each(['baseline', 'service', 'service2'] as const)('ERROR beta-price-selection seed=1 week=0: accepts player %s with either supported NPC model', player => {
    for (const npcModel of ['utility-v2', 'utility-v3'] as const) {
      const experiment = createExperiment({ player, npcModel })
      expect(experiment.npcModel).toBe(npcModel)
      expect(experiment.arms).toEqual(price.arms.map(arm => player === 'baseline' ? arm : { ...arm, player }))
    }
  })

  it('ERROR beta-price-validation seed=none week=0: rejects invalid policy/model values at the factory boundary', () => {
    for (const player of ['', 'unknown', null, 1]) expect(() => createExperiment({ player: player as never })).toThrow()
    for (const npcModel of ['', 'utility-v1', 'unknown', null, 1]) expect(() => createExperiment({ npcModel: npcModel as never })).toThrow()
  })

  it('ERROR beta-price-service2 seed=1 week=1: records both choices and changes actual player economics against the same NPC control', () => {
    const initial = vi.spyOn(core, 'createInitialState')
    const baseline = createExperiment({ seeds: 1, seats: 1, npcModel: 'utility-v3' })
    const selected = createExperiment({ seeds: 1, seats: 1, player: 'service2', npcModel: 'utility-v3' })
    const before = runBetaExperiment(baseline, base, metadata, { testWeeks: 1 })
    const after = runBetaExperiment(selected, base, metadata, { testWeeks: 1 })
    expect(after.rows).toHaveLength(4 * 8)
    expect(after.manifest).toMatchObject({
      playerPolicies: { p95: 'service2', p100: 'service2', p105: 'service2', p110: 'service2' },
      npcModel: 'utility-v3', effectiveConfig: { npcModel: 'utility-v3', weeks: 52 },
    })
    expect(initial).toHaveBeenCalledTimes(8)
    expect(initial.mock.calls.every(([config]) => config.npcModel === 'utility-v3')).toBe(true)
    const economics = (rows: BetaRow[]) => rows.filter(row => row.profile === 'PLAYER').map(row => ({
      arm: row.arm, cashVnd: row.cashVnd, profitVnd: row.profitVnd, gtPacksSold: row.gtPacksSold,
    }))
    expect(economics(after.rows)).not.toEqual(economics(before.rows))
    expect(selected.summary(savedYear(after.rows)).split('\n')[0]).toBe(`${header} Player=service2; NPC model=utility-v3.`)
  })
})
