import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { ContentSchema, type LedgerEntry, type MatchState, type RoundResult } from '@tc/contracts'
import * as core from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from '../src/match.ts'
import {
  eligibleSeats, experimentContent, playerPolicy, playerRuns, profiles, runBetaExperiment, techProduct, toBetaCsv, weeklyRows,
  type BetaArm, type BetaRow, type Seat,
} from '../src/experiments/beta-common.ts'
import price, { createExperiment as priceExperiment } from '../src/experiments/beta-price-response.ts'
import balance, { createExperiment as balanceExperiment } from '../src/experiments/beta-balance.ts'
import strength from '../src/experiments/beta-npc-strength.ts'
import tech, { createExperiment as techExperiment } from '../src/experiments/beta-tech-value.ts'
import { service2Player } from '../src/service2-player.ts'
import { techPlayer } from '../src/tech-player.ts'

const holding: BetaArm = { id: 'buy-tech', priceIndexBps: 10000, coverDays: 14, buyTech: true }

// vi.spyOn mocks of @tc/sim-core do not reach worker threads; Modal sets TC_THREADS for the whole suite.
beforeEach(() => { vi.stubEnv('TC_THREADS', '1') })
afterEach(() => { vi.unstubAllEnvs() })

const base = loadContent('an-phu-beta'), content = experimentContent(base)
const metadata = { gitCommit: 'abc123', contractsVersion: 'test', startedAt: '2026-12-01T00:00:00.000Z' }
const seat = price.seats[0]
const config = matchConfig(1, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
function initialState(): MatchState {
  const state = core.createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
    ...profiles.map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))])
  return core.startMatch(state, core.setupPicks(state, config, content, { regionId: seat.regionId, categoryId: seat.categoryId }), content, 30_000)
}
function row(overrides: Partial<BetaRow> = {}): BetaRow {
  return { arm: 'p100-c14', seed: 1, week: 1, sampleSeat: seat.id, companyId: 'player', profile: 'PLAYER',
    regionId: seat.regionId, categoryId: seat.categoryId, priceIndexBps: 10000, gtPacksSold: 100,
    revenueVnd: 1000, profitVnd: 100, cashVnd: 5000, marginBps: 1000,
    fillBps: 7500, fillWeightPacks: 100, bankrupt: 0, unpaidWages: 0,
    techInvestmentVnd: 0, techFeesVnd: 0, ownedTech: 0, equippedTech: 0,
    marketplaceRevenueVnd: '', d2cRevenueVnd: '', ownedStoreRevenueVnd: '', finalRank: '', stateHash: 'test', ...overrides }
}
function year(arms: BetaArm[], selectedSeat: Seat = seat): BetaRow[] {
  return arms.flatMap(arm => Array.from({ length: 52 }, (_, index) => row({ arm: arm.id, week: index + 1, sampleSeat: selectedSeat.id,
    regionId: selectedSeat.regionId, categoryId: selectedSeat.categoryId })))
}

afterEach(() => vi.restoreAllMocks())

