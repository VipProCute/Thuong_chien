import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { Worker } from 'node:worker_threads'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { OnlineOrderSchema, type CompanyChannelState, type LedgerEntry, type MatchState, type OnlineOrder, type TechOwnedProduct } from '@tc/contracts'
import { createInitialState, resolveWeek, roundCommands, startMatch, validateCommands } from '@tc/sim-core'
import { channelPlayer, recordOnlineHistory, type ChannelBuild, type OnlinePolicyHistory } from '../src/channel-player.ts'
import { servicePlayer } from '../src/service-player.ts'
import { BETA_PRESET, matchConfig } from '../src/match.ts'
import { eligibleSeats, experimentContent } from '../src/experiments/beta-common.ts'
import { arms, b10Arms, channelSiteRows, createChannelResolver, createExperiment, finalizedOnlineOrders, onlineKindEvidence, paybackWeek, runChannelArm, runCli, smallOrderEvidence, summarizeB10Channels, summarizeChannelDirectories, summarizeChannels, writeChannelRun, type ChannelRow } from '../src/experiments/beta-channels.ts'

vi.mock('node:worker_threads', async importOriginal => ({
  ...await importOriginal<typeof import('node:worker_threads')>(), Worker: vi.fn(),
}))

const beta = experimentContent(loadContent('an-phu-beta'))
const config = matchConfig(1, beta, BETA_PRESET.model, 'utility-v3', 'off', 'neutral', 'integer', 'v2', 52)
function ready(content = beta): MatchState {
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  state.round = 5; state.companies[0].cash = 1_000_000_000
  const tech = state.techState!.companies[0]
  tech.shop.week = 5
  tech.everOwnedActiveFamilies = ['dms', 'erp']
  tech.products = (['dms', 'erp', 'tms', 'crm'] as const).map(familyId => {
    const product = content.tech!.products.find(row => row.familyId === familyId && row.enabled)!
    const family = content.tech!.families.find(row => row.id === familyId)!
    return { productId: product.id, familyId, vendorId: product.vendorId, stars: 2, equipped: true,
      purchasePaymentsVnd: [family.basePriceVnd, family.basePriceVnd * 2], lastUpkeepWeek: 4,
      suspendedFromWeek: null, arrears: [] } satisfies TechOwnedProduct
  })
  return state
}

function b10Row(arm: typeof b10Arms[number], seed: number, profitVnd: number, categoryId = 'C03'): ChannelRow {
  return { seat: `industrial-${categoryId}`, arm, seed, weeks: 1, profitVnd, minCashVnd: 100, minCashWeek: 0,
    allSitesOpenWeek: null, storeWagesVnd: 0, gtUnlockWeek: 1, ownedUnlockWeek: null,
    marketplaceUnlockWeek: arm === 'gt-marketplace' ? 1 : null, d2cUnlockWeek: arm === 'gt-d2c' ? 1 : null,
    onlineEligible: true, channelCapexVnd: 0, channelFeesVnd: 0, channelContributionVnd: 0, onlineContributionVnd: 0,
    endingCashVnd: 100, equippedPortfolio: '', siteBids: 0, unsignedSiteBids: 0, techCapexVnd: 0, techFeesVnd: 0,
    paybackWeek: null, bankrupt: false, scoreV2Bps: null, rank: null, onlineOrders: 0, smallOnlineOrders: 0,
    smallOnlineLosses: 0, valueSmallOnlineOrders: 0, valueSmallOnlineLosses: 0,
    worstSmallOrderProfitVnd: null, worstSmallOrderFreightVnd: null, blockers: '' }
}

