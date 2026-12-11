import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { ContentSchema, TechCommandSchema, type Content } from '@tc/contracts'
import { applyTechCommand, validateCommands } from '@tc/sim-core'
import { lockTechCompany } from '../../sim-core/src/tech/lifecycle.ts'
import { equippedFixture } from './b4-equipped.fixture.ts'
import { b4EquippedPlayer, b4Equipment, b4Portfolio } from '../src/b4-equipped-player.ts'
import * as common from '../src/experiments/beta-common.ts'
import { createExperiment as techExperiment } from '../src/experiments/beta-tech-value.ts'
import {
  ablateContent, arms, controlArms, contentHash, createExperiment, parseCli, runAblationExperiment, summary, summarizeAblation, summarizeAblationDirectories,
  type AblationArm,
} from '../src/experiments/beta-ablation.ts'

const content = common.experimentContent(loadContent('an-phu-beta'))
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

function fixture(seed = 1, deltas = [300, -300, 100, 100, 100], seat = 'seat-a', shift = 0, baseScore = 1000): common.BetaRow[] {
  return arms.flatMap((arm, armIndex) => Array.from({ length: 52 }, (_, index): common.BetaRow => {
    const delta = arm === 'base' ? 0 : deltas[armIndex - 1]
    return { arm, seed, sampleSeat: seat, profileShift: shift, week: index + 1, companyId: 'player', profile: 'PLAYER',
      regionId: 'industrial', categoryId: 'C01', priceIndexBps: 10000, gtPacksSold: 0,
      revenueVnd: 1000, profitVnd: index ? 0 : 1000 + delta * 10, cashVnd: 5000,
      marginBps: '', fillBps: '', fillWeightPacks: 0, bankrupt: 0, unpaidWages: 0,
      techInvestmentVnd: 0, techFeesVnd: 0, ownedTech: 0, equippedTech: 0,
      marketplaceRevenueVnd: '', d2cRevenueVnd: '', ownedStoreRevenueVnd: '', finalRank: '', stateHash: 'fixture',
      ...(index === 51 ? { scoreBps: baseScore + delta, tier: 'A', v2ProfitScoreBps: baseScore + delta,
        v2SeatShareScoreBps: 0, v2CapitalScoreBps: 0, v2ResilienceScoreBps: 0 } : {}) }
  }))
}

function restored(arm: AblationArm, changed: Content): Content {
  const copy = structuredClone(changed)
  if (arm === 'no-wms' || arm === 'no-tms') {
    const id = arm === 'no-wms' ? 'wms' : 'tms'
    const original = content.tech!.families.find(row => row.id === id)!
    const family = copy.tech!.families.find(row => row.id === id)!
    if (original.kind !== 'PASSIVE' || family.kind !== 'PASSIVE') throw new Error('ERROR passive fixture seed=none week=0')
    family.stars.forEach((star, i) => star.effects.forEach((effect, j) => { effect.value = original.stars[i]!.effects[j].value }))
  } else if (arm === 'no-synergy') {
    copy.tech!.vendors.forEach((vendor, i) => vendor.thresholds.forEach((tier, j) => tier.effects.forEach((effect, k) => {
      effect.value = content.tech!.vendors[i].thresholds[j].effects[k].value
    })))
  } else if (arm === 'no-pantry') {
    copy.market!.categories.forEach((row, i) => { if (row.pantry) row.pantry.maxWeeks = content.market!.categories[i].pantry!.maxWeeks })
  } else if (arm === 'no-reallocation') {
    copy.market!.categories.forEach((row, i) => {
      if (row.substitution) for (const field of ['sameOutletBps', 'otherOutletBps', 'abandonBps'] as const) {
        row.substitution[field] = content.market!.categories[i].substitution![field]
      }
    })
  }
  return copy
}

const group = (rows: common.BetaRow[], arm: AblationArm, seat = 'ALL') => summarizeAblation(rows).groups.find(row => row.arm === arm && row.seat === seat)!

function controlFixture(seed = 1, jitter = [10, -20, 30], seat = 'seat-a', baseScore = 1000): common.BetaRow[] {
  const rows = fixture(seed, baseScore ? undefined : [0, 0, 0, 0, 0], seat, 0, baseScore)
  return [...rows, ...controlArms.flatMap((arm, i) => rows.filter(row => row.arm === 'base').map(row => ({ ...row, arm,
    ...(row.week === 52 ? { scoreBps: baseScore + (i ? jitter[i - 1] : 0),
      v2ProfitScoreBps: baseScore + (i ? jitter[i - 1] : 0) } : {}) }))) ]
}

const scratch: string[] = []
afterEach(async () => { await Promise.all(scratch.splice(0).map(path => rm(path, { recursive: true, force: true }))) })

function pooledFixture(seed: number, complete = true): common.BetaRow[] {
  return controlFixture(seed).flatMap(row => Array.from({ length: 8 }, (_, slot): common.BetaRow => {
    const rank = slot + 1, jitter = seed === 1 && row.arm.startsWith('jitter-')
    const finalRank = jitter && row.arm === 'jitter-1' && slot < 2 ? 3 - rank
      : jitter && row.arm === 'jitter-3' ? rank % 8 + 1 : rank
    return { scoreBps: '', v2ProfitScoreBps: '', v2SeatShareScoreBps: '', v2CapitalScoreBps: '', v2ResilienceScoreBps: '', tier: '',
      ...row, companyId: slot ? `npc-${slot}` : 'player', profile: slot ? common.profiles[slot - 1] : 'PLAYER',
      finalRank: row.week === 52 ? finalRank : '', exposure: complete ? 'complete' : 'incomplete',
      wmsLive: 1, tmsLive: 1, synergyLive: 1, pantryLive: 0, reallocationLive: 1,
      exposureReason: complete ? '' : 'fixture, "replay"\nfailed', techSchedule: '[{"type":"REROLL_SHOP"}]',
      techPortfolio: '[{"productId":"vin_wms","stars":2}]' }
  }))
}