describe('T260 Beta experiment definitions and boundaries', () => {
  it('ERROR beta-definitions seed=1..2 week=1..52: declares small paired full-Beta defaults and all seven profiles', () => {
    expect(profiles).toHaveLength(7)
    for (const experiment of [price, balance, strength, tech]) {
      expect(experiment).toMatchObject({ contentName: 'an-phu-beta', weeks: 52, seeds: [1, 2], preset: BETA_PRESET, events: 'off', risks: 'off' })
      expect(experiment.seats).toHaveLength(4)
      expect(new Set(experiment.seats.map(seat => seat.categoryId)).size).toBe(4)
      expect(new Set(experiment.seats.map(seat => seat.regionId)).size).toBe(4)
      expect(new Set(experiment.arms.map(arm => arm.id)).size).toBe(experiment.arms.length)
    }
    expect(price.arms.map(arm => arm.priceIndexBps)).toEqual([9500, 10000, 10500, 11000])
    expect(balance.arms).toHaveLength(12)
    expect(strength.arms).toEqual(balance.arms)
    expect(tech.arms).toEqual([
      { id: 'none', priceIndexBps: 10000, coverDays: 14, player: 'service2' },
      { id: 'tech', priceIndexBps: 10000, coverDays: 14, player: 'tech' },
      { id: 'tech1', priceIndexBps: 10000, coverDays: 14, player: 'tech1' },
    ])
  })

  it('ERROR beta-selection seed=9001..9003 week=0: held-out ranges and disjoint seat batches cover the eligible matrix', () => {
    expect(priceExperiment({ seeds: 3, seedFrom: 9001, seats: 1 }).seeds).toEqual([9001, 9002, 9003])
    const seats = eligibleSeats(base)
    const all = priceExperiment({ seats: seats.length }).seats
    expect(new Set(all.map(seat => seat.id))).toEqual(new Set(seats.map(seat => seat.id)))
    expect(new Set(all.map(seat => seat.regionId)).size).toBe(5)
    expect(new Set(all.map(seat => seat.categoryId)).size).toBe(20)
    expect(priceExperiment({ seats: 2, seatFrom: 4 }).seats).toEqual(all.slice(4, 6))
    for (const options of [{ seeds: 0 }, { seeds: 2, seedFrom: 0xffff_ffff }, { seedFrom: -1 }, { seats: 0 }, { seats: 101 }, { seatFrom: 99, seats: 4 }]) {
      expect(() => priceExperiment(options)).toThrow()
    }
    const noCold = { ...base, outlets: base.outlets.map(outlet => ({ ...outlet, storage: 'ambient' as const,
      storageCapabilities: { ambient: true, chilled: false, frozen: false, fresh: false } })) }
    expect(eligibleSeats(noCold).every(seat => base.categories.find(category => category.id === seat.categoryId)!.storage === 'ambient')).toBe(true)
  })

  it('ERROR beta-seat-availability seed=none week=0: excludes exactly the three unsupported Beta seats and leaves all other seats in order', () => {
    const excluded = new Set(['industrial-C14', 'suburban-C06', 'suburban-C14'])
    const matrix = base.regions.filter(region => region.open).flatMap(region => base.categories.map(category =>
      ({ id: `${region.id}-${category.id}`, regionId: region.id, categoryId: category.id })))
    const seats = eligibleSeats(base)
    expect(seats).toHaveLength(97)
    expect(matrix.filter(seat => !seats.some(candidate => candidate.id === seat.id)).map(seat => seat.id)).toEqual([...excluded])
    expect(seats).toEqual(matrix.filter(seat => !excluded.has(seat.id)))
    for (const id of excluded) {
      const unavailable = matrix.find(seat => seat.id === id)!
      expect(() => runBetaExperiment({ ...price, seats: [unavailable] }, base, metadata, { testWeeks: 1 })).toThrow('Invalid Beta experiment')
    }
  })

  it('ERROR beta-seat-any-outlet seed=none week=0: includes compatible outlets beyond the starting prefix and ignores the starting count', () => {
    const cluster = base.clusters[0], category = base.categories.find(row => row.storage === 'chilled')!
    const ambient = { ...base.outlets[0], clusterId: cluster.id, storage: 'ambient' as const,
      storageCapabilities: { ambient: true, chilled: false, frozen: false, fresh: false } }
    const content = { ...base, startingOutletCount: 1, outlets: [{ ...ambient, id: 'a' },
      { ...ambient, id: 'z', storage: 'chilled' as const, storageCapabilities: { ...ambient.storageCapabilities, chilled: true } }] }
    expect(eligibleSeats(content)).toContainEqual({ id: `${cluster.regionId}-${category.id}`, regionId: cluster.regionId, categoryId: category.id })
    expect(eligibleSeats({ ...base, startingOutletCount: base.outlets.length + 1 })).toEqual(eligibleSeats(base))
  })

  it('ERROR beta-content seed=1 week=0: removes all event/risk content without mutating or inventing an economy', () => {
    const saved = structuredClone(base)
    expect(ContentSchema.safeParse(content).success).toBe(true)
    expect(content.risk).toBeUndefined()
    expect(content.events).toEqual([])
    expect(content.seasons).toEqual([])
    expect(base).toEqual(saved)
    expect(content.skus).toEqual(base.skus)
    expect(content.channels).toEqual(base.channels)
    expect(content.tech).toEqual(base.tech)
  })

  it('ERROR beta-cli-validation seed=invalid week=0: rejects invalid held-out/seat/duration flags before running', () => {
    const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
    for (const args of [
      ['beta-price-response', '--seed-from', '-1'], ['beta-balance', '--seats', '0'],
      ['beta-tech-value', '--weeks', '12'], ['beta-npc-strength', '--seeds', '2', '--seed-from', String(0xffff_ffff)],
      ['price-response', '--seed-from', '10'],
    ]) {
      const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 30_000 })
      expect(result.error).toBeUndefined()
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('ERROR experiment:')
    }
  })
})

