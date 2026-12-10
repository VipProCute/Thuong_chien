import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { ContentSchema, type ScoringWeek } from '@tc/contracts'
import { createInitialState, scoreFinalMatch, startMatch } from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from '../src/match.ts'
import { experimentContent, toBetaCsv } from '../src/experiments/beta-common.ts'
import { armContent, createExperiment, decisionColumns, techValueContent, mergeCheckpoints, parseCli, rescoreMatch, scoringArms, summarizeCheckpoints,
  validateCheckpoint, writeCheckpoint, type TechArm, type TechCheckpoint } from '../src/experiments/beta-tech-value.ts'

const directories: string[] = []
const directory = () => { const path = mkdtempSync(join(tmpdir(), 'tc-t360-')); directories.push(path); return path }
afterEach(() => { directories.forEach(path => rmSync(path, { recursive: true, force: true })); directories.length = 0 })

function fixture(arm: TechArm = 'tech', seed = 1): TechCheckpoint {
  const content = experimentContent(loadContent('an-phu-beta'))
  const config = matchConfig(seed, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
    { id: 'npc', name: 'NPC', profile: 'BALANCED' }]), [{ companyId: 'player', regionId: 'industrial', categoryId: 'C01' },
    { companyId: 'npc', regionId: 'industrial', categoryId: 'C01' }], content, 30_000)
  state.round = 52; state.phase = 'FINISHED'; state.phaseDeadline = null
  const investment = arm === 'none' ? 0 : 12_345_677
  const weeks: ScoringWeek[] = Array.from({ length: 52 }, (_, index) => ({ round: index + 1, totalMarketSellOutVnd: 100_000_003,
    companies: state.companies.map((company, slot) => ({ companyId: company.id, regionId: company.regionId!, categoryId: company.categoryId!,
      shelfValueSold: slot ? 21_000_001 : 41_000_001, netProfitVnd: slot ? 2_000_001 : arm === 'none' ? 1_000_003 : 3_000_007,
      mandatoryOpexVnd: 10_000_003, operatingCashFlowVnd: 4_000_007, debtServiceDueVnd: 1_000_007 })) }))
  const input = { state, targets: content.scoringTargets!, scoringV2: content.scoringV2!, startingCashVnd: content.startingCashVnd,
    companies: state.companies.map(company => ({ companyId: company.id, technologyInvestmentVnd: company.id === 'player' ? investment : 0,
      otherAssetsVnd: 0, otherLiabilitiesVnd: 0, insolvent: false })), weeks }
  const canonical = scoreFinalMatch(input)
  const rows = weeks.flatMap(week => week.companies.map(company => {
    const rank = canonical.find(row => row.companyId === company.companyId)!, owner = state.companies.find(row => row.id === company.companyId)!
    const bought = owner.id === 'player' && arm !== 'none'
    return { arm, seed, week: week.round, sampleSeat: 'industrial-C01', companyId: owner.id, profile: owner.profile,
      regionId: owner.regionId!, categoryId: owner.categoryId!, priceIndexBps: 10000, gtPacksSold: 1, revenueVnd: 10_000_000,
      profitVnd: company.netProfitVnd, cashVnd: owner.cash, marginBps: '', fillBps: '', fillWeightPacks: 0, bankrupt: 0, unpaidWages: 0,
      techInvestmentVnd: bought && week.round === 1 ? investment : 0, techFeesVnd: 1, ownedTech: Number(bought), equippedTech: Number(bought),
      marketplaceRevenueVnd: '', d2cRevenueVnd: '', ownedStoreRevenueVnd: '', finalRank: week.round === 52 ? rank.rank : '',
      scoreBps: week.round === 52 ? rank.scoreBps : '', stateHash: 'synthetic', profileShift: 0,
      maxStars: bought ? week.round >= 10 ? 3 : 1 : 0, rerolls: 0, rerollSpendVnd: 0 }
  }))
  return validateCheckpoint({ format: 1, identity: 'test-fixture', arm, seed, selectedArms: ['none', 'tech', 'tech1', 'reroll-one', 'reroll-max'],
    seat: { id: 'industrial-C01', regionId: 'industrial', categoryId: 'C01' }, rows, input, canonical,
    metadata: { gitCommit: 'fixture', contractsVersion: 'fixture', startedAt: 'fixture' },
    provenance: { contentSha256: '0'.repeat(64), sourceSha256: { fixture: '0'.repeat(64) }, preset: JSON.stringify(BETA_PRESET), node: process.version } })
}