function shardManifest(rows: common.BetaRow[]) {
  const selected = rows.some(row => row.arm === 'null') ? [...arms, ...controlArms] : [...arms]
  return { name: 'beta-ablation', gitCommit: 'fixture', contractsVersion: 'test', weeks: 52,
    seeds: [...new Set(rows.map(row => row.seed))], seats: [...new Set(rows.map(row => row.sampleSeat))].map(id => ({ id })),
    arms: selected.map(id => ({ id, player: 'service2', b4Equipped: true })), sourceSha256: { runner: 'a'.repeat(64) },
    armManifests: selected.map(arm => ({ arm, gitCommit: 'fixture', contractsVersion: 'test', contentSha256: (arm.startsWith('no-') ? 'b' : 'a').repeat(64),
      effectiveConfig: { events: 'off', risks: 'off' }, playerPolicies: { [arm]: 'b4-equipped' } })) }
}

async function shard(root: string, name: string, rows: common.BetaRow[], manifest = shardManifest(rows)) {
  const directory = join(root, name)
  await mkdir(directory)
  await writeFile(join(directory, 'rows.csv'), common.toBetaCsv(rows))
  await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest))
  return directory
}

async function temporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), 'tc-t403-'))
  scratch.push(directory)
  return directory
}

describe('T403 pooled B-4 summaries', () => {
  it('ERROR signed block effects seed=1..3 week=52: signed percentages, annual sums, shares and deterministic whole-seed intervals', () => {
    const rows = [...fixture(1), ...fixture(2, [0, 0, 0, 0, 0]), ...fixture(3, [-100, 100, -100, -100, -100])]
    const result = summarizeAblation(rows), effect = result.effects.find(row => row.arm === 'no-wms' && row.seat === 'ALL')!
    expect(effect.scoreDeltaPct?.mean).toBeCloseTo(20 / 3)
    expect(effect.scoreDeltaPct).toMatchObject({ median: 0, positiveShare: 1 / 3, negativeShare: 1 / 3, tieShare: 1 / 3,
      seedBlocks: 3, bootstrap95: { mean: [-10, 30], median: [-10, 30] } })
    expect(effect.profitDeltaVnd.mean).toBeCloseTo(2000 / 3)
    expect(effect.profitDeltaVnd).toMatchObject({ median: 0, positiveShare: 1 / 3, negativeShare: 1 / 3, tieShare: 1 / 3,
      bootstrap95: { mean: [-1000, 3000], median: [-1000, 3000] } })
    expect(effect.absoluteScoreChangePct?.median).toBe(10)
    expect(summarizeAblation([...rows].reverse()).effects).toEqual(result.effects)
    expect(summarizeAblation(rows)).toEqual(result)
    const correlated = Array.from({ length: 20 }, (_, index) => [
      ...fixture(1, [0, 0, 0, 0, 0], `seat-${index}`), ...fixture(2, [100, 100, 100, 100, 100], `seat-${index}`),
    ]).flat()
    const block = summarizeAblation(correlated).effects.find(row => row.arm === 'no-wms' && row.seat === 'ALL')!
    // Forty independent-pair draws would concentrate near 5%; two whole seed blocks retain the 0% and 10% endpoints.
    expect(block).toMatchObject({ pairs: 40, seedBlocks: 2, scoreDeltaPct: { mean: 5, median: 5,
      bootstrap95: { mean: [0, 10], median: [0, 10] } } })
    const zero = summarizeAblation(fixture(1, [0, 0, 0, 0, 0], 'seat-a', 0, 0))
    expect(zero.effects[0].scoreDeltaPct).toBeNull()
    expect(zero.effects[0].profitDeltaVnd.bootstrap95.mean).toEqual([0, 0])
  })

  it('ERROR pooled merge seed=1..2 week=1..52: two shards equal one combined raw-row shard, including all NPCs and quoted CSV', async () => {
    const root = await temporaryDirectory(), first = pooledFixture(1), second = pooledFixture(2, false)
    const a = await shard(root, 'a', first), b = await shard(root, 'b', second)
    const combined = await shard(root, 'combined', [...second, ...first].reverse())
    const result = await summarizeAblationDirectories([b, a], join(root, 'pooled'))
    expect(await summarizeAblationDirectories([combined], join(root, 'single'))).toEqual(result)
    expect(await readFile(join(root, 'pooled', 'summary.json'), 'utf8')).toBe(await readFile(join(root, 'single', 'summary.json'), 'utf8'))
    const report = await readFile(join(root, 'pooled', 'summary.md'), 'utf8')
    expect(report).toBe(await readFile(join(root, 'single', 'summary.md'), 'utf8'))
    expect(result.sampling).toMatchObject({ seeds: [1, 2], seedBlocks: 1, scheduledCohorts: 2, eligibleCohorts: 1,
      pairsPerArm: { base: 1, 'no-wms': 1, 'jitter-1': 1 }, bootstrapSeed: 403, bootstrapResamples: 2000 })
    expect(result.noise?.[0]).toMatchObject({ jitterPairs: 3, noisePct: 3 })
    expect(result.jitter?.[0]).toMatchObject({ pairs: 3, seedBlocks: 1, absoluteScoreChangePct: { median: 2, q90: 3, q95: 3,
      bootstrap95: { median: [2, 2], q90: [3, 3], q95: [3, 3] } } })
    expect(result.rankChanges).toContainEqual({ cohort: 'scheduled', seat: 'ALL', role: 'PLAYER', pairs: 6, measuredPairs: 6, changed: 2, changeShare: 1 / 3 })
    expect(result.rankChanges).toContainEqual({ cohort: 'scheduled', seat: 'ALL', role: 'NPC', pairs: 42, measuredPairs: 42, changed: 8, changeShare: 8 / 42 })
    expect(result.rankChanges).toContainEqual({ cohort: 'eligible', seat: 'ALL', role: 'NPC', pairs: 21, measuredPairs: 21, changed: 8, changeShare: 8 / 21 })
    expect(report).toContain('diagnostic, not a gate')
    expect(report).toContain('Signed annual profit delta VND:')
    expect(report).toContain('eligible/scheduled cohorts=1/2')
    const none = summarizeAblation(second)
    expect(none.effects[0].profitDeltaVnd.bootstrap95.mean).toBeNull()
    expect(none.jitter?.[0].absoluteScoreChangePct).toBeNull()
  })

  it('ERROR pooled jitter intervals seed=1..2 week=52: pools raw tails instead of shard quantiles and blocks all salts', () => {
    const result = summarizeAblation([...controlFixture(1), ...controlFixture(2, [100, 200, 300])])
    expect(result.jitter?.[0]).toMatchObject({ pairs: 6, seedBlocks: 2,
      absoluteScoreChangePct: { median: 6.5, q90: 30, q95: 30, bootstrap95: { median: [2, 20], q90: [3, 30], q95: [3, 30] } } })
    expect(result.noise?.[0].noisePct).toBe(30)
    const unknown = summarizeAblation(controlFixture())
    expect(unknown.rankChanges?.find(row => row.role === 'PLAYER')?.changeShare).toBeNull()
  })

  it('ERROR pooled provenance seed=1..2 week=0: refuses mixed commits, hashes, arms, configs and source revisions', async () => {
    const root = await temporaryDirectory(), aRows = pooledFixture(1), bRows = pooledFixture(2)
    const a = await shard(root, 'a', aRows)
    for (const [index, alter] of [
      (m: ReturnType<typeof shardManifest>) => { m.gitCommit = 'other'; m.armManifests.forEach(row => { row.gitCommit = 'other' }) },
      (m: ReturnType<typeof shardManifest>) => { m.armManifests[1].contentSha256 = 'c'.repeat(64) },
      (m: ReturnType<typeof shardManifest>) => { m.arms.pop(); m.armManifests.pop() },
      (m: ReturnType<typeof shardManifest>) => { m.armManifests[0].effectiveConfig.events = 'on' },
      (m: ReturnType<typeof shardManifest>) => { m.sourceSha256.runner = 'c'.repeat(64) },
      (m: ReturnType<typeof shardManifest>) => { m.contractsVersion = 'other' },
    ].entries()) {
      const manifest = shardManifest(bRows); alter(manifest)
      const b = await shard(root, `bad-${index}`, bRows, manifest)
      await expect(summarizeAblationDirectories([a, b], join(root, 'out'))).rejects.toThrow(/ablation-manifest/)
    }
    await expect(readFile(join(root, 'out', 'summary.json'))).rejects.toThrow()
  })

  it('ERROR pooled validation seed=1 week=1..52: refuses duplicates, missing scheduled seeds/NPCs, malformed CSV and unsafe money', async () => {
    const root = await temporaryDirectory(), rows = pooledFixture(1), a = await shard(root, 'a', rows)
    await expect(summarizeAblationDirectories([a, a], join(root, 'out'))).rejects.toThrow(/ablation-duplicate/)
    const schedule = shardManifest(rows); schedule.seeds.push(2)
    const missing = await shard(root, 'missing', rows, schedule)
    await expect(summarizeAblationDirectories([missing], join(root, 'out'))).rejects.toThrow(/ablation-schedule/)
    const npc = await shard(root, 'npc', rows.filter(row => row.arm !== 'jitter-2' || row.companyId !== 'npc-7'))
    await expect(summarizeAblationDirectories([npc], join(root, 'out'))).rejects.toThrow(/ablation-company-pair/)
    const exposure = await shard(root, 'exposure', rows.map(({ exposure: _exposure, ...row }) => row))
    await expect(summarizeAblationDirectories([exposure], join(root, 'out'))).rejects.toThrow(/ablation-exposure/)
    const shifts = await shard(root, 'shifts', [0, 1].flatMap(profileShift => rows.map(row => ({ ...row, profileShift }))))
    await expect(summarizeAblationDirectories([shifts], join(root, 'out'))).rejects.toThrow(/ablation-schedule/)
    const bad = await shard(root, 'bad', rows)
    const csv = await readFile(join(bad, 'rows.csv'), 'utf8')
    for (const invalid of [csv + '"unterminated', csv.replace('arm,seed', 'arm,arm'), csv.replace(',1000,1000,5000,', ',1000,9007199254740992,5000,'),
      csv.replace(',1000,1000,5000,', ',1000,NaN,5000,'), csv.replace(',1000,1000,5000,', ',1000,0.5,5000,')]) {
      expect(invalid).not.toBe(csv)
      await writeFile(join(bad, 'rows.csv'), invalid)
      await expect(summarizeAblationDirectories([bad], join(root, 'out'))).rejects.toThrow()
    }
  })

  it('ERROR pooled CLI seed=1 week=0: accepts variadic/repeated shard flags and dispatches without experiment jobs', async () => {
    expect(parseCli(['beta-ablation', '--summarize', 'a', 'b', '--output-dir', 'out']).summarizeDirs).toEqual(['a', 'b'])
    expect(parseCli(['beta-ablation', '--summarize', 'a', '--summarize', 'b', '--output-dir', 'out']).summarizeDirs).toEqual(['a', 'b'])
    for (const flags of [['--summarize', 'a'], ['--summarize', 'a', '--output-dir', 'out', '--controls'], ['a', '--output-dir', 'out']]) {
      expect(() => parseCli(['beta-ablation', ...flags])).toThrow()
    }
    const root = await temporaryDirectory(), a = await shard(root, 'a', pooledFixture(1)), out = join(root, 'out')
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url)),
      'beta-ablation', '--summarize', a, '--output-dir', out], { encoding: 'utf8', timeout: 30_000 })
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('pooled summary only')
    expect(result.stdout).not.toContain('job ')
    expect(JSON.parse(await readFile(join(out, 'summary.json'), 'utf8')).sampling.seeds).toEqual([1])
  }, 30_000)
})