describe('T260 Beta orchestration and measurements', () => {
  it.each([undefined, 'utility-v2'] as const)('ERROR beta-runner seed=9001 week=1..52 npc=%s: pairs arms and records the default or explicit override (stubbed resolver)', npcModel => {
    const experiment = priceExperiment({ seeds: 1, seedFrom: 9001, seats: 1, ...(npcModel === undefined ? {} : { npcModel }) })
    const expectedModel = npcModel ?? 'utility-v3'
    const resolve = vi.spyOn(core, 'resolveWeek').mockImplementation(state => ({ state: { ...state, round: state.round }, ledger: [], stateHash: `hash-${state.round}`,
      report: { matchId: state.matchId, companyId: 'player', round: state.round, kpi: { cash: 1, profitLastWeek: 0, marketShareBps: 0 },
        alerts: [], clusterSku: [], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] } }))
    const commands = vi.spyOn(core, 'roundCommands').mockReturnValue([])
    const result = runBetaExperiment(experiment, base, metadata)
    expect(resolve).toHaveBeenCalledTimes(4 * 52)
    expect(commands.mock.calls.every(([state, stored]) => state.companies.length === 8 && stored.weeks === 52 && stored.npcModel === expectedModel && stored.marketModel === 'logit-v3')).toBe(true)
    expect(result.rows).toHaveLength(4 * 52 * 8)
    expect(result.manifest).toMatchObject({ ...metadata, name: 'beta-price-response', contentName: 'an-phu-beta', contentVersion: base.contentVersion,
      seeds: [9001], seats: experiment.seats, arms: experiment.arms, weeks: 52, profiles, preset: BETA_PRESET, techProductId: null,
      effectiveConfig: { marketModel: 'logit-v3', npcModel: expectedModel, stateRules: 'v2', capacityRule: 'neutral', priceMath: 'integer', events: 'off' } })
    expect(result.manifest.contentSha256).toMatch(/^[a-f0-9]{64}$/)
    expect(result.manifest.effectiveConfig).not.toHaveProperty('seed')
    expect(new Set(result.rows.map(row => row.profile))).toEqual(new Set(['PLAYER', ...profiles]))
    expect(toBetaCsv(result.rows).trimEnd().split('\n')).toHaveLength(result.rows.length + 1)
    expect(toBetaCsv([row({ regionId: 'quoted,"region' })])).toContain('"quoted,""region"')
    expect(() => runBetaExperiment({ ...experiment, seeds: [1, 1] }, base, metadata)).toThrow()
    expect(() => runBetaExperiment(experiment, loadContent('an-phu-m1'), metadata)).toThrow()
  })

  it('ERROR beta-engine-smoke seed=1 week=1: resolves one real Beta week with all seven NPCs and a player tech purchase', () => {
    const state = initialState()
    const commands = core.roundCommands(state, config, content, playerPolicy(holding, state, content, config))
    const resolved = core.resolveWeek(state, commands, config, content)
    const rows = weeklyRows(holding, seat, 1, state, resolved)
    expect(rows).toHaveLength(8)
    expect(new Set(rows.map(row => row.profile))).toEqual(new Set(['PLAYER', ...profiles]))
    expect(rows[0].ownedTech).toBe(1)
    expect(rows[0].equippedTech).toBe(1)
    expect(rows[0].techInvestmentVnd).toBeGreaterThan(0)
    expect(rows.every(row => Number.isSafeInteger(row.profitVnd))).toBe(true)
    expect(resolved.state.round).toBe(1)
    expect(resolved.report.finalResult).toBeUndefined()
    const finished = { ...resolved.state, phase: 'FINISHED' as const }
    const scoring = finished.scoring!
    const input = { state: finished, targets: content.scoringTargets!, companies: scoring.companies, weeks: scoring.weeks }
    const rankings = core.scoreFinalMatch({ ...input, scoringV2: content.scoringV2!, startingCashVnd: content.startingCashVnd })
    const report = { ...resolved.report, finalResult: { round: 1, rankings } }
    const finalRows = weeklyRows(holding, seat, 1, state, { ...resolved, report }, 0)
    for (const row of finalRows) {
      const v2 = rankings.find(rank => rank.companyId === row.companyId)!.v2!
      expect(row).toMatchObject({ tier: v2.tier, parProfitVnd: v2.parProfitVnd, profitVsParBps: v2.profitVsParBps,
        seatShareBps: v2.seatShareBps, evaVnd: v2.evaVnd, v2ProfitScoreBps: v2.weightedPartsBps.profitVsPar,
        v2SeatShareScoreBps: v2.weightedPartsBps.seatShare, v2CapitalScoreBps: v2.weightedPartsBps.capital,
        v2ResilienceScoreBps: v2.weightedPartsBps.resilience })
      expect(Object.values(v2.weightedPartsBps).reduce((sum, value) => sum + value, 0)).toBe(row.scoreBps)
    }
    const v1 = core.scoreFinalMatch(input)
    const v1Rows = weeklyRows(holding, seat, 1, state, { ...resolved, report: { ...report, finalResult: { round: 1, rankings: v1 } } }, 0)
    expect(v1Rows.every(row => row.tier === '' && row.v2ProfitScoreBps === '' && row.parProfitVnd === '')).toBe(true)
  })

  it('ERROR beta-tech-policy seed=1 week=1: uses real validator, authoritative price reservation and purchase/equip lifecycle', () => {
    const state = initialState(), saved = structuredClone(state)
    const buy = holding, commands = playerPolicy(buy, state, content, config)
    expect(commands).toContainEqual({ type: 'BUY_DIRECT_ACTIVE', productId: techProduct(content), equip: true })
    expect(core.validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
    expect(state).toEqual(saved)
    const slice = state.techState!.companies.find(row => row.companyId === 'player')!
    const result = core.applyTechCommand({ seed: config.seed, content: content.tech!, durationWeeks: 52 }, slice,
      { type: 'BUY_DIRECT_ACTIVE', productId: techProduct(content)!, equip: true }, state.companies[0].cash)
    expect(result.company.products).toMatchObject([{ productId: techProduct(content), stars: 1, equipped: true }])
    expect(result.postings[0].lines.some(line => line.account === 'tech_asset' && line.debit > 0)).toBe(true)
    expect(playerPolicy(tech.arms[0], state, content, config).some(command => command.type === 'BUY_DIRECT_ACTIVE')).toBe(false)
    expect(playerPolicy(buy, { ...state, round: 2 }, content, config).some(command => command.type === 'BUY_DIRECT_ACTIVE')).toBe(false)
    expect(() => playerPolicy(buy, state, { ...content, tech: undefined }, config)).toThrow(/ERROR beta-tech-product seed=1 week=1/)
  })

  it('ERROR beta-tech-routing seed=1 week=1: routes useful and tier-1 policies while none stays service2', () => {
    const state = initialState(), saved = structuredClone(state)
    for (const arm of tech.arms) {
      const expected = arm.player === 'service2' ? service2Player(state, content, undefined, 14)
        : techPlayer(state, content, undefined, 14, config, arm.player === 'tech1')
      const commands = playerPolicy(arm, state, content, config)
      expect(commands).toEqual([{ type: 'SET_PRICE_INDEX', indexBps: 10000 }, ...expected])
      expect(core.validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
    }
    expect(state).toEqual(saved)
    vi.spyOn(core, 'resolveWeek').mockImplementation(state => ({ state, ledger: [], stateHash: 'stub',
      report: { matchId: state.matchId, companyId: 'player', round: state.round, kpi: { cash: 1, profitLastWeek: 0, marketShareBps: 0 },
        alerts: [], clusterSku: [], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] } }))
    vi.spyOn(core, 'roundCommands').mockReturnValue([])
    const result = runBetaExperiment(techExperiment({ seeds: 1, seats: 1 }), base, metadata, { testWeeks: 1 })
    expect(result.manifest).toMatchObject({ playerPolicies: { none: 'service2', tech: 'tech', tech1: 'tech1' }, diagnostics: true, techProductId: null })
    expect(result.manifest.measurement.tech).toContain('tech1:')
    expect(result.manifest.measurement.tech).toContain('report-driven purchases')
    expect(result.manifest.limits.join(' ')).not.toContain('one paid DMS1 holding policy')
    expect(result.rows.every(row => row.v2ProfitScoreBps === '' && row.assignedSeat !== undefined)).toBe(true)
  })

  it('ERROR beta-accounting seed=1 week=1: every P&L bucket, fill weights, canonical insolvency and returns are distinct', () => {
    const before = initialState(), state = structuredClone(before)
    const expenses = ['cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance', 'interest', 'channel_fees', 'tech_fees', 'insurance'] as const
    const ledger: LedgerEntry[] = [
      { txId: 'revenue', companyId: 'player', week: 1, day: 1, cause: 'test', lines: [{ account: 'cash', debit: 1000, credit: 0 }, { account: 'revenue', debit: 0, credit: 1000 }] },
      ...expenses.map((account, index) => ({ txId: `expense-${index}`, companyId: 'player', week: 1, day: 1, cause: 'test',
        lines: [{ account, debit: 10, credit: 0 }, { account: 'cash' as const, debit: 0, credit: 10 }] })),
      { txId: 'tech', companyId: 'player', week: 1, day: 1, cause: 'test', lines: [{ account: 'tech_asset', debit: 50, credit: 0 }, { account: 'cash', debit: 0, credit: 50 }] },
    ]
    state.scoring = { companies: state.companies.map(company => ({ companyId: company.id, technologyInvestmentVnd: 0, otherAssetsVnd: 0, otherLiabilitiesVnd: 0, insolvent: company.id === 'player' })), weeks: [] }
    state.payables.push({ id: 'wage', companyId: 'player', supplierId: 'wages', purchaseOrderId: 'wage', amountVnd: 10, outstandingVnd: 10, dueDay: 7 })
    state.recentSales = [{ day: 1, supplierCompanyId: 'player', skuId: content.skus[0].id, outletId: content.outlets[0].id, qty: 10 }]
    const resolved: RoundResult = { state, stateHash: 'abc', ledger, report: { matchId: state.matchId, companyId: 'player', round: 1,
      kpi: { cash: state.companies[0].cash, profitLastWeek: 890, marketShareBps: 0 }, alerts: [], competitors: [],
      clusterSku: [
        { clusterId: content.clusters[0].id, skuId: content.skus[0].id, delivered: 10, shelfSold: 10, warehouseStock: 0, shelfStock: 0, stockoutDays: 0, demandServedBps: 5000 },
        { clusterId: content.clusters[0].id, skuId: content.skus[1].id, delivered: 30, shelfSold: 30, warehouseStock: 0, shelfStock: 0, stockoutDays: 0, demandServedBps: 10000 },
      ], revenue: 1000, shelfValueSold: 100, cashCollected: 1000, receivablesOpen: 0, wages: 10 } }
    const measured = weeklyRows(price.arms[0], seat, 1, before, resolved)
    expect(measured[0]).toMatchObject({ revenueVnd: 1000, profitVnd: 890, techInvestmentVnd: 50, techFeesVnd: 10,
      gtPacksSold: 10, fillBps: 8750, fillWeightPacks: 40, bankrupt: 1, unpaidWages: 1, marketplaceRevenueVnd: 0, ownedStoreRevenueVnd: '' })
    expect(measured[1].fillBps).toBe('')
    expect(measured[1].bankrupt).toBe(0)
    expect(measured.every(row => row.profitVnd <= 1000)).toBe(true)
    const channel: NonNullable<MatchState['channelsState']>['companies'][number] = {
      companyId: 'player', retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [{
        id: 'order', companyId: 'player', kind: 'MARKETPLACE', payment: 'PLATFORM', status: 'DELIVERED', cohortId: 'cohort', demandOriginId: 'need',
        lines: [{ skuId: content.skus[0].id, qty: 1, unitPriceVnd: 100 }], allocations: [{ lotId: 'lot', skuId: content.skus[0].id, qty: 1 }],
        placedDay: 1, dispatchedDay: 1, deliveredDay: 1, refusedDay: null, returnedDay: null, grossVnd: 100, recognizedRevenueVnd: 100,
        fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 },
        settlement: { dueDay: 1, amountVnd: 100, outstandingVnd: 0 },
      }],
    }
    before.channelsState = { companies: [channel] }
    const returned = structuredClone(channel)
    returned.onlineOrders[0] = { ...returned.onlineOrders[0], recognizedRevenueVnd: 0, status: 'RETURNED', returnedDay: 2 }
    state.channelsState = { companies: [returned] }
    ledger.push({ txId: 'online-return-order', companyId: 'player', week: 1, day: 2, cause: 'Delivered online order returned',
      lines: [{ account: 'revenue', debit: 100, credit: 0 }, { account: 'cash', debit: 0, credit: 100 }] })
    expect(weeklyRows(price.arms[0], seat, 1, before, resolved)[0].marketplaceRevenueVnd).toBe(-100)
    returned.onlineOrders = []
    expect(weeklyRows(price.arms[0], seat, 1, before, resolved)[0].marketplaceRevenueVnd).toBe(-100)
    ledger[0].lines[1].credit = Number.MAX_SAFE_INTEGER
    expect(() => weeklyRows(price.arms[0], seat, 1, before, { ...resolved, ledger: [...ledger, ledger[0]] })).toThrow()
  })
})