describe('T385 CRM-only catalogue', () => {
  it('ERROR tech-value-crm-only seed=1 week=1: CLI selects only CRM acquisition and fees, without mutating source content', () => {
    expect(parseCli(['beta-tech-value', '--catalogue', 't367-crm']).experiment?.catalogue).toBe('t367-crm')
    const base = loadContent('an-phu-beta'), before = structuredClone(base)
    const current = techValueContent(base), candidate = techValueContent(base, 't367-crm')
    const expected = structuredClone(current)
    const crm = expected.tech!.families.find(row => row.id === 'crm')!
    crm.basePriceVnd = 1_500_000
    crm.stars.forEach((star, index) => { star.weeklyFeeVnd = [30_000, 60_000, 120_000][index]! })
    expect(candidate).toEqual(expected)
    expect(candidate.tech!.rules.rerollCostVnd).toBe(current.tech!.rules.rerollCostVnd)
    expect(ContentSchema.safeParse(candidate).success).toBe(true)
    expect(base).toEqual(before)
    expect(() => techValueContent({ ...base, tech: undefined }, 't367-crm')).toThrow('requires technology content')
    const missingCrm = structuredClone(base)
    missingCrm.tech!.families = missingCrm.tech!.families.filter(row => row.id !== 'crm')
    expect(() => techValueContent(missingCrm, 't367-crm')).toThrow('requires a CRM family')
  })
})

describe('T367 opt-in telemetry and content', () => {
  it('ERROR tech-decision-csv seed=1 week=1: disabled telemetry preserves old bytes; enabled appends validated columns', () => {
    const checkpoint = fixture(), rows = checkpoint.rows
    const legacy = toBetaCsv(rows)
    expect(toBetaCsv(rows.map(row => ({ ...row, ...decisionColumns() })))).toBe(legacy)
    const decision = { familyId: 'crm', targetStars: 1, refreshIndex: 0, weeksLeft: 51,
      estimatedGainVnd: 100, priceVnd: 20, remainingFeesVnd: 30, futureCostVnd: 0, totalCostVnd: 50,
      surplusVnd: 1000, decision: 'BUY', reason: 'BOUGHT' } as const
    const logged = rows.map(row => ({ ...row, ...decisionColumns(row.profile === 'PLAYER' ? [decision] : []) }))
    const csv = toBetaCsv(logged)
    expect(csv.split('\n')[0]).toBe(legacy.split('\n')[0] + ',techDecisionCount,techDecisions')
    expect(csv).toContain('estimatedGainVnd'); expect(csv).toContain('BOUGHT')
    checkpoint.rows = logged
    expect(validateCheckpoint(checkpoint).rows[0].techDecisionCount).toBe(1)
    expect(JSON.parse(checkpoint.rows[0].techDecisions!)).toEqual([decision])
    checkpoint.rows[0].techDecisionCount = 2
    expect(() => validateCheckpoint(checkpoint)).toThrow('decision count')
    expect(() => decisionColumns([{ ...decision, priceVnd: Number.MAX_SAFE_INTEGER + 1 }])).toThrow()
  })

  it('ERROR tech-value-b2-summary seed=1 week=52: direct checkpoints retain tier-1 payback and do not invent missing arms', () => {
    const matches = [fixture('none'), fixture('tech'), fixture('tech1')]
    const report = summarizeCheckpoints(matches)
    expect(report).toContain('B-2 industrial-C01: complete three-arm cohorts only')
    expect(report).toContain('median tier-1 payback elapsed weeks')
    expect(report).toContain('Isolated tier-1 trial: tech1 versus none')
    expect(summarizeCheckpoints(matches.slice(0, 2))).not.toContain('complete three-arm cohorts only')
  })

  it('ERROR tech-value-options seed=1 week=1: CLI validates decisions, model and explicit nonregistered candidate', () => {
    const experiment = parseCli(['beta-tech-value', '--seeds', '8', '--npc-model', 'utility-v3', '--decisions']).experiment!
    expect(experiment.seeds).toHaveLength(8); expect(experiment.npcModel).toBe('utility-v3'); expect(experiment.decisions).toBe(true)
    expect(createExperiment().npcModel).toBeUndefined(); expect(createExperiment().decisions).toBeUndefined()
    expect(parseCli(['beta-tech-value', '--catalogue', 't367', '--arms', 'none,tech,reroll-one', '--npc-model', 'utility-v3']).experiment?.catalogue).toBe('t367')
    for (const args of [['--catalogue', 'bogus'], ['--npc-model', 'bogus'], ['--summarize', 'a', '--decisions']]) {
      expect(() => parseCli(['beta-tech-value', ...args])).toThrow()
    }
    const base = loadContent('an-phu-beta'), before = structuredClone(base)
    expect(techValueContent(base)).toEqual(experimentContent(base))
    const candidate = techValueContent(base, 't367')
    expect(ContentSchema.safeParse(candidate).success).toBe(true)
    expect(candidate.tech!.families.find(row => row.id === 'tms')!.basePriceVnd).toBe(500_000)
    expect(base).toEqual(before)
  })
})