describe('T400 null and market-jitter controls', () => {
  it('ERROR controls CLI seed=1 week=0: opt-in arms clone unchanged content and default output stays unchanged', () => {
    expect(parseCli(['beta-ablation', '--controls']).experiment.arms.map(arm => arm.id)).toEqual([...arms, ...controlArms])
    expect(createExperiment({ controls: false })).toEqual(createExperiment())
    expect(summarizeAblation(fixture())).not.toHaveProperty('noise')
    expect(summary(fixture())).not.toContain('above noise:')
    for (const arm of controlArms) {
      const clone = ablateContent(content, arm)
      expect(clone).not.toBe(content)
      expect(contentHash(clone)).toBe(contentHash(content))
    }
  })

  it('ERROR b4-null-differs seed=1 week=1..52: detects hash/score differences, missing rows and duplicates on merged data', () => {
    expect(group(controlFixture(), 'null').scoreDeltaBps).toMatchObject({ median: 0, mean: 0, ties: 1 })
    for (const rows of [
      controlFixture().map(row => row.arm === 'null' && row.week === 2 ? { ...row, stateHash: 'different' } : row),
      controlFixture().map(row => row.arm === 'null' && row.week === 52 ? { ...row, scoreBps: 999 } : row),
      controlFixture().filter(row => row.arm !== 'null' || row.week !== 3),
      [...controlFixture(), controlFixture().find(row => row.arm === 'null')!],
    ]) expect(() => summarizeAblation(rows)).toThrow(/ERROR b4-null-differs seed=1 week=/)
  })

  it('ERROR noise arithmetic seed=1..7 week=52: nearest-rank q95, per-seat/ALL, strict max threshold, mechanism-only dominance', () => {
    const one = summarizeAblation(controlFixture())
    expect(one.noise).toEqual([{ seat: 'ALL', jitterPairs: 3, noisePct: 3 }, { seat: 'seat-a', jitterPairs: 3, noisePct: 3 }])
    expect(one.groups.find(row => row.seat === 'ALL' && row.arm === 'no-wms')).toMatchObject({ aboveNoiseRule: 'PASS', shareOfSummedAbsoluteDelta: 1 / 3 })
    expect(one.groups.find(row => row.seat === 'ALL' && row.arm === 'null')).toMatchObject({ scoreRule: 'CONTROL', dominanceRule: 'CONTROL' })
    expect(group(controlFixture(1, [100, 200, 300]), 'no-wms').aboveNoiseRule).toBe('FAIL')
    expect(group(controlFixture(1, [0, 0, 0]).map(row => row.arm === 'no-wms' && row.week === 52
      ? { ...row, scoreBps: 1020, v2ProfitScoreBps: 1020 } : row), 'no-wms').aboveNoiseRule).toBe('FAIL')
    const merged = Array.from({ length: 7 }, (_, i) => controlFixture(i + 1, i === 6 ? [40, 50, 90] : [10, 20, 30])).flat()
    expect(summarizeAblation(merged).noise?.[0]).toMatchObject({ jitterPairs: 21, noisePct: 5 })
    const seats = summarizeAblation([...controlFixture(), ...controlFixture(1, [40, 50, 60], 'seat-b')])
    expect(seats.noise?.map(row => row.noisePct)).toEqual([6, 3, 6])
    expect(summary(controlFixture())).toContain('B-4 ALL no-wms above noise: 30.0000% > max(2 %, 3.0000%): PASS.')
    expect(summarizeAblation(controlFixture(1, [0, 0, 0], 'seat-a', 0)).noise?.[0].noisePct).toBeNull()
    expect(group(controlFixture(1, [0, 0, 0], 'seat-a', 0), 'no-wms').aboveNoiseRule).toBe('UNMEASURED')
    expect(() => summarizeAblation(controlFixture().filter(row => row.arm !== 'jitter-3'))).toThrow(/beta-missing-pair/)
  })

  it('ERROR null replay seed=1 week=1: real equipped null arm has exactly base hashes and replayed commands', () => {
    vi.stubEnv('TC_THREADS', '1')
    const experiment = createExperiment({ player: 'b4-equipped', controls: true, seeds: 1, seats: 1 })
    experiment.arms = experiment.arms.filter(arm => arm.id === 'base' || arm.id === 'null' || arm.id === 'jitter-1')
    expect(experiment.arms.map(arm => arm.rngSalt)).toEqual([undefined, undefined, 'j1'])
    const result = runAblationExperiment(experiment, content,
      { gitCommit: 'fixture', contractsVersion: 'test', startedAt: 'fixture' }, { testWeeks: 1 })
    const comparable = ({ arm: _arm, exposureReason: _reason, ...row }: common.BetaRow) => row
    const base = result.rows.filter(row => row.arm === 'base').map(comparable)
    expect(result.rows.filter(row => row.arm === 'null').map(comparable)).toEqual(base)
    // The salt reaches the match config: same setup, different market draws.
    expect(result.rows.filter(row => row.arm === 'jitter-1').map(row => row.stateHash)).not.toEqual(base.map(row => row.stateHash))
  }, 30_000)

  it('ERROR null runner validation seed=1 week=2: fails loudly before accepting a differing identity run', () => {
    vi.spyOn(common, 'runBetaExperiment').mockImplementation(experiment => ({
      rows: controlFixture().filter(row => row.arm === experiment.arms[0].id).map(row => row.arm === 'null' && row.week === 2
        ? { ...row, stateHash: 'different' } : row), manifest: {} as common.BetaManifest,
    }))
    const experiment = createExperiment({ controls: true })
    experiment.arms = experiment.arms.filter(arm => arm.id === 'base' || arm.id === 'null')
    expect(() => runAblationExperiment(experiment, content,
      { gitCommit: 'fixture', contractsVersion: 'test', startedAt: 'fixture' })).toThrow('ERROR b4-null-differs seed=1 week=2')
  })
})