it('ERROR T372b online-ledger seed=1 week=2: pruning old revenue does not erase or reverse weekly channel postings', () => {
  const before = initialState(), state = structuredClone(before)
  before.round = state.round = 2
  const channels = before.channelsState!.companies[0]
  const order = { id: 'old', companyId: 'player', kind: 'MARKETPLACE' as const, payment: 'PLATFORM' as const, status: 'DELIVERED' as const,
    cohortId: 'cohort', demandOriginId: 'need', lines: [{ skuId: content.skus[0].id, qty: 1, unitPriceVnd: 100 }], allocations: [],
    placedDay: 1, dispatchedDay: 1, deliveredDay: 2, refusedDay: null, returnedDay: null, grossVnd: 100, recognizedRevenueVnd: 100,
    fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 },
    settlement: { dueDay: 2, amountVnd: 100, outstandingVnd: 0 } }
  channels.onlineOrders = [order, { ...order, id: 'new', kind: 'D2C', payment: 'PREPAID', recognizedRevenueVnd: 0, status: 'IN_TRANSIT', deliveredDay: null, settlement: null }]
  state.channelsState!.companies[0].onlineOrders = [{ ...channels.onlineOrders[1], status: 'DELIVERED', deliveredDay: 8, recognizedRevenueVnd: 100,
    settlement: { dueDay: 8, amountVnd: 100, outstandingVnd: 0 } }]
  const ledger: LedgerEntry[] = [{ txId: 'online-deliver-new', companyId: 'player', week: 2, day: 1, cause: 'Online order delivered',
    lines: [{ account: 'revenue', debit: 0, credit: 100 }, { account: 'cash', debit: 100, credit: 0 }] }]
  const resolved: RoundResult = { state, stateHash: 'test', ledger, report: { matchId: state.matchId, companyId: 'player', round: 2,
    kpi: { cash: 0, profitLastWeek: 0, marketShareBps: 0 }, alerts: [], competitors: [], clusterSku: [], revenue: 100, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0 } }
  expect(weeklyRows(holding, seat, 1, before, resolved)[0]).toMatchObject({ marketplaceRevenueVnd: 0, d2cRevenueVnd: 100 })
  state.channelsState!.companies[0].onlineOrders.push(order)
  expect(weeklyRows(holding, seat, 1, before, resolved)[0]).toMatchObject({ marketplaceRevenueVnd: 0, d2cRevenueVnd: 100 })
})

