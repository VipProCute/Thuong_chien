import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import * as common from '../src/experiments/beta-common.ts'
import { createEvaluator, measure, objective, parameterSpace, readJournal, runCli, sampleCandidate, shareReport, tunerConfig, tuneProfiles,
  type Measurement, type Tuning } from '../src/experiments/beta-tune-profiles.ts'

const participants = ['PLAYER', ...common.profiles]
const directories: string[] = []
const directory = () => { const path = mkdtempSync(join(tmpdir(), 't363-')); directories.push(path); return path }
const config = tunerConfig({ candidates: 4, trainSeeds: [1, 2], heldoutSeeds: [1001] })
const content = loadContent('an-phu-beta')
const sourceHash = 'a'.repeat(64)
function measurement(wins = [30, 10, 10, 10, 10, 10, 10, 10]): Measurement {
  return Object.fromEntries(participants.map((profile, index) => [profile,
    { wins: wins[index], appearances: 100, outright: wins[index], coWins: wins[index], bankrupt: 0 }])) as Measurement
}
const losing = () => measurement([10, 10, 10, 10, 50, 0, 0, 10])
const evaluator = (tuning: Tuning) => Object.keys(tuning).length ? measurement() : losing()
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); for (const path of directories.splice(0)) rmSync(path, { recursive: true, force: true }) })

function rows(): common.BetaRow[] {
  return Array.from({ length: 52 }, (_, index) => participants.map((profile, slot): common.BetaRow => ({
    arm: 'p100-c14', seed: 1, week: index + 1, sampleSeat: 'industrial-C01', profileShift: 0, companyId: `company-${slot}`, profile,
    regionId: 'industrial', categoryId: 'C01', priceIndexBps: 10000, gtPacksSold: 0, revenueVnd: 0, profitVnd: 0, cashVnd: 0,
    marginBps: '', fillBps: '', fillWeightPacks: 0, bankrupt: slot === 7 && index === 10 ? 1 : 0, unpaidWages: 0,
    techInvestmentVnd: 0, techFeesVnd: 0, ownedTech: 0, equippedTech: 0, marketplaceRevenueVnd: '', d2cRevenueVnd: '', ownedStoreRevenueVnd: '',
    finalRank: index === 51 ? slot < 2 ? 1 : slot + 1 : '', stateHash: 'fixture',
  }))).flat()
}