describe('T397 equipped ablation', () => {
  it('ERROR equipped CLI seed=1 week=0: opt-in only, explicit tech matches historical default', () => {
    expect(parseCli(['beta-ablation', '--player', 'tech']).experiment).toEqual(createExperiment())
    expect(parseCli(['beta-ablation', '--player', 'b4-equipped']).experiment.arms)
      .toEqual(arms.map(id => ({ id, priceIndexBps: 10000, coverDays: 14, player: 'service2', b4Equipped: true })))
    expect(common.BetaPlayerSchema.safeParse('b4-equipped').success).toBe(false)
  })

  it('ERROR paid schedule seed=1 week=1..5: legal purchases, focus, cash, upkeep and identical replay even with zero effects', () => {
    const schedules: import('@tc/contracts').Command[][] = []
    for (const arm of arms) {
      const f = equippedFixture(), variant = ablateContent(f.content, arm), player = f.state.companies[0]!
      const openingCash = player.cash
      let fees = 0
      for (let week = 1; week <= 4; week++) {
        f.state.round = week
        const tech = f.state.techState!.companies[0]!
        const productId = week <= 2 ? 'vin_wms' : 'vin_tms', targetStars = week % 2 ? 1 : 2
        tech.shop.rerollsUsed = 3
        tech.shop.offers = tech.shop.offers.map((offer, index) => index === 1
          ? { offerId: offer.offerId, slot: offer.slot, generatedWeek: week, refreshIndex: 3,
            status: 'AVAILABLE', productId, targetStars: targetStars as 1 | 2, priceVnd: 20_000_000 * targetStars }
          : { offerId: offer.offerId, slot: offer.slot, generatedWeek: week, refreshIndex: 3,
            status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })
        const result = b4EquippedPlayer(f.state, variant, f.config, undefined, 0, arm === 'base' ? undefined : schedules[week - 1])
        expect(validateCommands(f.state, player.id, result.commands, variant, f.config).rejected).toEqual([])
        if (arm === 'base') schedules.push(result.schedule)
        else expect(result.schedule).toEqual(schedules[week - 1])
        const ctx = { seed: 1, content: variant.tech!, durationWeeks: 52 as const, business: { company: player, content: variant } }
        for (const command of result.schedule) {
          const step = applyTechCommand(ctx, f.state.techState!.companies[0]!, TechCommandSchema.parse(command), player.cash)
          f.state.techState!.companies[0] = step.company; player.cash = step.cashVnd
        }
        const locked = lockTechCompany(ctx, f.state.techState!.companies[0]!, player.cash)
        fees += player.cash - locked.cashVnd
        player.cash = locked.cashVnd; f.state.techState!.companies[0] = locked.company
      }
      f.state.round = 5
      const equipment = b4Equipment(f.state, variant, f.config)
      expect(equipment.activeProducts.map(row => ({ productId: row.productId, stars: row.stars }))).toEqual(b4Portfolio)
      expect(equipment.vendors.find(row => row.vendorId === 'vin')?.activeThreshold).toBe(4)
      expect(openingCash - player.cash - fees).toBe(130_000_000)
      expect(fees).toBeGreaterThan(0)
      if (arm === 'no-tms') expect(equipment.activeProducts.some(row => row.familyId === 'tms' && row.stars === 2)).toBe(true)
    }
    expect(schedules.flat().some(command => command.type === 'SET_TECH_FOCUS')).toBe(true)
  })

  it('ERROR reroll seed=1 week=1: real rerolls are capped, paid, and replay failure never selects a replacement offer', () => {
    const f = equippedFixture(), player = f.state.companies[0]!
    f.state.techState!.companies[0]!.shop.offers = f.state.techState!.companies[0]!.shop.offers.map(offer => ({
      offerId: offer.offerId, slot: offer.slot, generatedWeek: 1, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT',
    }))
    const result = b4EquippedPlayer(f.state, f.content, f.config, undefined, 0)
    const rerolls = result.schedule.filter(command => command.type === 'REROLL_SHOP')
    expect(rerolls.length).toBeGreaterThan(0)
    expect(rerolls.length).toBeLessThanOrEqual(3)
    let cash = player.cash, tech = f.state.techState!.companies[0]!, paid = 0
    for (const command of result.schedule) {
      const step = applyTechCommand({ seed: 1, content: f.content.tech!, durationWeeks: 52, business: { company: player, content: f.content } },
        tech, TechCommandSchema.parse(command), cash)
      if (command.type === 'REROLL_SHOP') paid += cash - step.cashVnd
      tech = step.company; cash = step.cashVnd
    }
    expect(paid).toBe(rerolls.length * f.content.tech!.rules.rerollCostVnd)
    const failed = b4EquippedPlayer(f.state, f.content, f.config, undefined, 0,
      [{ type: 'BUY_OFFER', offerId: 'missing-base-offer', equip: true }])
    expect(failed.schedule).toEqual([])
    expect(failed.failure).not.toBe('')
  })

  it('ERROR runner replay seed=1 week=1: base commands reach every variant job with the same seat/seed key', () => {
    const call = vi.spyOn(common, 'runBetaExperiment').mockImplementation((experiment) => ({
      rows: fixture().filter(row => row.arm === experiment.arms[0].id).map(row => ({ ...row,
        techSchedule: JSON.stringify([{ type: 'REROLL_SHOP' }]), exposure: 'incomplete' as const })),
      manifest: {} as common.BetaManifest,
    }))
    runAblationExperiment(createExperiment({ player: 'b4-equipped', seeds: 1, seats: 1 }), content,
      { gitCommit: 'fixture', contractsVersion: 'test', startedAt: 'fixture' }, { testWeeks: 1 })
    expect(call.mock.calls[0][3]).toEqual({ testWeeks: 1 })
    for (const args of call.mock.calls.slice(1)) expect(args[3]?.b4Replay?.['seat-a|1|0'][1]).toEqual([{ type: 'REROLL_SHOP' }])
  })

  it('ERROR exposure failure seed=1 week=1: unfunded/missing offers stay visible, no fallback or free passive purchase', () => {
    const f = equippedFixture()
    f.state.companies[0]!.cash = 0
    const failed = b4EquippedPlayer(f.state, f.content, f.config, undefined, 0,
      [{ type: 'BUY_DIRECT_ACTIVE', productId: 'vin_dms', equip: true }])
    expect(failed).toMatchObject({ complete: false, schedule: [] })
    expect(failed.failure).toContain('surplus')
    vi.stubEnv('TC_THREADS', '1')
    const thin = { ...f.content, startingCashVnd: 0 }
    const run = common.runBetaExperiment(createExperiment({ player: 'b4-equipped', seeds: 1, seats: 1 }), thin,
      { gitCommit: 'fixture', contractsVersion: 'test', startedAt: 'fixture' }, { testWeeks: 1 })
    expect(run.rows.every(row => row.exposure === 'incomplete' && row.exposureReason)).toBe(true)
    expect(run.rows.filter(row => row.profile === 'PLAYER').every(row => row.techPortfolio && row.techSchedule)).toBe(true)
    expect(common.toBetaCsv(run.rows)).toContain('techPortfolio')
  }, 30_000)

  it('ERROR exposure gate seed=1..3 week=1..52: excludes incomplete/short common windows, counts mechanisms and handles zero eligible cohorts', () => {
    const equipped = (seed: number) => fixture(seed).map(row => ({ ...row, exposure: 'complete' as const,
      wmsLive: 1, tmsLive: 1, synergyLive: 1, pantryLive: 0, reallocationLive: 1 }))
    const incomplete = equipped(2).map(row => ({ ...row, exposure: 'incomplete' as const }))
    const short = equipped(3).map(row => ({ ...row, tmsLive: Number(row.week > 27) }))
    const result = summarizeAblation([...equipped(1), ...incomplete, ...short])
    expect(result.exposure).toMatchObject({ cohorts: 3, included: 1, incomplete: 1, insufficient: 1,
      mechanisms: { tms: { commonCohorts: 2 }, pantry: { runs: 0 } } })
    expect(result.groups.find(row => row.arm === 'no-tms' && row.seat === 'ALL')?.pairs).toBe(1)
    expect(summarizeAblation(incomplete)).toMatchObject({ scoreRule: 'UNMEASURED', dominanceRule: 'UNMEASURED' })
    expect(summary(incomplete)).toContain('incomplete=1')
    const boundary = equipped(1).map(row => ({ ...row, tmsLive: Number(row.week >= 27) }))
    expect(summarizeAblation(boundary).exposure?.included).toBe(1)
    const disjoint = equipped(1).map(row => ({ ...row, wmsLive: Number(row.week <= 26), tmsLive: Number(row.week > 26) }))
    expect(summarizeAblation(disjoint).exposure?.included).toBe(0)
  })
})