describe('T260 summaries use saved paired rows, never run additional matches', () => {
  it('ERROR beta-G1 seed=1 week=1..52: keeps industry samples separate and rejects missing pairs', () => {
    const rows = year(price.arms).map(row => ({ ...row, gtPacksSold: ({ p95: 110, p100: 105, p105: 100, p110: 95 }[row.arm]!) }))
    expect(price.summary(rows)).toContain('PASS')
    expect(price.summary(rows)).toContain('-1.0000')
    expect(() => price.summary(rows.filter(row => row.arm !== 'p100'))).toThrow(/ERROR beta-missing-pair/)
    expect(() => playerRuns(rows.slice(1))).toThrow(/ERROR beta-incomplete/)
    expect(() => price.summary([])).toThrow(/ERROR beta-empty/)
  })

  it('ERROR beta-G2 seed=1 week=1..52: reports net margins, weighted fill, W6–52 and bankruptcies without extra simulation', () => {
    const rows = year(balance.arms)
    expect(balance.summary(rows)).toContain('0.7500 | 0.1000 | true | 0/1 | PASS')
    expect(balance.summary(rows.map(row => ({ ...row, profitVnd: row.week === 52 ? -1 : row.profitVnd })))).toContain('false | 0/1 | FAIL')
    expect(balance.summary(rows.map(row => ({ ...row, fillBps: '', revenueVnd: 0, bankrupt: '' })))).toContain('n/a | n/a | true | n/a/1 | FAIL')
    expect(() => balance.summary(rows.filter(row => row.arm === 'p100-c14'))).toThrow(/ERROR beta-missing-pair/)
  })

  it('ERROR beta-strength seed=1 week=1..52: splits eight-way profit ties and reports each profile', () => {
    // H02: wins come from the canonical final ranking; an eight-way tie at rank 1 splits 1/8 each.
    const rows = year(strength.arms).flatMap(row => ['PLAYER', ...profiles].map(profile => ({ ...row, profile, companyId: profile.toLowerCase(), finalRank: row.week === 52 ? 1 : '' as const })))
    const text = strength.summary(rows)
    expect(text).toContain('Sensible player win share=0.1250 FAIL (20–40%)')
    expect(text).toContain('In-sample best plan win share=0.1250')
    for (const profile of profiles) expect(text).toContain(`${profile} | 0.1250 | 1 | 0.1250 | PASS | 0.0000 | PASS`)
    expect(text).toContain('too small')
    expect(() => strength.summary(rows.filter(row => row.profile !== 'BALANCED'))).toThrow(/ERROR beta-strength-missing-BALANCED/)
  })

  it('ERROR beta-tech-delta seed=1 week=1..52: pairs seed differences, requires actual purchase/equip and keeps capex out of profit', () => {
    const rows = year(tech.arms).map(row => row.arm !== 'none' ? { ...row,
      profitVnd: 90, cashVnd: 4000, techInvestmentVnd: row.week === 1 ? 500 : 0, techFeesVnd: 10, ownedTech: 1, equippedTech: 1 } : row)
    expect(tech.summary(rows)).toContain('-520.0000 | -1000.0000 | 500.0000 | 520.0000')
    expect(() => tech.summary(rows.filter(row => row.arm === 'tech'))).toThrow(/ERROR beta-missing-pair/)
    expect(() => tech.summary(rows.map(row => ({ ...row, ownedTech: 0 })))).toThrow(/ERROR beta-tech-no-purchase/)
    expect(balanceExperiment({ seats: 1, seeds: 1 }).seats).toEqual(techExperiment({ seats: 1, seeds: 1 }).seats)
  })
})