describe('T363 profile tuner', () => {
  it('ERROR tuner-objective seed=fixture week=52: sums linear band distances for every profile and sensible player', () => {
    expect(objective(measurement())).toBe(0)
    expect(objective(losing())).toBeCloseTo(0.3, 12)
    expect(() => objective(measurement([30, 10, 10, 10, 10, 10, 10, 9]))).toThrow()
    const malformed = measurement(); malformed.PLAYER.outright = 31
    expect(() => objective(malformed)).toThrow()
  })

  it('ERROR tuner-sampling seed=363 week=0: deterministic bounded overrides touch only requested profiles', () => {
    const baseline: Tuning = { COST_LEADER: { safetyWeeks: 5 }, BRAND_BUILDER: { newsTrust: 0.25 } }
    const first = sampleCandidate(363, 1, ['BRAND_BUILDER', 'LEAN_OPERATOR'], baseline)
    expect(first).toEqual(sampleCandidate(363, 1, ['LEAN_OPERATOR', 'BRAND_BUILDER'], baseline))
    expect(first).not.toEqual(sampleCandidate(363, 2, ['BRAND_BUILDER', 'LEAN_OPERATOR'], baseline))
    expect(first.COST_LEADER).toEqual(baseline.COST_LEADER)
    expect(first.BRAND_BUILDER?.newsTrust).toBe(0.25)
    expect(baseline.BRAND_BUILDER).toEqual({ newsTrust: 0.25 })
    for (let index = 0; index < 20; index++) {
      const tuning = sampleCandidate(363, index, ['BRAND_BUILDER'])
      for (const [key, choices] of Object.entries(parameterSpace)) expect(choices).toContainEqual(tuning.BRAND_BUILDER![key as keyof typeof parameterSpace])
    }
  })

  it('ERROR tuner-seeds seed=1,1001 week=0: validates declared disjoint seed sets and nonduplicated public-best samples', () => {
    expect(() => tunerConfig({ trainSeeds: [1, 2], heldoutSeeds: [2, 3] })).toThrow(/disjoint/)
    expect(() => tunerConfig({ trainSeeds: [1, 1], heldoutSeeds: [1001] })).toThrow(/unique/)
    expect(() => tunerConfig({ trainSeeds: [1, 2], heldoutSeeds: [1001, 1001] })).toThrow()
    expect(() => tunerConfig({ trainSeeds: [1, 2], heldoutSeeds: [1001], seats: 2 })).toThrow(/one sample/)
    expect(() => tunerConfig({ trainSeeds: [1, 0x1_0000_0000], heldoutSeeds: [1001] })).toThrow()
  })

  it('ERROR tuner-wins seed=1 week=52: canonical tied ranks split once per complete match, Wilson brackets fractional ties', () => {
    const result = measure(rows(), [1], 1)
    expect(result.PLAYER).toEqual({ wins: 0.5, appearances: 1, outright: 0, coWins: 1, bankrupt: 0 })
    expect(result.BALANCED.bankrupt).toBe(1)
    expect(Object.values(result).reduce((sum, row) => sum + row.wins, 0)).toBe(1)
    const report = shareReport(result)
    expect(report.PLAYER.share).toBe(0.5)
    expect(report.PLAYER.wilson95).toEqual([0, 1])
    expect(() => measure(rows().slice(1), [1], 1)).toThrow(/incomplete/)
    expect(() => measure(rows(), [2], 1)).toThrow(/tuner-seed/)
    expect(() => measure(rows(), [1], 2)).toThrow(/tuner-matches/)
    const invalid = rows(); invalid.find(row => row.week === 52)!.finalRank = ''
    expect(() => measure(invalid, [1], 1)).toThrow(/Invalid canonical/)
  })

  it('ERROR tuner-resume seed=1,2,1001 week=52: interrupted/resumed halving matches uninterrupted and never trains on held-out', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const completeDirectory = directory(), splitDirectory = directory()
    const completeCalls: { tuning: Tuning; seeds: number[] }[] = []
    const complete = await tuneProfiles({ directory: completeDirectory, config, content, sourceHash }, (tuning, seeds) => {
      completeCalls.push({ tuning, seeds }); return evaluator(tuning)
    })
    let calls = 0
    await expect(tuneProfiles({ directory: splitDirectory, config, content, sourceHash }, tuning => {
      if (++calls === 4) throw new Error('interrupted')
      return evaluator(tuning)
    })).rejects.toThrow('interrupted')
    const checkpoint = join(splitDirectory, 'checkpoint.jsonl')
    const saved = readJournal(checkpoint)
    expect(saved.records).toHaveLength(3)
    expect(saved.records.every(row => row.phase !== 'heldout')).toBe(true)
    appendFileSync(checkpoint, '{"kind":"evaluation","broken":"é')
    const resumedCalls: number[][] = []
    const resumed = await tuneProfiles({ directory: splitDirectory, config, content, sourceHash, resume: true }, (tuning, seeds) => {
      resumedCalls.push(seeds); return evaluator(tuning)
    })
    expect(resumed).toEqual(complete)
    expect(resumedCalls).toHaveLength(completeCalls.length - 3)
    expect(readFileSync(checkpoint, 'utf8')).toBe(readFileSync(join(completeDirectory, 'checkpoint.jsonl'), 'utf8'))
    const records = readJournal(checkpoint).records
    expect(records.at(-1)?.phase).toBe('heldout')
    expect(records.filter(row => row.phase === 'heldout')).toHaveLength(1)
    expect(records.slice(0, -1).every(row => row.seeds.every(seed => config.trainSeeds.includes(seed)))).toBe(true)
    expect(records.at(-1)?.tuning).toEqual(resumed.npcV3ProfileTuning)
    expect(records.at(-1)?.seeds).toEqual(config.heldoutSeeds)
    const noEvaluation = vi.fn(() => { throw new Error('must reuse') })
    expect(await tuneProfiles({ directory: splitDirectory, config, content, sourceHash, resume: true }, noEvaluation)).toEqual(complete)
    expect(noEvaluation).not.toHaveBeenCalled()
    await expect(tuneProfiles({ directory: splitDirectory, config, content, sourceHash }, noEvaluation)).rejects.toThrow(/EEXIST/)
  })

  it('ERROR tuner-safety seed=1,2 week=52: rejects changed source/config/content and corrupt complete journal rows before evaluation', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const path = directory(), input = { directory: path, config, content, sourceHash }
    await tuneProfiles(input, evaluator)
    const noEvaluation = vi.fn(() => measurement())
    for (const change of [{ sourceHash: 'b'.repeat(64) }, { config: { ...config, rngSeed: 99 } }, { content: { ...content, startingCashVnd: content.startingCashVnd + 1 } }]) {
      await expect(tuneProfiles({ ...input, ...change, resume: true }, noEvaluation)).rejects.toThrow(/differs/)
    }
    expect(noEvaluation).not.toHaveBeenCalled()
    const checkpoint = join(path, 'checkpoint.jsonl'), original = readFileSync(checkpoint, 'utf8')
    appendFileSync(checkpoint, '{invalid}\n')
    expect(() => readJournal(checkpoint)).toThrow()
    writeFileSync(checkpoint, original.replace('"candidate":0', '"candidate":99'))
    await expect(tuneProfiles({ ...input, resume: true }, noEvaluation)).rejects.toThrow(/evaluation 0 differs/)
  })

  it('ERROR tuner-baseline seed=1,2 week=52: never replaces a fully measured baseline with a worse candidate', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const result = await tuneProfiles({ directory: directory(), config, content, sourceHash }, tuning =>
      Object.keys(tuning).length ? losing() : measurement([20, 0, 10, 10, 30, 10, 10, 10]))
    expect(result.candidate).toBe(0)
    expect(result.npcV3ProfileTuning).toEqual({})
  })

  it('ERROR tuner-in-band seed=1,2,1001 week=52: keeps unchanged profiles and evaluates only baseline when no NPC misses', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const path = directory(), calls: Tuning[] = []
    const result = await tuneProfiles({ directory: path, config, content, sourceHash }, tuning => {
      calls.push(tuning); return measurement()
    })
    expect(result.tunedProfiles).toEqual([])
    expect(result.npcV3ProfileTuning).toEqual({})
    expect(calls.every(tuning => Object.keys(tuning).length === 0)).toBe(true)
    expect(readJournal(join(path, 'checkpoint.jsonl')).records.filter(row => row.phase === 'heldout')).toHaveLength(1)
  })

  it('ERROR tuner-wiring seed=1 week=52: reuses strength seat sampling, v2 scoring, service2 and seven rotations', () => {
    const fixture = rows()
    const spy = vi.spyOn(common, 'runBetaExperiment').mockReturnValue({ rows: fixture, manifest: {} as common.BetaManifest })
    const oneSeedConfig = { ...config, trainSeeds: [1, 2], seats: 1 }
    // Match count includes all seven counterbalanced profile rotations.
    spy.mockReturnValue({ rows: common.profiles.flatMap((_, index) => fixture.map(row => ({ ...row, profileShift: index }))), manifest: {} as common.BetaManifest })
    const evaluate = createEvaluator(oneSeedConfig, content)
    evaluate({ BRAND_BUILDER: { safetyWeeks: 2 } }, [1])
    const [experiment, base] = spy.mock.calls[0]!
    expect(experiment).toMatchObject({ name: 'beta-tune-profiles', seeds: [1], weeks: 52, npcModel: 'utility-v3', playerSeat: 'public-best', rotateProfiles: true,
      arms: [{ id: 'p100-c14', player: 'service2', priceIndexBps: 10000, coverDays: 14 }] })
    expect(base.scoringV2).toEqual(content.scoringV2)
    expect(base.npcV3ProfileTuning).toEqual({ BRAND_BUILDER: { safetyWeeks: 2 } })
    expect(() => createEvaluator(config, { ...content, scoringV2: undefined })).toThrow(/v2/)
  })

  it('ERROR tuner-cli seed=fixture week=0: dispatch is wired and invalid options never evaluate matches', async () => {
    expect(readFileSync(new URL('../src/experiment-cli.ts', import.meta.url), 'utf8')).toContain("if (process.argv[2] === 'beta-tune-profiles')")
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const spy = vi.spyOn(common, 'runBetaExperiment')
    const original = process.exitCode
    try {
      for (const args of [['--train-seeds', '1,2', '--heldout-seeds', '2'], ['--threads', '5'], ['--candidates', 'oops'], ['--resume', directory(), '--candidates', '4']]) {
        process.exitCode = undefined
        await runCli(['beta-tune-profiles', ...args])
        expect(process.exitCode).toBe(1)
      }
      expect(spy).not.toHaveBeenCalled()
    } finally { process.exitCode = original }
  })
})