describe('T360 technology arms, synthetic finished states only', () => {
  it('ERROR tech-arms-selection seed=1 week=1: default unchanged; explicit names, duplicates and numeric boundaries validated', () => {
    expect(createExperiment().arms.map(row => row.id)).toEqual(['none', 'tech', 'tech1'])
    expect(parseCli(['beta-tech-value', '--arms', 'none,tech,reroll-one,reroll-max', '--seeds', '2']).experiment?.arms.map(row => row.id))
      .toEqual(['none', 'tech', 'reroll-one', 'reroll-max'])
    for (const arms of [[], ['tech', 'tech'], ['bad']]) expect(() => createExperiment({ arms })).toThrow()
    for (const args of [['--seeds', '-1'], ['--seed-from', '4294967295', '--seeds', '2'], ['--seats', '0'], ['--seeds', '1.5'], ['extra']]) {
      expect(() => parseCli(['beta-tech-value', ...args])).toThrow()
    }
    expect(parseCli(['beta-tech-value', '--summarize', 'a', 'b', '--summarize', 'c']).directories).toEqual(['a', 'c', 'b'])
    expect(() => parseCli(['beta-tech-value', '--summarize', 'a', '--arms', 'tech'])).toThrow()
  })

  it('ERROR tech-content-isolation seed=1 week=1: runnable arms never perturb catalogue; forbidden literals are not bypassed', () => {
    const content = experimentContent(loadContent('an-phu-beta')), before = structuredClone(content)
    for (const arm of ['none', 'tech', 'tech1', 'reroll-one', 'reroll-max'] as const) {
      const copy = armContent(content, arm)
      expect(copy).toEqual(content); expect(copy).not.toBe(content)
    }
    for (const arm of ['gate-off', 'focus-15'] as const) expect(() => armContent(content, arm)).toThrow(/UNMEASURED/)
    const focus = structuredClone(content)
    Object.assign(focus.tech!.rules, { focusChanceBps: 1500 })
    expect(ContentSchema.safeParse(focus).success).toBe(false)
    const gate = structuredClone(content)
    Object.assign(gate.tech!.rules.star3MinWeek, { weeks26And52: 1 })
    expect(ContentSchema.safeParse(gate).success).toBe(false)
    expect(content).toEqual(before)
  })

  it('ERROR tech-rescore-default seed=1 week=52: raw unrounded inputs reproduce every canonical rank, part and tie-break exactly', () => {
    const checkpoint = fixture(), before = structuredClone(checkpoint)
    expect(rescoreMatch(checkpoint)).toEqual(scoreFinalMatch(checkpoint.input))
    for (const weights of scoringArms) {
      const result = rescoreMatch(checkpoint, weights)
      for (const row of result) {
        const original = checkpoint.canonical.find(peer => peer.companyId === row.companyId)!
        expect(row.v2!.componentsBps).toEqual(original.v2!.componentsBps)
        expect(row.equityVnd).toBe(original.equityVnd)
        expect(Object.values(row.v2!.weightedPartsBps).reduce((sum, value) => sum + value, 0)).toBe(row.scoreBps)
        const bps = weights.split('/').map(value => Number(value) * 100)
        expect(Object.values(row.v2!.weightedPartsBps)).toEqual(Object.values(original.v2!.componentsBps)
          .map((value, index) => Number(BigInt(value) * BigInt(bps[index]) / 10_000n)))
      }
    }
    expect(checkpoint).toEqual(before)
  })

  it('ERROR tech-expense seed=1 week=52: removes liquidation, expenses purchases once, reclassifies operating cash, leaves the trajectory/fees intact', () => {
    const checkpoint = fixture(), before = structuredClone(checkpoint)
    const expected = structuredClone(checkpoint.input)
    expected.companies[0].technologyInvestmentVnd = 0
    expected.weeks[0].companies[0].netProfitVnd -= 12_345_677
    expected.weeks[0].companies[0].operatingCashFlowVnd -= 12_345_677
    const asset = rescoreMatch(checkpoint).find(row => row.companyId === 'player')!
    const expense = rescoreMatch(checkpoint, scoringArms[0], 'expense').find(row => row.companyId === 'player')!
    expect(rescoreMatch(checkpoint, scoringArms[0], 'expense')).toEqual(scoreFinalMatch(expected))
    expect(expense.cumulativeProfitVnd).toBe(asset.cumulativeProfitVnd - 12_345_677)
    expect(expense.equityVnd).toBe(asset.equityVnd - Math.floor(12_345_677 * 0.4))
    expect(expense.technologyLiquidationVnd).toBe(0)
    expect(expense.v2!.seatShareBps).toBe(asset.v2!.seatShareBps)
    expect(checkpoint).toEqual(before)
  })

  it('ERROR tech-checkpoint-roundtrip seed=1 week=52: each finished match survives a later partial shard and merge deduplicates exact overlap', () => {
    const a = directory(), b = directory(), first = fixture('none'), second = fixture('tech')
    const path = writeCheckpoint(a, first)
    writeFileSync(join(a, 'interrupted.match.json.123.partial'), '{')
    expect(mergeCheckpoints([a])).toEqual([first])
    writeCheckpoint(b, second); writeCheckpoint(b, first)
    expect(mergeCheckpoints([a, b])).toEqual([first, second])
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(first)
    expect(writeCheckpoint(a, first)).toBe(path)
    expect(writeCheckpoint(a, { ...first, metadata: { ...first.metadata, startedAt: 'restart' } })).toBe(path)
    expect(readdirSync(a).filter(name => name.endsWith('.match.json'))).toHaveLength(1)
    const report = summarizeCheckpoints(mergeCheckpoints([a, b]))
    expect(report).toContain('B-7 50/20/15/15 asset:')
    expect(report).toContain('B-3 overall: UNMEASURED')
    expect(report).toContain('B-3 max vs one/week (strict paired annual profit): UNMEASURED')
    expect(summarizeCheckpoints(mergeCheckpoints([a]))).toContain('B-7 overall: UNMEASURED')
  })

  it('ERROR tech-summarize-cli seed=1 week=52: direct source entry merges saved shards without simulation', () => {
    const a = directory(), b = directory(), output = directory()
    writeCheckpoint(a, fixture('none')); writeCheckpoint(b, fixture('tech'))
    const stdout = execFileSync(process.execPath, [fileURLToPath(new URL('../src/experiments/beta-tech-value.ts', import.meta.url)),
      '--summarize', a, b, '--output-dir', output], { encoding: 'utf8', timeout: 30_000 })
    expect(stdout).toContain('Finished matches: 2')
    expect(stdout).toContain('B-7 overall: PASS')
    expect(readFileSync(join(output, 'rows.csv'), 'utf8').split('\n')).toHaveLength(210)
    expect(readFileSync(join(output, 'summary.md'), 'utf8')).toContain('B-3 overall: UNMEASURED')
  })

  it('ERROR tech-checkpoint-invalid seed=1 week=52: refuses conflicts, incompatible identities, corrupt data and duplicate/missing rows', () => {
    const a = directory(), b = directory(), original = fixture()
    writeCheckpoint(a, original)
    const conflict = structuredClone(original); conflict.rows[0].stateHash = 'different'
    expect(() => writeCheckpoint(a, conflict)).toThrow('Conflicting checkpoint')
    writeCheckpoint(b, conflict)
    expect(() => mergeCheckpoints([a, b])).toThrow('Conflicting duplicate')
    for (const mutate of [
      (c: TechCheckpoint) => { c.rows.pop() },
      (c: TechCheckpoint) => { c.rows[0] = c.rows[2] },
      (c: TechCheckpoint) => { c.rows[0].profitVnd++ },
      (c: TechCheckpoint) => { c.canonical[0].scoreBps++ },
      (c: TechCheckpoint) => { c.rows[0].techInvestmentVnd = 0.5 },
      (c: TechCheckpoint) => { c.rows[0].seed++ },
    ]) { const invalid = structuredClone(original); mutate(invalid); expect(() => validateCheckpoint(invalid)).toThrow() }
    const incompatible = fixture('none'); incompatible.identity = 'different-content'
    const c = directory(); writeCheckpoint(c, incompatible)
    expect(() => mergeCheckpoints([a, c])).toThrow('incompatible')
    writeFileSync(join(c, 'broken.match.json'), '{')
    expect(() => mergeCheckpoints([c])).toThrow()
  })

  it('ERROR tech-gate-diagnostics seed=1 week=1..52: censored timing retains N, exact 60% fails, and scoring can reverse the B-2 sign', () => {
    const checkpoints = [fixture('none'), fixture('tech'), fixture('reroll-one'), fixture('reroll-max')]
    expect(summarizeCheckpoints(checkpoints)).toContain('B-3 max vs one/week (strict paired annual profit): PASS; 0/1; ties=1')
    const censored = fixture('tech', 2)
    censored.rows.forEach(row => { row.maxStars = Math.min(row.maxStars, 2) })
    expect(summarizeCheckpoints([checkpoints[1], censored])).toContain('tech | 2 | n/a/n/a | 1')
    const early = fixture('tech'); early.rows[0].maxStars = 3
    expect(summarizeCheckpoints([early])).toContain('B-3 release week-10 boundary: FAIL')
    expect(summarizeCheckpoints([early])).toContain('B-3 overall: FAIL')
    expect(summarizeCheckpoints(checkpoints)).toContain('B-7 overall: PASS')
    const reversal = fixture('tech')
    reversal.input.companies[0].technologyInvestmentVnd = 200_000_000
    reversal.rows[0].techInvestmentVnd = 200_000_000
    reversal.canonical = scoreFinalMatch(reversal.input)
    reversal.rows.filter(row => row.week === 52).forEach(row => {
      const ranked = reversal.canonical.find(peer => peer.companyId === row.companyId)!
      row.scoreBps = ranked.scoreBps; row.finalRank = ranked.rank
    })
    expect(summarizeCheckpoints([checkpoints[0], reversal])).toContain('B-7 overall: FAIL')
    expect(summarizeCheckpoints([])).toContain('B-7 overall: UNMEASURED')
    const rerolls = [1, 2, 3, 4, 5].flatMap(seed => {
      const one = fixture('reroll-one', seed), max = fixture('reroll-max', seed)
      if (seed <= 3) {
        max.input.weeks[0].companies[0].netProfitVnd++
        max.rows[0].profitVnd++
        max.canonical = scoreFinalMatch(max.input)
        max.rows.filter(row => row.week === 52).forEach(row => {
          const ranked = max.canonical.find(peer => peer.companyId === row.companyId)!
          row.scoreBps = ranked.scoreBps; row.finalRank = ranked.rank
        })
      }
      return [one, max]
    })
    expect(summarizeCheckpoints(rerolls)).toContain('B-3 max vs one/week (strict paired annual profit): FAIL; 3/5; ties=2; share=0.6000')
  })
})