describe('T398 B-10 channel wiring', () => {
  it('ERROR T408 options seed=1 week=0: force-open is a strict B-10-only opt-in with unchanged absent/false shape', () => {
    for (const b10 of [false, true]) {
      expect(createExperiment({ b10, forceOpen: false }, beta)).toEqual(createExperiment({ b10 }, beta))
      expect(createExperiment({ b10 }, beta)).not.toHaveProperty('forceOpen')
    }
    expect(createExperiment({ b10: true, forceOpen: true }, beta)).toEqual({ ...createExperiment({ b10: true }, beta), forceOpen: true })
    expect(() => createExperiment({ forceOpen: true }, beta)).toThrow('--force-open requires B-10')
    expect(() => createExperiment({ b10: false, forceOpen: true }, beta)).toThrow('--force-open requires B-10')
    expect(() => createExperiment({ b10: true, forceOpen: 'true' as unknown as boolean }, beta)).toThrow()
    const seat = createExperiment({}, beta).seats[0]!
    expect(() => runChannelArm(beta, seat, 1, 'gt-only', 1, false, true)).toThrow('--force-open requires B-10')
    expect(() => runChannelArm(beta, seat, 1, 'gt-marketplace', 1, false, true)).toThrow('--force-open requires B-10')
    expect(() => runChannelArm(beta, seat, 1, 'hybrid', 1, true, true)).toThrow('--force-open requires a B-10 arm')
  })

  it('ERROR B10 selection seed=1 week=0: intersects public eligibility and offered Hợp seats, one region per category', () => {
    const experiment = createExperiment({ b10: true }, beta), offered = eligibleSeats(beta)
    const expected = ['C03', 'C05', 'C16', 'C17', 'C18', 'C19', 'C20'].filter(categoryId =>
      beta.channels!.onlineSkuEligibility.some(row => row.categoryId === categoryId && row.onlineAllowed
        && (categoryId !== 'C05' || row.packClass === 'LARGE')) && offered.some(seat => seat.categoryId === categoryId))
    expect(experiment).toMatchObject({ mode: 'b10', arms: ['gt-only', 'gt-marketplace', 'gt-d2c'] })
    expect(experiment.seats.map(seat => seat.categoryId)).toEqual(expected)
    expect(experiment.seats).toEqual(expected.map(categoryId => offered.find(seat => seat.categoryId === categoryId)))
    expect(new Set(experiment.seats.map(seat => seat.categoryId)).size).toBe(experiment.seats.length)
    expect(createExperiment({ b10: true, seats: [experiment.seats[0]!.id], seeds: 2, seedFrom: 7 }, beta).seeds).toEqual([7, 8])
    const changed = structuredClone(beta)
    changed.regions.find(row => row.id === experiment.seats[0]!.regionId)!.open = false
    for (const row of changed.channels!.onlineSkuEligibility) {
      if (row.categoryId === 'C03') row.onlineAllowed = false
      if (row.categoryId === 'C05') row.onlineAllowed = row.packClass === 'STANDARD'
    }
    const dynamic = createExperiment({ b10: true }, changed)
    expect(dynamic.seats.some(seat => seat.categoryId === 'C03' || seat.categoryId === 'C05')).toBe(false)
    expect(dynamic.seats.every(seat => seat.regionId !== experiment.seats[0]!.regionId)).toBe(true)
    expect(() => createExperiment({ b10: true, seats: [createExperiment({}, beta).seats[0]!.id] }, beta)).toThrow('Hợp')
    expect(() => createExperiment({ b10: true, seats: [eligibleSeats(changed).find(row => row.categoryId === 'C05')!.id] }, changed)).toThrow('Hợp')
    const duplicateCategory = offered.filter(seat => seat.categoryId === experiment.seats[0]!.categoryId).slice(0, 2)
    expect(() => createExperiment({ b10: true, seats: duplicateCategory.map(seat => seat.id) }, beta)).toThrow('one seat per category')
    changed.regions.forEach(row => { row.open = false })
    expect(() => createExperiment({ b10: true }, changed)).toThrow('Hợp')
  })

  it('ERROR B10 paired summary seed=1 week=1: strict wins, incremental median, losses and per-arm/any-online non-dominance', () => {
    const rows = [1, 2, 3].flatMap(seed => b10Arms.map(arm => b10Row(arm, seed,
      arm === 'gt-only' ? 100 : arm === 'gt-marketplace' ? [110, 90, 100][seed - 1]! : [90, 120, 130][seed - 1]!)))
    Object.assign(rows.find(row => row.arm === 'gt-marketplace' && row.seed === 1)!, {
      onlineOrders: 3, smallOnlineOrders: 2, smallOnlineLosses: 1, valueSmallOnlineOrders: 1, valueSmallOnlineLosses: 1,
      trialWeeks: 6, closedAfterTrial: true, worstSmallOrderProfitVnd: -15, worstSmallOrderFreightVnd: 40,
      marketplaceOrders: 3, marketplaceRevenueVnd: 200, marketplaceCogsVnd: 100, marketplaceFeesVnd: 40,
      openingRejection: 'w1:unit-loss; w2:payback; w3:payback', admittedSkus: 'sku-b sku-a' })
    const summary = summarizeB10Channels(rows, 1)
    expect(summary.categories).toHaveLength(1)
    expect(summary.categories[0]).toMatchObject({ categoryId: 'C03', seat: 'industrial-C03', seeds: [1, 2, 3],
      anyOnlineWinsVsGt: 3, anyOnlineBeatsGtEverySeed: true })
    expect(summary.categories[0]!.arms[0]).toMatchObject({ arm: 'gt-marketplace', pairedSeeds: 3, pairedWinsVsGt: 1,
      pairedWinShareVsGt: 1 / 3, medianIncrementalProfitVnd: 0, beatsGtEverySeed: false, onlineOrders: 3,
      smallOnlineOrders: 2, smallOnlineLosses: 1, worstSmallOrderProfitVnd: -15, worstSmallOrderFreightVnd: 40 })
    expect(summary.categories[0]!.arms[1]).toMatchObject({ pairedWinsVsGt: 2, medianIncrementalProfitVnd: 20,
      beatsGtEverySeed: false, worstSmallOrderProfitVnd: null, worstSmallOrderFreightVnd: null })
    expect(summary.nonDominance).toMatchObject({ noOnlineArmBeatsGtEverySeed: true, noAnyOnlineBeatsGtEverySeed: false })
    expect(summary.telemetry.map(row => row.arm)).toEqual(b10Arms)
    expect(summary.telemetry[1]).toMatchObject({ marketplaceOrders: 3, d2cOrders: 0, marketplaceRevenueVnd: 200,
      marketplaceCogsVnd: 100, marketplaceFeesVnd: 40, admittedSkus: 'sku-a sku-b',
      smallOrderThresholdVnd: 100_000, smallOnlineOrders: 2, smallOnlineLosses: 1,
      valueSmallOnlineOrders: 1, valueSmallOnlineLosses: 1, trialWeeks: 6, closedAfterTrial: 1,
      openingRejections: { 'no-tech': 0, cash: 0, 'unit-loss': 1, 'no-demand': 0, 'no-stock-fit': 0, payback: 2 } })
    expect(summary.categories[0]!.arms[0]).toMatchObject(summary.telemetry[1]!)
    expect(summary.telemetry[0]).toMatchObject({ marketplaceOrders: 0, d2cOrders: 0, admittedSkus: '' })
    const ties = rows.map(row => ({ ...row, profitVnd: 100 }))
    expect(summarizeB10Channels(ties, 1).nonDominance).toMatchObject({ noOnlineArmBeatsGtEverySeed: true, noAnyOnlineBeatsGtEverySeed: true })
    const dominance = rows.map(row => ({ ...row, profitVnd: row.arm === 'gt-marketplace' ? 101 : 100 }))
    expect(summarizeB10Channels(dominance, 1).nonDominance).toMatchObject({ noOnlineArmBeatsGtEverySeed: false, noAnyOnlineBeatsGtEverySeed: false })
    const categories = summarizeB10Channels([...rows, ...ties.map(row => ({ ...row, seat: 'industrial-C16' }))], 1)
    expect(categories.categories).toHaveLength(2)
    expect(categories.categories[1]!.anyOnlineBeatsGtEverySeed).toBe(false)
    expect(() => summarizeB10Channels(rows.slice(1), 1)).toThrow('Missing paired')
    expect(() => summarizeB10Channels([...rows, rows[0]!], 1)).toThrow('duplicate')
    expect(() => summarizeB10Channels([...rows, ...rows.map(row => ({ ...row, seat: 'residential-C03', seed: row.seed + 3 }))], 1)).toThrow('one seat per category')
    expect(summarizeB10Channels(rows.map(row => ({ ...row, seat: 'custom' })), 1,
      [{ id: 'custom', categoryId: 'C03', regionId: 'industrial' }]).categories[0]!.categoryId).toBe('C03')
    expect(() => summarizeB10Channels(rows.map(row => ({ ...row, seat: 'custom' })), 1)).toThrow('identify')
    expect(() => summarizeB10Channels(b10Arms.map(arm => b10Row(arm, 1, arm === 'gt-only' ? -Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER)), 1)).toThrow()
    const groups = summarizeChannels(rows, 1, b10Arms).filter(group => group.seat === 'ALL')
    expect(groups.map(group => group.realizedBuilds)).toEqual([3, 3, 3])
    const unopened = rows.map(row => ({ ...row, marketplaceUnlockWeek: row.arm === 'gt-d2c' ? 1 : null,
      d2cUnlockWeek: row.arm === 'gt-marketplace' ? 1 : null, ownedUnlockWeek: 1 }))
    expect(summarizeChannels(unopened, 1, b10Arms).filter(group => group.seat === 'ALL').map(group => group.realizedBuilds)).toEqual([3, 0, 0])
  })

  it('ERROR T408 CLI seed=1 week=0: wires the boolean flag into manifest, fingerprint and workers without real simulations', async () => {
    const directory = await mkdtemp(join(tmpdir(), 't408-cli-')), argv = process.argv, exitCode = process.exitCode
    const seat = createExperiment({ b10: true }, beta).seats[0]!
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('TC_THREADS', '1')
    const launches: { source: string; forceOpen?: true; b10: boolean }[] = []
    const jobs: ChannelBuild[] = []
    vi.mocked(Worker).mockImplementation(function (source, options) {
      const { forceOpen, b10 } = options!.workerData as { forceOpen?: true; b10: boolean }
      launches.push({ source: String(source), forceOpen, b10 })
      const worker = new EventEmitter()
      return Object.assign(worker, {
        postMessage(job: { seat: typeof seat; seed: number; arm: typeof b10Arms[number] }) {
          jobs.push(job.arm)
          const row: ChannelRow = { ...b10Row(job.arm, job.seed, 100, job.seat.categoryId), seat: job.seat.id, weeks: 52,
            ...(forceOpen && job.arm !== 'gt-only' ? { forcedOpen: true as const } : {}) }
          const traces = Array.from({ length: 52 }, (_, index) => ({ ...row, weeks: index + 1, week: index + 1,
            weeklyProfitVnd: 0, cashVnd: 100, stateHash: 'mock-worker', ownedRevenueVnd: 0, ownedPacks: 0,
            ownedCogsVnd: 0, ownedSpoilageVnd: 0, ownedFixedVnd: 0, ownedShelfPacks: 0, salesStaff: 0, payrollVnd: 0 }))
          queueMicrotask(() => worker.emit('message', { result: { row, traces, siteTraces: [] } }))
        },
        terminate: async () => 0,
      }) as unknown as Worker
    })
    try {
      const manifests: { fingerprint: string; forceOpen?: true; measurement: { policy: string; online: string } }[] = []
      for (const forceOpen of [false, true]) {
        process.exitCode = 0
        const output = join(directory, forceOpen ? 'forced' : 'default')
        process.argv = [argv[0]!, argv[1]!, 'beta-channels', '--b10', '--seats', seat.id, '--output-dir', output,
          ...(forceOpen ? ['--force-open'] : [])]
        await runCli()
        expect(error).not.toHaveBeenCalled()
        expect(process.exitCode).toBe(0)
        const manifest = JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8'))
        manifests.push(manifest)
        expect(manifest.completedRuns).toBe(3)
        if (forceOpen) expect(manifest.forceOpen).toBe(true)
        else expect(manifest).not.toHaveProperty('forceOpen')
      }
      expect(launches.map(row => row.forceOpen)).toEqual([undefined, true])
      expect(launches.every(row => row.b10 && row.source.includes('52, workerData.b10, workerData.forceOpen)'))).toBe(true)
      expect(jobs).toEqual([...b10Arms, ...b10Arms])
      expect(manifests[1]!.fingerprint).not.toBe(manifests[0]!.fingerprint)
      expect(manifests[1]!.measurement.policy).toContain('One bounded forced trial')
      expect(manifests[1]!.measurement.policy).toContain('T404 procurement remains unchanged')
      expect(manifests[1]!.measurement.policy).toContain('unit-loss/no-demand SKUs provision nothing new')
      expect(manifests[1]!.measurement.online).toContain('including no-tech/cash blocks')
      await expect(summarizeChannelDirectories([join(directory, 'default'), join(directory, 'forced')],
        join(directory, 'mixed'), 52, b10Arms, true)).rejects.toThrow('fingerprints')
      for (const flags of [['--force-open'], ['--force-open', '--summarize', join(directory, 'forced')], ['--b10', '--force-open=true']]) {
        error.mockClear(); process.exitCode = 0
        process.argv = [argv[0]!, argv[1]!, 'beta-channels', ...flags, '--output-dir', join(directory, 'invalid')]
        await runCli()
        expect(process.exitCode).toBe(1)
        expect(error).toHaveBeenCalled()
        expect(launches).toHaveLength(2)
      }
    } finally {
      process.argv = argv; process.exitCode = exitCode
      log.mockRestore(); error.mockRestore(); vi.unstubAllEnvs(); vi.mocked(Worker).mockReset()
      await rm(directory, { recursive: true, force: true })
    }
  }, 120_000)

  it('ERROR T408 rejection counts seed=1 week=1: separates every reason by category and arm without obsolete labels', () => {
    const reasons = ['no-tech', 'cash', 'unit-loss', 'no-demand', 'no-stock-fit', 'payback'] as const
    const rows = ['C03', 'C16'].flatMap(categoryId => b10Arms.map(arm => ({ ...b10Row(arm, 1, 100, categoryId),
      openingRejection: arm === 'gt-only' ? '' : reasons.map((reason, index) => `w${index + 1}:${reason}`)
        .concat(categoryId === 'C16' && arm === 'gt-d2c' ? ['w7:payback'] : []).join('; ') })))
    const summary = summarizeB10Channels(rows, 1)
    for (const category of summary.categories) for (const arm of category.arms) {
      expect(arm.openingRejections).toEqual(Object.fromEntries(reasons.map(reason => [reason,
        reason === 'payback' && category.categoryId === 'C16' && arm.arm === 'gt-d2c' ? 2 : 1])))
    }
    for (const arm of summary.telemetry) {
      expect(arm.openingRejections).toEqual(Object.fromEntries(reasons.map(reason => [reason,
        arm.arm === 'gt-only' ? 0 : reason === 'payback' && arm.arm === 'gt-d2c' ? 3 : 2])))
      expect(Object.keys(arm.openingRejections)).toEqual(reasons)
    }
  })

  it('ERROR T410-latest-stockFit seed=1 week=2: retains only the current decision, with no stock operands in summary aggregates', () => {
    const seat = createExperiment({ b10: true }, beta).seats.find(row => row.categoryId === 'C19')!
    const result = runChannelArm(beta, seat, 1, 'gt-marketplace', 2, true)
    expect(result.traces).toHaveLength(2)
    expect(result.row.stockFit).toBe(result.traces[1]!.stockFit)
    expect(result.traces[0]!.stockFit).not.toBe(result.traces[1]!.stockFit)
    for (const trace of result.traces) {
      expect(trace.stockFit).toMatch(/^C19-\d+:\d+\/\d+\/\d+\/\d+\/\d+\/\d+\/\d+(;C19-\d+:\d+\/\d+\/\d+\/\d+\/\d+\/\d+\/\d+)*$/)
      expect(new Set(trace.stockFit!.split(';').map(row => row.split(':')[0])).size).toBe(trace.stockFit!.split(';').length)
    }
  })

  it('ERROR B10 persistence seed=1 week=1: runs only three selected arms and validates checkpoint/trace schemas', async () => {
    const experiment = createExperiment({ b10: true }, beta), seat = experiment.seats[0]!
    const results = experiment.arms!.map(arm => runChannelArm(beta, seat, 1, arm, 1, true))
    expect(results.map(result => result.row.arm)).toEqual(b10Arms)
    expect(results.every(result => result.row.weeks === 1 && result.traces.length === 1 && result.siteTraces.length === 0)).toBe(true)
    expect(results.every(result => result.row.ownedUnlockWeek === null && result.row.storeWagesVnd === 0 && result.row.siteBids === 0)).toBe(true)
    expect(results.every(result => result.row.blockers === '')).toBe(true)
    expect(results[1]!.row.d2cUnlockWeek).toBeNull()
    expect(results[2]!.row.marketplaceUnlockWeek).toBeNull()
    for (const result of results) {
      expect(result.row).toHaveProperty('marketplaceOrders', 0)
      expect(result.row).toHaveProperty('d2cOrders', 0)
      const trace = result.traces[0]!
      expect(result.row.openingRejection).toBe(trace.openingRejection ? `w1:${trace.openingRejection}` : '')
      expect(result.row.admittedSkus).toBe(trace.admittedSkus)
      expect(result.row.provisionedPacks).toBe(trace.provisionedPacks)
      expect(result.row.stockFit).toBe(trace.stockFit)
      expect(trace.stockFit).toEqual(result.row.arm === 'gt-only' ? '' : expect.stringContaining(`${seat.categoryId}-`))
      expect(trace.provisionedPacks).toBe(0)
    }
    expect(results[0]!.row).toMatchObject({ openingRejection: '', admittedSkus: '', marketplaceFeesVnd: 0, d2cFeesVnd: 0 })
    expect(results.slice(1).every(result => ['no-tech', 'cash', 'unit-loss', 'no-demand', 'no-stock-fit', 'payback'].includes(result.traces[0]!.openingRejection!))).toBe(true)
    for (const result of results) for (const value of [result.row, ...result.traces]) expect(value).not.toHaveProperty('forcedOpen')
    const directory = await mkdtemp(join(tmpdir(), 't398-b10-')), fingerprint = 'c'.repeat(64)
    const first = join(directory, 'one'), second = join(directory, 'two'), output = join(directory, 'merged')
    try {
      await writeChannelRun(first, results[0]!, fingerprint)
      for (const result of results.slice(1)) await writeChannelRun(second, result, fingerprint)
      const merged = await summarizeChannelDirectories([first, second], output, 1, b10Arms, true, experiment.seats)
      expect(merged.groups).toHaveLength(6)
      expect(merged.b10).toEqual(summarizeB10Channels(results.map(result => result.row), 1, experiment.seats))
      const saved = JSON.parse(await readFile(join(output, 'summary.json'), 'utf8'))
      expect(Object.keys(saved)).toEqual(['fingerprint', 'groups', 'rows', 'b10'])
      expect(saved.b10).toEqual(merged.b10)
      expect(JSON.stringify(saved.b10)).not.toContain('stockFit')
      const weekly = await readFile(join(output, 'weekly.csv'), 'utf8')
      expect(weekly.trim().split('\n')).toHaveLength(4)
      expect(weekly.split('\n')[0]).toContain('openingRejection,admittedSkus,stockFit,provisionedPacks,trialWeeks,closedAfterTrial,marketplaceOrders,d2cOrders')
      expect(weekly.split('\n')[0]).toContain('valueSmallOnlineOrders,valueSmallOnlineLosses')
      expect((await readFile(join(output, 'rows.csv'), 'utf8')).split('\n')[0]).toContain('marketplaceRevenueVnd,d2cRevenueVnd')
      expect(saved.rows).toEqual(expect.arrayContaining(results.map(result => result.row)))
      for (const filename of ['rows.csv', 'weekly.csv']) {
        const text = await readFile(join(output, filename), 'utf8')
        expect(text.split('\n')[0]).toContain('stockFit')
        expect(text).toContain(`"${results[1]!.row.stockFit}"`)
      }
      for (const stockFit of [1, null, {}]) {
        await expect(writeChannelRun(join(directory, 'invalid-stockFit'), { ...results[0]!,
          row: { ...results[0]!.row, stockFit } as ChannelRow }, fingerprint)).rejects.toThrow()
        await expect(writeChannelRun(join(directory, 'invalid-stockFit-trace'), { ...results[0]!,
          traces: results[0]!.traces.map(trace => ({ ...trace, stockFit } as typeof trace)) }, fingerprint)).rejects.toThrow()
      }
      await expect(writeChannelRun(join(directory, 'invalid'), { ...results[0]!,
        row: { ...results[0]!.row, marketplaceFeesVnd: 1.5 } }, fingerprint)).rejects.toThrow()
      for (const provisionedPacks of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
        await expect(writeChannelRun(join(directory, 'invalid-target'), { ...results[0]!,
          row: { ...results[0]!.row, provisionedPacks } }, fingerprint)).rejects.toThrow()
        await expect(writeChannelRun(join(directory, 'invalid-target-trace'), { ...results[0]!,
          traces: results[0]!.traces.map(trace => ({ ...trace, provisionedPacks })) }, fingerprint)).rejects.toThrow()
      }
      for (const [key, value] of [['valueSmallOnlineOrders', -1], ['valueSmallOnlineLosses', 1.5],
        ['trialWeeks', 7], ['closedAfterTrial', 1]] as const) {
        const invalid = { ...results[0]!.row, [key]: value }
        await expect(writeChannelRun(join(directory, 'invalid-t406'), { ...results[0]!, row: invalid }, fingerprint),
          `ERROR T406-schema-${key} seed=1 week=1`).rejects.toThrow()
        await expect(writeChannelRun(join(directory, 'invalid-t406-trace'), { ...results[0]!,
          traces: results[0]!.traces.map(trace => ({ ...trace, [key]: value })) }, fingerprint)).rejects.toThrow()
      }
      expect(await readFile(join(output, 'sites.csv'), 'utf8')).toBe('')
      await expect(summarizeChannelDirectories([first, second], output, 1)).rejects.toThrow('Invalid paired')
      await expect(writeChannelRun(first, { ...results[0]!, row: { ...results[0]!.row, arm: 'bad-arm' as ChannelRow['arm'] } }, fingerprint)).rejects.toThrow()
      const corrupted = { ...results[1]!, traces: results[1]!.traces.map(trace => ({ ...trace, arm: 'gt-d2c' as const })) }
      await writeChannelRun(join(directory, 'bad'), corrupted, fingerprint)
      await expect(summarizeChannelDirectories([first, join(directory, 'bad')], output, 1, b10Arms, true)).rejects.toThrow('inconsistent')
      const forced = experiment.arms!.map(arm => runChannelArm(beta, seat, 1, arm, 1, true, true))
      expect(JSON.stringify(forced[0])).toBe(JSON.stringify(results[0]))
      for (const result of forced.slice(1)) for (const value of [result.row, ...result.traces]) {
        expect(value).toHaveProperty('forcedOpen', true)
      }
      expect(forced[2]!.traces[0]).toMatchObject({ forcedOpen: true, openingRejection: 'no-tech' })
      const forcedDirectory = join(directory, 'forced'), forcedControl = join(directory, 'forced-control')
      const forcedOutput = join(directory, 'forced-merged'), forcedFingerprint = 'd'.repeat(64)
      await writeChannelRun(forcedControl, forced[0]!, forcedFingerprint)
      for (const result of forced.slice(1)) await writeChannelRun(forcedDirectory, result, forcedFingerprint)
      const forcedSummary = await summarizeChannelDirectories([forcedControl, forcedDirectory], forcedOutput, 1, b10Arms, true, experiment.seats)
      expect(forcedSummary.rows).toEqual(expect.arrayContaining(forced.map(result => result.row)))
      expect(forcedSummary.rows.find(row => row.arm === 'gt-only')).not.toHaveProperty('forcedOpen')
      const checkpoint = JSON.parse(await readFile(join(forcedDirectory, 'runs', `${encodeURIComponent(seat.id)}-1-gt-d2c.json`), 'utf8'))
      expect(checkpoint.result.row.forcedOpen).toBe(true)
      expect(checkpoint.result.traces[0].forcedOpen).toBe(true)
      for (const filename of ['rows.csv', 'weekly.csv']) {
        const lines = (await readFile(join(forcedOutput, filename), 'utf8')).trim().split('\n')
        expect(lines[0]!.split(',').at(-1)).toBe('forcedOpen')
        expect(lines[1]!.endsWith(',""')).toBe(true)
        expect(lines.slice(2).every(line => line.endsWith(',"true"'))).toBe(true)
      }
      await expect(summarizeChannelDirectories([first, forcedDirectory], output, 1, b10Arms, true)).rejects.toThrow('fingerprints')
      for (const forcedOpen of [false, 'true', 1]) {
        await expect(writeChannelRun(join(directory, 'invalid-forced'), { ...forced[1]!,
          row: { ...forced[1]!.row, forcedOpen } as ChannelRow }, forcedFingerprint)).rejects.toThrow()
        await expect(writeChannelRun(join(directory, 'invalid-forced-trace'), { ...forced[1]!,
          traces: forced[1]!.traces.map(trace => ({ ...trace, forcedOpen } as typeof trace)) }, forcedFingerprint)).rejects.toThrow()
      }
    } finally { await rm(directory, { recursive: true, force: true }) }
  }, 120_000)
})