describe('T354 one-mechanism-off ablations', () => {
  it('ERROR baseline seed=1..2 week=0: exact tech-value seats, seeds, flags and tech policy; no extra treatment controls', () => {
    const experiment = createExperiment(), tech = techExperiment()
    expect(experiment).toMatchObject({ weeks: 52, seeds: tech.seeds, seats: tech.seats, preset: tech.preset, events: 'off', risks: 'off' })
    expect(experiment.arms).toEqual(arms.map(id => ({ ...tech.arms.find(arm => arm.id === 'tech'), id })))
    expect(contentHash(ablateContent(content, 'base'))).toBe(contentHash(content))
  })

  it.each(arms.slice(1))('ERROR content isolation %s seed=none week=0: only declared neutral fields change and input stays immutable', arm => {
    const originalHash = contentHash(content), changed = ablateContent(content, arm)
    expect(contentHash(changed)).not.toBe(originalHash)
    expect(ContentSchema.parse(changed)).toEqual(changed)
    expect(contentHash(restored(arm, changed))).toBe(originalHash)
    expect(contentHash(content)).toBe(originalHash)
    expect(contentHash(common.experimentContent(changed))).toBe(contentHash(changed))
    if (arm === 'no-wms' || arm === 'no-tms') {
      const family = changed.tech!.families.find(row => row.id === (arm === 'no-wms' ? 'wms' : 'tms'))!
      expect(family.kind === 'PASSIVE' && family.stars.every(star => star.effects.every(effect => effect.value === 0))).toBe(true)
    } else if (arm === 'no-synergy') {
      expect(changed.tech!.vendors.every(vendor => vendor.thresholds.every(tier => tier.effects.every(effect => effect.value === 0)))).toBe(true)
    } else if (arm === 'no-pantry') {
      expect(changed.market!.categories.filter(row => row.pantry).every(row => row.pantry!.maxWeeks === 0)).toBe(true)
    } else {
      changed.market!.categories.forEach((row, i) => {
        const before = content.market!.categories[i].substitution!, after = row.substitution!
        expect(after).toEqual({ ...before, sameOutletBps: 0, otherOutletBps: 0,
          abandonBps: before.abandonBps + before.sameOutletBps + before.otherOutletBps })
      })
    }
  })

  it.each(['no-wms', 'no-tms', 'no-synergy', 'no-pantry', 'no-reallocation'] as const)(
    'ERROR missing switch %s seed=none week=0: fail explicitly instead of silently measuring an unchanged arm', arm => {
      const missing = structuredClone(content)
      if (arm === 'no-wms' || arm === 'no-tms' || arm === 'no-synergy') delete missing.tech
      else delete missing.market
      expect(() => ablateContent(missing, arm)).toThrow(/Missing ablation content switch:/)
    })

  it('ERROR summary seed=1..3 week=1..52: paired signed deltas, mean/median, ties, Wilson and sum of absolute gaps', () => {
    const rows = [...fixture(1), ...fixture(2, [0, 0, 0, 0, 0]), ...fixture(3, [-100, 100, -100, -100, -100])]
    const wms = group(rows, 'no-wms')
    expect(wms.scoreBps.median).toBe(1000)
    expect(wms.scoreBps.mean).toBeCloseTo(1066.6666667)
    expect(wms.scoreDeltaBps).toMatchObject({ median: 0, positive: 1, negative: 1, ties: 1, positiveShare: 1 / 3 })
    expect(wms.scoreDeltaBps.mean).toBeCloseTo(200 / 3)
    expect(wms.profitDeltaVnd).toMatchObject({ median: 0, positive: 1, negative: 1, ties: 1 })
    expect(wms.profitDeltaVnd.mean).toBeCloseTo(2000 / 3)
    expect(wms.scoreDeltaBps.signWilson95![0]).toBeCloseTo(0.0615, 4)
    expect(wms.scoreDeltaBps.signWilson95![1]).toBeCloseTo(0.7923, 4)
    expect(wms.profitDeltaVnd.signWilson95).toEqual(wms.scoreDeltaBps.signWilson95)
    expect(wms.absoluteScoreChangePct?.median).toBe(10)
    expect(wms.shareOfSummedAbsoluteDelta).toBeCloseTo(400 / 1400)
    expect(wms).toMatchObject({ scoreRule: 'PASS', dominanceRule: 'PASS' })
    expect(summarizeAblation(rows)).toMatchObject({ scoreRule: 'PASS', dominanceRule: 'PASS' })
    expect(group(rows, 'base')).toMatchObject({ scoreDeltaBps: { median: 0, mean: 0, ties: 3 }, shareOfSummedAbsoluteDelta: 0, scoreRule: 'CONTROL' })
    expect(summary(rows)).toContain('B-4 >2% score rule: PASS; no mechanism >50% of summed absolute score delta: PASS.')
    expect(summary(rows)).toContain('ALL pools correlated seats/shifts')
  })

  it('ERROR grouping seed=1 week=52: seat/seed/shift pairing and input order cannot borrow a different baseline', () => {
    const rows = [...fixture(), ...fixture(1, [30, 40, 50, 60, 70], 'seat-a', 1, 2000),
      ...fixture(1, [40, 50, 60, 70, 80], 'seat-b', 0, 3000), ...fixture(1, [40, 50, 60, 70, 80], 'seat-b', 1, 3000)]
    const result = summarizeAblation(rows)
    expect(summarizeAblation([...rows].reverse())).toEqual({ ...result, pairs: [...result.pairs].reverse() })
    expect(result.pairs.find(row => row.arm === 'no-wms' && row.profileShift === 1)).toMatchObject({ baseScoreBps: 2000, scoreDeltaBps: 30, absoluteScoreChangePct: 1.5 })
    expect(group(rows, 'no-wms', 'seat-b').scoreDeltaBps.mean).toBe(40)
    expect(group(rows, 'no-wms').pairs).toBe(4)
  })

  it('ERROR thresholds seed=1 week=52: >2% is strict and exactly half is allowed; dominance uses score not profit', () => {
    expect(group(fixture(1, [20, 30, 30, 30, 30]), 'no-wms').scoreRule).toBe('FAIL')
    expect(group(fixture(1, [21, 30, 30, 30, 30]), 'no-wms').scoreRule).toBe('PASS')
    const equal = fixture(1, [100, 50, 25, 15, 10]).map(row => row.arm === 'no-wms' ? { ...row, profitVnd: 0 } : row)
    expect(group(equal, 'no-wms')).toMatchObject({ shareOfSummedAbsoluteDelta: 0.5, dominanceRule: 'PASS' })
    expect(group(fixture(1, [101, 50, 25, 15, 10]), 'no-wms').dominanceRule).toBe('FAIL')
    const unchanged = summarizeAblation(fixture(1, [0, 0, 0, 0, 0]))
    expect(unchanged).toMatchObject({ scoreRule: 'FAIL', dominanceRule: 'FAIL' })
    expect(group(fixture(1, [0, 0, 0, 0, 0], 'seat-a', 0, 0), 'no-wms')).toMatchObject({ absoluteScoreChangePct: null, scoreRule: 'UNMEASURED' })
  })

  it('ERROR validation seed=1 week=1..52: incomplete/duplicate/non-v2/unknown data and unsafe money never produce PASS', () => {
    const rows = fixture()
    for (const invalid of [[], rows.slice(1), [...rows, rows[0]], rows.filter(row => row.arm !== 'no-wms'),
      rows.map(row => row.arm === 'base' ? { ...row, tier: undefined } : row),
      rows.map(row => row.arm === 'no-wms' ? { ...row, arm: 'other' } : row),
      rows.map(row => row.week === 52 ? { ...row, v2CapitalScoreBps: undefined } : row),
      rows.map(row => row.week === 52 ? { ...row, v2CapitalScoreBps: 1 } : row),
      rows.map(row => ({ ...row, week: 1.5 })), rows.map(row => ({ ...row, profitVnd: Number.MAX_SAFE_INTEGER }))]) {
      expect(() => summarizeAblation(invalid)).toThrow()
    }
    expect(() => summarizeAblation(rows.map(row => ({ ...row, profitVnd: 0.5 })))).toThrow()
  })

  it('ERROR missing player cohort seed=2 week=1..52: NPC rows cannot hide a missing player seed or seat', () => {
    const missingSeed = fixture(2).map(row => ({ ...row, profile: 'BALANCED' }))
    expect(() => summarizeAblation([...fixture(), ...missingSeed])).toThrow(/ERROR beta-missing-pair.*seed=2/)
    const missingSeat = fixture(1, undefined, 'seat-b').map(row => ({ ...row, profile: 'BALANCED' }))
    expect(() => summarizeAblation([...fixture(), ...missingSeat])).toThrow(/ERROR beta-missing-pair seat=seat-b/)
  })

  it('ERROR large batch seed=1..100 week=1..52: appends rows without spreading them into function arguments', () => {
    const batch = Array<common.BetaRow>(166_400).fill(fixture()[0])
    vi.spyOn(common, 'runBetaExperiment').mockReturnValue({ rows: batch, manifest: {} as common.BetaManifest })
    const result = runAblationExperiment(createExperiment({ seeds: 100, seats: 4 }), content,
      { gitCommit: 'fixture', contractsVersion: 'test', startedAt: '2026-12-05T00:00:00.000Z' })
    expect(result.rows).toHaveLength(batch.length * arms.length)
    expect(result.rows[0]).toBe(batch[0])
    expect(result.rows.at(-1)).toBe(batch.at(-1))
  })

  it('ERROR CLI seed=7..8 week=0: parses seed/seat ranges, 52 weeks, output and explicit/default threads', () => {
    vi.stubEnv('TC_THREADS', undefined)
    expect(parseCli(['beta-ablation']).threads).toBe(2)
    const parsed = parseCli(['beta-ablation', '--seeds', '2', '--seed-from', '7', '--seats', '1', '--seat-from', '2',
      '--threads', '3', '--weeks', '52', '--output-dir', 'results/isolated'])
    expect(parsed).toMatchObject({ threads: 3, outputDir: 'results/isolated', experiment: { seeds: [7, 8], seats: [techExperiment({ seats: 3 }).seats[2]] } })
    vi.stubEnv('TC_THREADS', '4')
    expect(parseCli(['beta-ablation']).threads).toBe(4)
  })

  it.each([['--seeds', '0'], ['--seeds', '1.5'], ['--seeds', '10001'], ['--seed-from', '4294967295', '--seeds', '2'],
    ['--seats', '0'], ['--seat-from', '100'], ['--threads', '0'], ['--threads', 'NaN'], ['--weeks', '12'],
    ['--player', 'baseline'], ['--output-dir', '']])('ERROR invalid CLI %j seed=none week=0: rejects unsupported flags/ranges', (...flags) => {
    expect(() => parseCli(['beta-ablation', ...flags])).toThrow()
  })

  it('ERROR dispatch seed=none week=0: registered CLI rejects invalid threads before running matches', () => {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url)), 'beta-ablation', '--threads', '0'],
      { encoding: 'utf8', timeout: 30_000 })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('ERROR experiment:')
    expect(result.stderr).not.toContain('ERR_MODULE_NOT_FOUND')
    expect(result.stdout).not.toContain('job ')
  }, 30_000)

  it('ERROR runner seed=1 week=1: canonical runner receives each content variant with identical policy and preserves manifests', () => {
    const call = vi.spyOn(common, 'runBetaExperiment').mockImplementation((experiment, base, metadata) => ({
      rows: fixture().filter(row => row.arm === experiment.arms[0].id),
      manifest: { ...metadata, name: experiment.name, contentSha256: contentHash(common.experimentContent(base)) } as common.BetaManifest,
    }))
    const experiment = createExperiment({ seeds: 1, seats: 1 })
    const metadata = { gitCommit: 'fixture', contractsVersion: 'test', startedAt: '2026-12-05T00:00:00.000Z' }
    const result = runAblationExperiment(experiment, content, metadata, { testWeeks: 1 })
    expect(call).toHaveBeenCalledTimes(6)
    call.mock.calls.forEach(([received, base, receivedMetadata, options], index) => {
      expect(received).toEqual({ ...experiment, arms: [experiment.arms[index]] })
      expect(contentHash(base)).toBe(contentHash(ablateContent(content, arms[index])))
      expect(receivedMetadata).toEqual(metadata)
      expect(options).toEqual({ testWeeks: 1 })
      expect(result.manifest.armManifests[index]).toMatchObject({ arm: arms[index], contentSha256: contentHash(base) })
    })
    expect(result.rows).toHaveLength(6 * 52)
  })
})