describe('T341 paired channel experiment', () => {
  it('ERROR selection seed=1 week=0: selects four offered categories and rejects invalid options', () => {
    const experiment = createExperiment({}, beta)
    expect(experiment.seats.map(row => row.categoryId)).toEqual(['C10', 'C11', 'C15', 'C07'])
    expect(experiment.seeds).toEqual([1])
    expect(Object.keys(experiment)).toEqual(['name', 'weeks', 'seeds', 'seats'])
    expect(createExperiment({ b10: false }, beta)).toEqual(experiment)
    expect(arms).toEqual(['gt-only', 'gt-owned', 'cluster-chain', 'hybrid'])
    expect(createExperiment({ seeds: 2, seedFrom: 3, seats: [experiment.seats[0].id] }, beta).seeds).toEqual([3, 4])
    for (const input of [{ seeds: 0 }, { seedFrom: 0xffff_ffff, seeds: 2 }, { seats: ['missing'] },
      { seats: [experiment.seats[0].id, experiment.seats[0].id] }]) expect(() => createExperiment(input, beta)).toThrow()
  })

  it('ERROR arms seed=1 week=5: same pricing, service and prerequisite policy; only channel commands differ on the same funded state', () => {
    const content = beta, state = ready(content), snapshot = structuredClone(state)
    const site = content.channels!.retailSites.filter(row => row.regionId === state.companies[0].regionId)
      .sort((a, b) => a.openingCostVnd - b.openingCostVnd || a.id.localeCompare(b.id))[0]
    const commands = arms.map(arm => channelPlayer(state, content, undefined, arm))
    const tech = (rows: typeof commands[number]) => rows.filter(row => row.type.includes('TECH') || row.type.startsWith('BUY_'))
    commands.forEach(rows => expect(tech(rows)).toEqual(tech(commands[0])))
    expect(commands[0].some(row => row.type === 'OPEN_RETAIL_SITE' || row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    for (const rows of commands.slice(1)) {
      expect(rows.filter(row => row.type === 'HIRE' && row.role === 'sales'))
        .toEqual([{ type: 'HIRE', role: 'sales', count: site.staffRequired }])
      expect(rows.some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(false)
    }
    expect(commands[1].some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    expect(commands[2].some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    expect(commands[3].filter(row => row.type === 'OPEN_ONLINE_CHANNEL').map(row => row.kind)).toEqual(['MARKETPLACE', 'D2C'])
    for (const rows of commands) expect(validateCommands(state, 'player', rows, content, config).rejected).toEqual([])
    expect(state).toEqual(snapshot)
  })

  it('ERROR unresolved seed=1 week=5: explicit null fixtures still reject opening and fulfilment with resolved Beta defaults', () => {
    const content = structuredClone(beta), state = ready(content)
    const marketplace = content.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
    expect(marketplace.weeklyFixedVnd).toBe(200_000)
    for (const field of ['weeklyFixedVnd', 'sellerShippingPerOrderVnd'] as const) {
      if (field === 'weeklyFixedVnd') marketplace.weeklyFixedVnd = null
      else {
        marketplace.weeklyFixedVnd = 200_000
        marketplace.fulfilment.sellerShippingPerOrderVnd = null
      }
      const checked = validateCommands(state, 'player', channelPlayer(state, content, undefined, 'hybrid'), content, config)
      expect(checked.rejected.map(row => row.reason)).toContainEqual(expect.stringContaining(field === 'weeklyFixedVnd'
        ? 'Unresolved online content: weeklyFixedVnd' : 'Online fulfilment content is unresolved'))
      if (field !== 'weeklyFixedVnd') expect(checked.accepted.some(row => row.command.type === 'OPEN_ONLINE_CHANNEL'
        && row.command.kind === 'MARKETPLACE')).toBe(true)
    }
    expect(beta.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!.fulfilment.sellerShippingPerOrderVnd).toBe(10_000)
  })

  it('ERROR crm-offer seed=1 week=5: all arms buy passive CRM through a real offer, never direct ACTIVE purchase', () => {
    const state = ready(), tech = state.techState!.companies[0]
    const crm = tech.products.find(row => row.familyId === 'crm')!
    tech.products = tech.products.filter(row => row.familyId !== 'crm')
    tech.shop.offers[1] = { offerId: 'crm-offer', slot: 2, generatedWeek: 5, refreshIndex: 0, status: 'AVAILABLE',
      productId: crm.productId, targetStars: 1, priceVnd: beta.tech!.families.find(row => row.id === 'crm')!.basePriceVnd }
    for (const arm of arms) {
      const commands = channelPlayer(state, beta, undefined, arm)
      expect(commands).toContainEqual({ type: 'BUY_OFFER', offerId: 'crm-offer', equip: true })
      expect(commands).not.toContainEqual(expect.objectContaining({ type: 'BUY_DIRECT_ACTIVE', productId: crm.productId }))
      expect(validateCommands(state, 'player', commands, beta, config).rejected.filter(row => row.command.type === 'BUY_OFFER')).toEqual([])
    }
  })

  it('ERROR staffing seed=1 week=5: forwards week and owner HRMS state to the shared service policy', () => {
    const state = ready(), player = state.companies[0]
    player.workforce = player.workforce.filter(row => row.role !== 'sales')
    state.hrmsState!.companies[0].groups = state.hrmsState!.companies[0].groups.filter(row => row.role !== 'sales')
    const expected = servicePlayer(state, beta, undefined, 14).filter(row => row.type === 'HIRE')
    expect(expected.length).toBeGreaterThan(0)
    expect(channelPlayer(state, beta, undefined, 'gt-only').filter(row => row.type === 'HIRE')).toEqual(expected)
  })

  it('ERROR mix seed=1 week=5: chain allocates owned-only while hybrid includes D2C with identical shelf pricing', () => {
    const content = beta, state = ready(content), channels = state.channelsState!.companies[0]
    const site = content.channels!.retailSites.find(row => row.regionId === 'industrial')!
    channels.retailSites = [{ siteId: site.id, companyId: 'player', status: 'OPEN', signedWeek: 3, activationWeek: 4,
      closedWeek: null, openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }]
    channels.onlineChannels = (['MARKETPLACE', 'D2C'] as const).map(kind => ({ kind, companyId: 'player', status: 'OPEN', openedWeek: 3,
      activationWeek: kind === 'D2C' ? 4 : 3, closedWeek: null }))
    const chain = channelPlayer(state, content, undefined, 'chain').filter(row => row.type === 'SET_CHANNEL_MIX')
    expect(chain.length).toBeGreaterThan(0)
    expect(chain.every(row => row.ownedStoreBps === 10_000 && row.gtBps === 0 && row.d2cBps === 0 && row.marketplaceBps === 0)).toBe(true)
    state.companies[0].workforce.find(row => row.role === 'sales')!.headcount += site.staffRequired!
    state.hrmsState!.companies[0].groups.find(row => row.role === 'sales')!.headcount += site.staffRequired!
    const hybrid = channelPlayer(state, content, undefined, 'hybrid')
    expect(hybrid).toContainEqual(expect.objectContaining({ type: 'SET_CHANNEL_MIX', gtBps: 2500, ownedStoreBps: 2500, marketplaceBps: 2500, d2cBps: 2500 }))
    for (const price of hybrid.filter(row => row.type === 'SET_ONLINE_PRICE')) {
      expect(price.priceVnd).toBe(content.skus.find(row => row.id === price.skuId)!.shelfPriceVnd)
    }
    expect(validateCommands(state, 'player', hybrid, content, config).rejected).toEqual([])
  })

  it('ERROR chain-deliveries seed=1 week=2: an active chain stops resolved GT shipments, not just the mix', () => {
    const state = ready(), channels = state.channelsState!.companies[0]
    state.round = 2
    state.researchState!.throughRound = 1
    state.researchState!.companies.forEach(row => { row.throughRound = 1 })
    state.techState!.companies[0].shop.week = 2
    state.techState!.companies[0].products.forEach(row => { row.lastUpkeepWeek = 1 })
    const site = beta.channels!.retailSites.find(row => row.regionId === 'industrial')!
    channels.retailSites = [{ siteId: site.id, companyId: 'player', status: 'BUILDING', signedWeek: 1, activationWeek: 2,
      closedWeek: null, openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }]
    expect(state.gtOrders.some(row => row.companyId === 'player' && row.remainingQty > 0)).toBe(true)
    const commands = channelPlayer(state, beta, undefined, 'chain')
    expect(commands.some(row => row.type === 'SET_GT_DELIVERY_LIMIT')).toBe(true)
    expect(channelPlayer(state, beta, undefined, 'replace-one')).toEqual(commands)
    const round = roundCommands(state, config, beta, commands)
    const resolved = resolveWeek(state, round, config, beta)
    const observed = new Map<string, { admitted: number; sold: number }>()
    const instrumented = createChannelResolver(observed)(state, round, config, beta)
    expect(instrumented.stateHash).toBe(resolved.stateHash)
    expect(observed.size).toBeGreaterThan(0)
    expect([...observed.keys()].every(key => key.startsWith(`${site.id}|`))).toBe(true)
    expect([...observed.values()].every(row => row.sold <= row.admitted)).toBe(true)
    expect([...observed.values()].reduce((sum, row) => sum + row.sold, 0)).toBe(
      resolved.report.channelRevenue?.find(row => row.channel === 'OWNED_STORE')?.packs ?? 0)
    expect(resolved.ledger.filter(row => row.companyId === 'player' && row.cause === 'Giao hàng GT')).toEqual([])
    expect(resolved.report.channelRevenue?.find(row => row.channel === 'GT')?.packs).toBe(0)
    expect(resolved.state.channelsState!.companies[0].ownedShelfLots.some(row => row.qty > 0)).toBe(true)
  }, 120_000)

  it('ERROR occupied-site seed=1 week=5: a publicly taken site never reserves nonexistent capex from service operations', () => {
    const state = ready(), site = beta.channels!.retailSites.find(row => row.regionId === 'industrial')!
    state.channelsState!.companies.push({ companyId: 'rival', retailSites: [{ siteId: site.id, companyId: 'rival', status: 'OPEN',
      signedWeek: 1, activationWeek: 2, closedWeek: null, openingCostVnd: site.openingCostVnd,
      weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }],
      onlineChannels: [], ownedShelfLots: [], onlineOrders: [], onlinePrices: [], channelMix: [] })
    const gt = channelPlayer(state, beta, undefined, 'gt-only')
    const replacement = channelPlayer(state, beta, undefined, 'replace-one')
    expect(replacement).toEqual(gt)
    expect(replacement.some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(false)
    expect(channelPlayer(state, beta, undefined, 'gt-owned')).toContainEqual(expect.objectContaining({ type: 'HIRE', role: 'sales' }))
  })

  it('ERROR site-rows seed=1 week=5: keeps per-site/SKU stocks, admissions, sales and allocated wages separate from route payroll', () => {
    const state = ready(), player = state.companies[0], channels = state.channelsState!.companies[0]
    const sales = player.workforce.find(row => row.role === 'sales')!
    const sites = beta.channels!.retailSites.filter(row => row.regionId === player.regionId)
      .sort((a, b) => a.openingCostVnd - b.openingCostVnd || a.id.localeCompare(b.id))
    const storeStaff = sites.reduce((sum, site) => sum + site.staffRequired!, 0)
    sales.headcount = beta.startingWorkforce.sales + storeStaff
    channels.retailSites = sites.map(site => ({ siteId: site.id, companyId: player.id, status: 'OPEN', signedWeek: 3,
      activationWeek: 4, closedWeek: null, openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd,
      weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }))
    const lot = state.inventoryLots.find(row => row.owner.kind === 'COMPANY' && row.owner.companyId === player.id)!
    channels.ownedShelfLots = [{ ...lot, id: 't361-shelf', qty: 20, owner: { kind: 'COMPANY', companyId: player.id }, supplierCompanyId: null,
      location: { kind: 'OWNED_SHELF', companyId: player.id, siteId: sites[0].id } }]
    const observed = new Map([[`${sites[0].id}|${lot.skuId}`, { admitted: 100, sold: 5 }]])
    const snapshot = structuredClone(state)
    const identity = { seat: 'industrial-C07', arm: 'cluster-chain' as const, seed: 1, profitVnd: 123 }
    const rows = channelSiteRows(beta, state, state, identity, observed)
    expect(rows).toHaveLength(6)
    expect(rows[0]).not.toHaveProperty('profitVnd')
    expect(rows.find(row => row.siteId === sites[0].id && row.skuId === lot.skuId)).toMatchObject({
      shelfPacks: 20, serviceAdmittedPacks: 100, ownedPacks: 5, staffed: true,
      storeWagesVnd: sites[0].staffRequired! * sales.weeklyWageVnd, storeFixedVnd: sites[0].weeklyFixedCashCostVnd })
    expect(rows.filter(row => row.siteId === sites[1].id).every(row => row.shelfPacks === 0 && row.ownedPacks === 0
      && row.storeWagesVnd === sites[1].staffRequired! * sales.weeklyWageVnd)).toBe(true)
    expect([...new Map(rows.map(row => [row.siteId, row.storeWagesVnd])).values()].reduce((sum, value) => sum + value, 0))
      .toBe(storeStaff * sales.weeklyWageVnd)
    expect(state).toEqual(snapshot)
    channels.retailSites = []; channels.ownedShelfLots = []; sales.headcount = beta.startingWorkforce.sales + sites[0].staffRequired!
    const hiring = channelSiteRows(beta, state, state, { seat: 'industrial-C07', arm: 'gt-owned', seed: 1 }, new Map())
    expect(hiring).toHaveLength(3)
    expect(hiring.every(row => row.siteId === sites[0].id && row.status === 'HIRING'
      && row.storeWagesVnd === sites[0].staffRequired! * sales.weeklyWageVnd && row.storeFixedVnd === 0)).toBe(true)
    for (const arm of b10Arms) expect(channelSiteRows(beta, state, state, { seat: 'industrial-C07', arm, seed: 1 }, new Map())).toEqual([])
  })

  it('ERROR payback seed=1 week=4: unopened/unrecovered is null, threshold is inclusive, first crossing persists', () => {
    expect(paybackWeek(null, 1, false, 0, 0)).toBeNull()
    expect(paybackWeek(null, 4, true, 99, 100)).toBeNull()
    expect(paybackWeek(null, 4, true, 100, 100)).toBe(4)
    expect(paybackWeek(3, 4, true, -10, 100)).toBe(3)
    expect(paybackWeek(null, 1, true, 0, 0)).toBe(1)
  })

  it('ERROR T372b freight seed=1 week=2: final one-pack outcomes survive pruning once, including fees and refunds', () => {
    const order = OnlineOrderSchema.parse({ id: 'order', companyId: 'player', kind: 'MARKETPLACE', payment: 'PLATFORM', status: 'DELIVERED',
      cohortId: 'cohort', demandOriginId: 'need', lines: [{ skuId: 'sku', qty: 1, unitPriceVnd: 100 }],
      allocations: [{ lotId: 'lot', skuId: 'sku', qty: 1 }], transitLots: [{ id: 'lot', skuId: 'sku', qty: 1,
        owner: { kind: 'COMPANY', companyId: 'player' }, location: { kind: 'WAREHOUSE', companyId: 'player', regionId: 'industrial' },
        supplierCompanyId: null, unitCostVnd: 50, costRemainderVnd: 5, receivedDay: 0, expiryDay: 100 }],
      placedDay: 1, dispatchedDay: 1, deliveredDay: 2, refusedDay: null, returnedDay: null, grossVnd: 100, recognizedRevenueVnd: 100,
      fees: { platformVnd: 10, paymentVnd: 0, packingVnd: 10, sellerShippingVnd: 40, returnHandlingVnd: 0, marketingVnd: 0 },
      settlement: { dueDay: 9, amountVnd: 90, outstandingVnd: 90 } })
    const channels = (orders: OnlineOrder[]): CompanyChannelState => ({ companyId: 'player', retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: orders })
    const terms = beta.channels!.onlineChannels.map(row => ({ ...row, fulfilment: { ...row.fulfilment, returnRateBps: 0 } }))
    const settled = { ...order, settlement: { ...order.settlement!, outstandingVnd: 0 } }
    const basket = (id: string, qty: number, price: number, unitCostVnd: number): OnlineOrder => {
      const grossVnd = qty * price
      return { ...settled, id, grossVnd, recognizedRevenueVnd: grossVnd,
        lines: [{ ...order.lines[0]!, qty, unitPriceVnd: price }], allocations: [{ ...order.allocations[0]!, qty }],
        transitLots: [{ ...order.transitLots![0]!, qty, unitCostVnd, costRemainderVnd: 0 }],
        settlement: { dueDay: 9, amountVnd: grossVnd - 10, outstandingVnd: 0 } }
    }
    const bands = smallOrderEvidence(undefined, channels([
      basket('expensive-one', 1, 388_800, 178_200), basket('cheap-two', 2, 40_000, 45_000),
      basket('threshold', 2, 50_000, 60_000), basket('cheap-profitable', 2, 10_000, 1000),
      { ...basket('unmeasured', 2, 10_000, 1000), transitLots: undefined },
    ]), [], terms, 2)
    expect(bands, 'ERROR T406-value-band seed=1 week=2: <100k includes multi-pack, excludes expensive one-pack and exact threshold')
      .toMatchObject({ onlineOrders: 5, smallOnlineOrders: 1, smallOnlineLosses: 0, valueSmallOnlineOrders: 3, valueSmallOnlineLosses: 1 })
    expect(smallOrderEvidence(undefined, channels([settled]), [], terms, 2)).toMatchObject({ onlineOrders: 1, smallOnlineOrders: 1, smallOnlineLosses: 1,
      worstSmallOrderProfitVnd: -15, worstSmallOrderFreightVnd: 40 })
    expect(smallOrderEvidence(undefined, channels([{ ...settled, status: 'RETURNED', recognizedRevenueVnd: 0, returnedDay: 4 }]), [], terms, 2))
      .toMatchObject({ worstSmallOrderProfitVnd: -50 })
    expect(smallOrderEvidence(undefined, channels([]), [], terms, 2)).toMatchObject({ worstSmallOrderProfitVnd: null, worstSmallOrderFreightVnd: null })
    expect(smallOrderEvidence(undefined, channels([order]), [], terms, 1).onlineOrders).toBe(0)
    const empty = { onlineOrders: 0, smallOnlineOrders: 0, smallOnlineLosses: 0, valueSmallOnlineOrders: 0, valueSmallOnlineLosses: 0,
      worstSmallOrderProfitVnd: null, worstSmallOrderFreightVnd: null }
    expect(smallOrderEvidence(channels([settled]), channels([]), [], terms, 3)).toEqual(empty)
    expect(smallOrderEvidence(channels([settled]), channels([settled]), [], terms, 3)).toEqual(empty)
    const entries: LedgerEntry[] = [{ txId: 'online-return-order', companyId: 'player', week: 2, day: 2, cause: 'Delivered online order returned', lines: [
      { account: 'revenue', debit: 100, credit: 0 }, { account: 'receivable', debit: 0, credit: 90 },
      { account: 'channel_fees', debit: 0, credit: 10 }, { account: 'inventory', debit: 55, credit: 0 },
      { account: 'cogs', debit: 0, credit: 55 }, { account: 'channel_fees', debit: 20, credit: 0 }, { account: 'cash', debit: 0, credit: 20 },
    ] }]
    const returned = { ...order, status: 'RETURNED' as const, recognizedRevenueVnd: 0, returnedDay: 9,
      fees: { ...order.fees, returnHandlingVnd: 20 }, settlement: { ...order.settlement!, outstandingVnd: 0 } }
    const retained = smallOrderEvidence(channels([order]), channels([returned]), entries, terms, 2)
    expect(retained).toMatchObject({ onlineOrders: 1, smallOnlineOrders: 1, smallOnlineLosses: 1, worstSmallOrderProfitVnd: -70, worstSmallOrderFreightVnd: 40 })
    expect(smallOrderEvidence(channels([order]), channels([]), entries, terms, 2)).toEqual(retained)
    const finals = finalizedOnlineOrders(channels([order]), channels([]), entries, terms, 2)
    expect(finals).toEqual([returned])
    const history: OnlinePolicyHistory = new Map()
    recordOnlineHistory(history, finals)
    recordOnlineHistory(history, finalizedOnlineOrders(channels([returned]), channels([]), [], terms, 3))
    expect(history.get('MARKETPLACE:sku')).toMatchObject({ orders: 1n, packs: 1n, cogsVnd: 55n })
    expect(onlineKindEvidence(channels([order]), channels([]), entries, terms, 2, finals)).toEqual({
      marketplaceOrders: 1, d2cOrders: 0, marketplaceRevenueVnd: -100, d2cRevenueVnd: 0,
      marketplaceCogsVnd: -55, d2cCogsVnd: 0, marketplaceFeesVnd: 10, d2cFeesVnd: 0 })
    // Engine ledger rows carry generic tx ids: a single-kind company still attributes them, an unknown kind fails.
    const generic = entries.map(entry => ({ ...entry, txId: 'tx_2_7' }))
    const market = { kind: 'MARKETPLACE' as const, status: 'OPEN' as const, openedWeek: 1, activationWeek: 1, closedWeek: null }
    expect(onlineKindEvidence(channels([order]), { ...channels([]), onlineChannels: [market] as CompanyChannelState['onlineChannels'] }, generic, terms, 2, finals))
      .toEqual(onlineKindEvidence(channels([order]), channels([]), entries, terms, 2, finals))
    expect(() => onlineKindEvidence(channels([order]), channels([]), generic, terms, 2, finals)).toThrow('Missing online ledger order tx_2_7')
    expect(smallOrderEvidence(channels([returned]), channels([]), [], terms, 3)).toEqual(empty)
    const inTransit = { ...order, status: 'IN_TRANSIT' as const, deliveredDay: null, recognizedRevenueVnd: 0, settlement: null,
      fees: { ...order.fees, platformVnd: 0 } }
    const delivered: LedgerEntry[] = [{ txId: 'online-deliver-order', companyId: 'player', week: 2, day: 1, cause: 'Online order delivered', lines: [
      { account: 'revenue', debit: 0, credit: 100 }, { account: 'receivable', debit: 90, credit: 0 }, { account: 'channel_fees', debit: 10, credit: 0 },
      { account: 'cogs', debit: 55, credit: 0 }, { account: 'inventory', debit: 0, credit: 55 },
    ] }]
    expect(smallOrderEvidence(channels([inTransit]), channels([]), delivered, terms, 2))
      .toEqual(smallOrderEvidence(channels([inTransit]), channels([settled]), delivered, terms, 2))
    const refused = { ...inTransit, status: 'REFUSED' as const, refusedDay: 7 }
    const handling: LedgerEntry[] = [{ txId: 'online-return-order', companyId: 'player', week: 2, day: 1, cause: 'Refused online order returned',
      lines: [{ account: 'channel_fees', debit: 20, credit: 0 }, { account: 'cash', debit: 0, credit: 20 }] }]
    expect(smallOrderEvidence(channels([refused]), channels([]), handling, terms, 2)).toMatchObject({ onlineOrders: 1, worstSmallOrderProfitVnd: -70 })
  })

  it('ERROR T401 fixed split seed=1 week=5: attributes setup and combined fixed fees only to active channel kinds', () => {
    const channels = ready().channelsState!.companies[0]
    channels.onlineChannels = (['MARKETPLACE', 'D2C'] as const).map(kind => ({ companyId: 'player', kind, status: 'OPEN',
      openedWeek: 3, activationWeek: kind === 'D2C' ? 4 : 3, closedWeek: null }))
    const entries: LedgerEntry[] = [
      { txId: 'online-fixed-player-w5', companyId: 'player', week: 5, day: 1, cause: 'Online weekly fixed fee',
        lines: [{ account: 'channel_fees', debit: 2_200_000, credit: 0 }] },
      { txId: 'online-setup-player-D2C-w5', companyId: 'player', week: 5, day: 1, cause: 'Online channel setup',
        lines: [{ account: 'channel_fees', debit: 20_000_000, credit: 0 }] },
    ]
    const terms = beta.channels!.onlineChannels
    expect(onlineKindEvidence(undefined, channels, entries, terms, 5, [])).toMatchObject({
      marketplaceFeesVnd: 200_000, d2cFeesVnd: 22_000_000, marketplaceOrders: 0, d2cOrders: 0 })
    channels.onlineChannels[1]!.status = 'CLOSED'; channels.onlineChannels[1]!.closedWeek = 5
    expect(() => onlineKindEvidence(undefined, channels, entries, terms, 5, [])).toThrow('reconcile')
    entries[0]!.lines[0]!.debit = 200_000
    expect(onlineKindEvidence(undefined, channels, entries.slice(0, 1), terms, 5, [])).toMatchObject({
      marketplaceFeesVnd: 200_000, d2cFeesVnd: 0 })
    // Engine ledger setup rows carry generic tx ids: the sole kind takes them, two kinds cannot be told apart.
    const setup = [{ ...entries[1]!, txId: 'tx_5_3' }]
    expect(() => onlineKindEvidence(undefined, channels, setup, terms, 5, [])).toThrow('Unknown online setup kind')
    channels.onlineChannels = [channels.onlineChannels[1]!]
    expect(onlineKindEvidence(undefined, channels, setup, terms, 5, [])).toMatchObject({ marketplaceFeesVnd: 0, d2cFeesVnd: 20_000_000 })
  })

  it('ERROR alias-output seed=1 week=1: emits replace-one rather than the legacy chain spelling', () => {
    const result = runChannelArm(beta, createExperiment({}, beta).seats[0], 1, 'chain', 1)
    expect(result.row.arm).toBe('replace-one')
    expect(result.traces).toHaveLength(1)
    expect(result.traces[0].arm).toBe('replace-one')
  }, 120_000)

  it('ERROR smoke seed=1 week=4: runs paired arms and persists finished runs before merging shards', async () => {
    const seat = createExperiment({}, beta).seats[0]
    const results = arms.map(arm => runChannelArm(beta, seat, 1, arm, 4))
    expect(results.every(result => result.traces.length === 4 && result.row.weeks === 4)).toBe(true)
    for (const { row, traces } of results) {
      for (const value of [row, ...traces]) {
        expect(value).not.toHaveProperty('openingRejection')
        expect(value).not.toHaveProperty('admittedSkus')
        expect(value).not.toHaveProperty('marketplaceOrders')
        expect(value).not.toHaveProperty('d2cFeesVnd')
      }
      const recovered = traces.find(trace => [trace.ownedUnlockWeek, trace.marketplaceUnlockWeek, trace.d2cUnlockWeek]
        .some(week => week !== null) && trace.channelContributionVnd >= trace.channelCapexVnd)
      expect(row.paybackWeek).toBe(recovered?.week ?? null)
      expect(row.blockers).not.toContain('Unresolved online content')
      expect(row.blockers).not.toContain('Online fulfilment content is unresolved')
    }
    expect(results[0].row.paybackWeek).toBeNull()
    expect(results[3].row.marketplaceUnlockWeek).toBe(1)
    expect(results.every(result => result.row.scoreV2Bps === null && result.row.rank === null)).toBe(true)
    expect(results.every(result => result.row.minCashWeek >= 0 && result.row.minCashWeek <= 4)).toBe(true)
    const rows = results.map(result => result.row), summary = summarizeChannels(rows, 4)
    expect(summary).toHaveLength(8)
    expect(Object.keys(summary[0]!)).toEqual(['seat', 'arm', 'runs', 'profitVnd', 'viable', 'viableShare',
      'realizedBuilds', 'viableRealizedBuilds', 'recovered', 'medianPaybackWeek', 'pairedWinsVsGt', 'pairedWinShareVsGt', 'pairedWinWilson95'])
    expect(summary.every(group => group.runs === 1)).toBe(true)
    expect(summary.find(group => group.arm === 'gt-only')!.pairedWinWilson95).toBeNull()
    expect(summary.filter(group => group.arm !== 'gt-only').every(group => group.pairedWinWilson95?.length === 2)).toBe(true)
    expect(() => summarizeChannels(rows)).toThrow('Incomplete')
    expect(() => summarizeChannels(rows.slice(0, 2), 4)).toThrow('Missing paired')
    expect(() => summarizeChannels([...rows, rows[0]], 4)).toThrow('duplicate')
    const synthetic = rows.map((row, index) => ({ ...row, profitVnd: index === 0 ? 100 : index === 1 ? 200 : 100,
      bankrupt: index === 1, paybackWeek: index === 2 ? 3 : null }))
    const counted = summarizeChannels(synthetic, 4).filter(group => group.seat === 'ALL')
    expect(counted.map(group => group.viable)).toEqual([1, 0, 1, 1])
    expect(counted.map(group => group.pairedWinsVsGt)).toEqual([null, 1, 0, 0])
    expect(counted[2].medianPaybackWeek).toBe(3)
    expect(counted[2].realizedBuilds).toBe(0)
    expect(counted[1].pairedWinWilson95![0]).toBeCloseTo(0.2065, 4)
    expect(counted[1].pairedWinWilson95![1]).toBeCloseTo(1, 8)
    const twoSeeds = summarizeChannels([...synthetic, ...synthetic.map(row => ({ ...row, seed: 2, profitVnd: row.profitVnd + 200 }))], 4)
    expect(twoSeeds.find(group => group.seat === 'ALL' && group.arm === 'gt-only')!.profitVnd).toEqual({ median: 200, p10: 100, p90: 300 })
    const excluded = synthetic.map(row => ({ ...row, onlineEligible: false, ownedUnlockWeek: 2 }))
    expect(summarizeChannels(excluded, 4).find(group => group.seat === 'ALL' && group.arm === 'hybrid')!.realizedBuilds).toBe(1)
    expect(summarizeChannels(excluded, 4).find(group => group.seat === 'ALL' && group.arm === 'cluster-chain')!.realizedBuilds).toBe(0)
    const directory = await mkdtemp(join(tmpdir(), 't361-channels-'))
    const first = join(directory, 'one'), second = join(directory, 'two'), output = join(directory, 'merged')
    const fingerprint = 'a'.repeat(64)
    try {
      await writeChannelRun(first, results[0], fingerprint)
      expect(await readdir(join(first, 'runs'))).toHaveLength(1)
      await writeFile(join(first, 'runs', 'unfinished.json.partial'), '{')
      await expect(summarizeChannelDirectories([first], output, 4)).rejects.toThrow('Missing paired')
      await writeChannelRun(first, results[0], fingerprint)
      await expect(writeChannelRun(first, { ...results[0], row: { ...results[0].row, profitVnd: 9 } }, fingerprint)).rejects.toThrow('overwrite')
      for (const result of results.slice(1)) await writeChannelRun(second, result, fingerprint)
      const merged = await summarizeChannelDirectories([first, second], output, 4)
      expect(merged.groups).toEqual(summary)
      expect(Object.keys(merged)).toEqual(['groups', 'rows'])
      expect(Object.keys(JSON.parse(await readFile(join(output, 'summary.json'), 'utf8')))).toEqual(['fingerprint', 'groups', 'rows'])
      expect(merged.rows).toHaveLength(4)
      expect((await readFile(join(output, 'weekly.csv'), 'utf8')).trim().split('\n')).toHaveLength(17)
      expect(await readdir(output)).toEqual(['rows.csv', 'sites.csv', 'summary.json', 'weekly.csv'])
      await expect(summarizeChannelDirectories([first, second, first], output, 4)).rejects.toThrow('duplicate')
      await writeChannelRun(second, { ...results[0], row: { ...results[0].row, seed: 2 } }, 'b'.repeat(64))
      await expect(summarizeChannelDirectories([first, second], output, 4)).rejects.toThrow('fingerprints')
    } finally { await rm(directory, { recursive: true, force: true }) }
  }, 600_000)
})
