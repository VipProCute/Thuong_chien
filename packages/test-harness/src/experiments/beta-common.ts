import { createHash } from 'node:crypto'
import { MessageChannel, parentPort, receiveMessageOnPort, Worker, workerData } from 'node:worker_threads'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import {
  CompanyProfileSchema, ContentSchema, EventsModeSchema, IdSchema, PriceIndexBpsSchema, SeedSchema, SignedMoneyVndSchema,
  type Command, type Content, type MatchConfig, type MatchState, type RoundResult, type WeeklyReport,
} from '@tc/contracts'
import { applyTechCommand, createInitialState, marketModels, resolveWeek, roundCommands, scoreFinalMatch, setupPicks, startMatch, validateCommands } from '@tc/sim-core'
import { MatchConfigSchema, seatAvailable } from '@tc/contracts'
import { BETA_PRESET, betaContent, matchConfig, playerCommands } from '../match.ts'
import { median } from '../experiment.ts'
import { servicePlayer } from '../service-player.ts'
import { service2Player } from '../service2-player.ts'
import { techPlayer } from '../tech-player.ts'
import { b4EquippedPlayer, b4Equipment, b4Portfolio, b4RunKey, type B4Schedule } from '../b4-equipped-player.ts'
import { PlayerSeatSchema, publicBestSeat, type PlayerSeat } from './beta-player-seat.ts'

export { channelPlayer } from '../channel-player.ts'

export const profiles = CompanyProfileSchema.options.filter(profile => profile !== 'PLAYER')
export type Seat = { id: string; regionId: string; categoryId: string }
export const BetaPlayerSchema = z.enum(['service', 'service2', 'baseline', 'tech', 'tech1'])
export type BetaPlayer = z.infer<typeof BetaPlayerSchema>
export type BetaArm = { id: string; priceIndexBps: number; coverDays: number; buyTech?: boolean; player?: BetaPlayer; b4Equipped?: boolean; rngSalt?: string }
export type BetaExperiment = {
  name: string; contentName: 'an-phu-beta'; weeks: 52; seeds: number[]; seats: Seat[]; arms: BetaArm[]
  preset: typeof BETA_PRESET; events: 'on' | 'off'; risks: 'on' | 'off'; summary: (rows: BetaRow[]) => string
  npcModel?: string; trainingSeeds?: number[]; holdoutSeeds?: number[]
  rotateProfiles?: boolean; diagnostics?: boolean; playerSeat?: PlayerSeat
}
export type BetaRow = {
  arm: string; seed: number; week: number; sampleSeat: string; companyId: string; profile: string
  regionId: string; categoryId: string; priceIndexBps: number; gtPacksSold: number
  revenueVnd: number; profitVnd: number; cashVnd: number; marginBps: number | ''
  fillBps: number | ''; fillWeightPacks: number; bankrupt: number | ''; unpaidWages: number
  techInvestmentVnd: number; techFeesVnd: number; ownedTech: number; equippedTech: number
  marketplaceRevenueVnd: number | ''; d2cRevenueVnd: number | ''; ownedStoreRevenueVnd: ''
  finalRank: number | ''; stateHash: string
  exposure?: 'complete' | 'incomplete'; exposureReason?: string; techSchedule?: string; techPortfolio?: string; techVendors?: string
  wmsLive?: number; tmsLive?: number; synergyLive?: number; pantryLive?: number; reallocationLive?: number
  rankTrace?: string; componentTrace?: string
  profileShift?: number; setupSlot?: number; assignedSeat?: string
  chosenSeat?: string; inSeatRank?: number | ''; bestSeatNpcScoreBps?: number | ''; seatScoreGapBps?: number | ''
  scoreBps?: number | ''; equityScoreBps?: number | ''; profitScoreBps?: number | ''; marketShareScoreBps?: number | ''; resilienceScoreBps?: number | ''
  tier?: 'S' | 'A' | 'B' | 'C' | 'D' | ''; parProfitVnd?: number | ''; profitVsParBps?: number | ''; seatShareBps?: number | ''; evaVnd?: number | ''
  v2ProfitScoreBps?: number | ''; v2SeatShareScoreBps?: number | ''; v2CapitalScoreBps?: number | ''; v2ResilienceScoreBps?: number | ''
}
export type BetaMetadata = { gitCommit: string; contractsVersion: string; startedAt: string }
export type BetaManifest = BetaMetadata & {
  name: string; contentName: string; contentVersion: string; contentSha256: string; node: string; elapsedMs: number
  seeds: number[]; weeks: 52; seats: Seat[]; arms: BetaArm[]; preset: typeof BETA_PRESET
  effectiveConfig: Omit<MatchConfig, 'seed' | 'matchId'>; risks: 'on' | 'off'; profiles: typeof profiles; techProductId: string | null
  playerPolicies: Record<string, BetaPlayer | 'b4-equipped'>
  npcModel?: string; trainingSeeds?: number[]; holdoutSeeds?: number[]
  rotateProfiles?: boolean; diagnostics?: boolean; playerSeat?: PlayerSeat
  measurement: Record<string, string>; limits: string[]
}

const count = z.number().int().positive().max(10_000)
const optionsSchema = z.strictObject({
  seeds: count.default(2), seedFrom: SeedSchema.default(1), seats: z.number().int().positive().max(100).default(4),
  seatFrom: z.number().int().nonnegative().max(99).default(0),
}).refine(value => value.seedFrom + value.seeds - 1 <= 0xffff_ffff, 'Seed range exceeds uint32')
export type BetaOptions = z.input<typeof optionsSchema>

export function eligibleSeats(content: Content): Seat[] {
  return content.regions.filter(region => region.open).flatMap(region => content.categories
    .filter(category => seatAvailable(content, region.id, category.id))
    .map(category => ({ id: `${region.id}-${category.id}`, regionId: region.id, categoryId: category.id })))
}

export function defineBetaExperiment(name: string, arms: BetaArm[], summary: BetaExperiment['summary'], input: BetaOptions = {}): BetaExperiment {
  const options = optionsSchema.parse(input), content = loadContent('an-phu-beta')
  // Industry-major ordering samples distinct industries first, then rotates regions; seatFrom lets Modal cover the full matrix.
  const seats = eligibleSeats(content)
  const byIndustry = content.categories.map((category, index) => {
    const candidates = seats.filter(seat => seat.categoryId === category.id)
    const offset = candidates.length ? index % candidates.length : 0
    return [...candidates.slice(offset), ...candidates.slice(0, offset)]
  })
  const sampled = content.regions.flatMap((_, index) => byIndustry.flatMap(seats => seats.slice(index, index + 1)))
  if (options.seatFrom >= sampled.length || options.seatFrom + options.seats > sampled.length) throw new Error('Requested seats exceed eligible Beta seats')
  return { name, contentName: 'an-phu-beta', weeks: 52, seeds: Array.from({ length: options.seeds }, (_, index) => options.seedFrom + index),
    seats: sampled.slice(options.seatFrom, options.seatFrom + options.seats), arms, preset: BETA_PRESET, events: 'off', risks: 'off', summary }
}

export function experimentContent(content: Content, events: BetaExperiment['events'] = 'off', risks: BetaExperiment['risks'] = 'off'): Content {
  EventsModeSchema.parse(events)
  EventsModeSchema.parse(risks)
  if (risks === 'on') {
    if (events !== 'on') throw new Error('Risks on requires events on')
    if (!content.risk || !content.riskSetup) throw new Error('Beta risk content/setup required')
    return ContentSchema.parse(betaContent({ ...content,
      riskSetup: { ...content.riskSetup, settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false } } }))
  }
  // Risk off for balance runs: drop the catalogue and its setup together, or content validation fails.
  const { risk: _risk, riskSetup: _riskSetup, ...baseline } = content
  return ContentSchema.parse(betaContent(events === 'on' ? baseline : { ...baseline, seasons: [], events: [], scenarioStarts: [] }))
}

export function techProduct(content: Content): string | undefined {
  return content.tech?.products.filter(product => product.enabled && product.familyId === 'dms'
    && content.tech!.vendors.some(vendor => vendor.enabled && vendor.id === product.vendorId)
    && content.tech!.families.some(family => family.enabled && family.id === product.familyId))
    .map(product => product.id).sort()[0]
}

export function playerPolicy(arm: BetaArm, state: MatchState, content: Content, config: MatchConfig, previous?: WeeklyReport): Command[] {
  const commands: Command[] = state.round === 1 ? [{ type: 'SET_PRICE_INDEX', indexBps: arm.priceIndexBps }] : []
  if (arm.buyTech && state.round === 1) {
    const productId = techProduct(content)
    if (!productId) throw new Error(`ERROR beta-tech-product seed=${config.seed} week=${state.round}`)
    commands.push({ type: 'BUY_DIRECT_ACTIVE', productId, equip: true })
  }
  // Reserve the treatment's authoritative purchase price before computing POs, rather than silently losing the buy to a cash rejection.
  let operationalState = state
  if (arm.buyTech && state.round === 1) {
    const player = state.companies.find(company => company.profile === 'PLAYER')!
    const slice = state.techState?.companies.find(row => row.companyId === player.id)
    if (!slice || !content.tech) throw new Error(`ERROR beta-tech-state seed=${config.seed} week=${state.round}`)
    const bought = applyTechCommand({ seed: config.seed, content: content.tech, durationWeeks: config.weeks }, slice,
      { type: 'BUY_DIRECT_ACTIVE', productId: techProduct(content)!, equip: true }, player.cash)
    operationalState = { ...state, companies: state.companies.map(company => company.id === player.id ? { ...company, cash: bought.cashVnd } : company) }
  }
  const policy = arm.player === 'service2' ? service2Player : arm.player === 'service' ? servicePlayer : playerCommands
  commands.push(...(arm.player === 'tech' || arm.player === 'tech1'
    ? techPlayer(operationalState, content, previous, arm.coverDays, config, arm.player === 'tech1')
    : policy(operationalState, content, previous, arm.coverDays)))
  const player = state.companies.find(company => company.profile === 'PLAYER')!
  const validated = validateCommands(state, player.id, commands, content, config)
  if (validated.rejected.length) throw new Error(`ERROR beta-player-command seed=${config.seed} week=${state.round}: ${validated.rejected.map(row => `${row.command.type}: ${row.reason}`).join('; ')}`)
  return commands
}

const profitAccounts = new Set(['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance', 'interest', 'channel_fees', 'tech_fees', 'insurance'])
export const safeSum = (values: number[]) => SignedMoneyVndSchema.parse(Number(values.reduce((total, value) => BigInt(SignedMoneyVndSchema.parse(value)) + total, 0n)))

export function weeklyRows(arm: BetaArm, seat: Seat, seed: number, before: MatchState, resolved: RoundResult, profileShift?: number): BetaRow[] {
  const { state, report, ledger } = resolved, week = report.round
  const player = state.companies.find(company => company.profile === 'PLAYER')!
  const seatCompanies = state.companies.filter(company => company.regionId === player.regionId && company.categoryId === player.categoryId)
  const seatRanks = report.finalResult?.rankings.filter(row => seatCompanies.some(company => company.id === row.companyId)) ?? []
  const playerRank = seatRanks.find(row => row.companyId === player.id)
  const bestNpc = seatRanks.filter(row => row.companyId !== player.id).sort((a, b) => a.rank - b.rank)[0]
  return state.companies.map((company, setupSlot) => {
    const lines = ledger.filter(entry => entry.companyId === company.id).flatMap(entry => entry.lines)
    const net = (accounts: Set<string>) => safeSum(lines.filter(line => accounts.has(line.account)).map(line => line.credit - line.debit))
    const revenue = net(new Set(['revenue'])), profit = net(profitAccounts)
    const ownReport = resolved.reports?.find(row => row.companyId === company.id) ?? (report.companyId === company.id ? report : undefined)
    const fills = ownReport?.clusterSku.filter(row => row.demandServedBps != null) ?? []
    const fillWeightPacks = safeSum(fills.map(row => row.shelfSold))
    const tech = state.techState?.companies.find(row => row.companyId === company.id)
    const channels = state.channelsState?.companies.find(row => row.companyId === company.id)
    const prior = before.channelsState?.companies.find(row => row.companyId === company.id)
    const onlineKinds = new Map([...(prior?.onlineOrders ?? []), ...(channels?.onlineOrders ?? [])].map(order => [order.id, order.kind]))
    const onlineRevenue = (kind: 'MARKETPLACE' | 'D2C') => {
      if (!channels) return ''
      return safeSum(ledger.filter(entry => entry.companyId === company.id && entry.week === week
        && (entry.cause === 'Online order delivered' || entry.cause === 'Delivered online order returned')
        && onlineKinds.get(entry.txId.replace(/^online-(deliver|return)-/, '')) === kind)
        .flatMap(entry => entry.lines).filter(line => line.account === 'revenue').map(line => line.credit - line.debit))
    }
    const insolvent = state.scoring?.companies.find(row => row.companyId === company.id)?.insolvent
    const ranked = report.finalResult?.rankings.find(row => row.companyId === company.id)
    return {
      arm: arm.id, seed, week, sampleSeat: seat.id, companyId: company.id, profile: company.profile,
      regionId: company.regionId!, categoryId: company.categoryId!, priceIndexBps: company.policies.priceIndexBps,
      gtPacksSold: safeSum(state.recentSales.filter(sale => sale.supplierCompanyId === company.id && sale.day > (week - 1) * 7 && sale.day <= week * 7).map(sale => sale.qty)),
      revenueVnd: revenue, profitVnd: profit, cashVnd: company.cash, marginBps: revenue > 0 ? profit / revenue * 10_000 : '',
      fillBps: fillWeightPacks ? fills.reduce((total, row) => total + row.shelfSold * row.demandServedBps!, 0) / fillWeightPacks : '', fillWeightPacks,
      bankrupt: insolvent === undefined ? '' : Number(insolvent),
      unpaidWages: Number(state.payables.some(row => row.companyId === company.id && row.supplierId === 'wages' && row.outstandingVnd > 0)),
      techInvestmentVnd: -net(new Set(['tech_asset'])), techFeesVnd: -net(new Set(['tech_fees'])),
      ownedTech: tech?.products.length ?? 0, equippedTech: tech?.products.filter(product => product.equipped).length ?? 0,
      marketplaceRevenueVnd: onlineRevenue('MARKETPLACE'), d2cRevenueVnd: onlineRevenue('D2C'), ownedStoreRevenueVnd: '',
      finalRank: ranked?.rank ?? '', stateHash: resolved.stateHash,
      ...(profileShift === undefined ? {} : { profileShift, setupSlot, assignedSeat: `${company.regionId}-${company.categoryId}`,
        chosenSeat: `${player.regionId}-${player.categoryId}`,
        inSeatRank: company.id === player.id && playerRank ? 1 + seatRanks.filter(row => row.rank < playerRank.rank).length : '',
        bestSeatNpcScoreBps: company.id === player.id ? bestNpc?.scoreBps ?? '' : '',
        seatScoreGapBps: company.id === player.id && playerRank && bestNpc ? playerRank.scoreBps - bestNpc.scoreBps : '',
        scoreBps: ranked?.scoreBps ?? '', equityScoreBps: ranked?.weightedPartsBps.equity ?? '', profitScoreBps: ranked?.weightedPartsBps.profit ?? '',
        marketShareScoreBps: ranked?.weightedPartsBps.marketShare ?? '', resilienceScoreBps: ranked?.weightedPartsBps.resilience ?? '',
        tier: ranked?.v2?.tier ?? '', parProfitVnd: ranked?.v2?.parProfitVnd ?? '', profitVsParBps: ranked?.v2?.profitVsParBps ?? '',
        seatShareBps: ranked?.v2?.seatShareBps ?? '', evaVnd: ranked?.v2?.evaVnd ?? '',
        v2ProfitScoreBps: ranked?.v2?.weightedPartsBps.profitVsPar ?? '', v2SeatShareScoreBps: ranked?.v2?.weightedPartsBps.seatShare ?? '',
        v2CapitalScoreBps: ranked?.v2?.weightedPartsBps.capital ?? '', v2ResilienceScoreBps: ranked?.v2?.weightedPartsBps.resilience ?? '' }),
    }
  })
}

type BetaJob = { seed: number; seat: Seat; arm: BetaArm; profileShift?: number; b4Replay?: B4Schedule }
type BetaWork = { jobs: BetaJob[]; content: Content; npcModel: string; events: BetaExperiment['events']; weeks: number; diagnostics?: boolean; playerSeat?: PlayerSeat; rankTrace?: boolean }
type PoolData = BetaWork & { port: import('node:worker_threads').MessagePort; signal: Int32Array; count: number; url: string }
type PoolMessage = { progress: string } | { results: BetaRow[][] } | { error: string }
const jobLabel = ({ seed, seat, arm, profileShift }: BetaJob) => `seed=${seed} seat=${seat.id} arm=${arm.id}${profileShift === undefined ? '' : ` shift=${profileShift}`}`

// Like experiment.ts, a coordinator observes exits while the synchronous caller waits.
const workerSource = `
const { workerData } = require('node:worker_threads');
function fail(error) {
  if (workerData.betaRole !== 'pool') throw error;
  const job = workerData.jobs[0];
  workerData.port.postMessage({ error: 'ERROR beta-worker seed=' + job.seed + ' seat=' + job.seat.id + ' arm=' + job.arm.id + ': ' + String(error) });
  Atomics.add(workerData.signal, 0, 1); Atomics.notify(workerData.signal, 0);
}
if (workerData.betaRole === 'pool') {
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
}
try {
  const { registerHooks } = require('node:module');
  registerHooks({ resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); }
    catch (error) {
      if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && specifier.endsWith('.js'))
        return nextResolve(specifier.slice(0, -3) + '.ts', context);
      throw error;
    }
  }});
  import(workerData.url).catch(fail);
} catch (error) { fail(error); }
`

// Market model A/B on the cloud (e.g. TC_MARKET_MODEL=logit-v3r); worker threads inherit the env, the manifest records it.
export const betaMarketModel = z.string().refine(id => id in marketModels, 'Unknown market model').parse(process.env.TC_MARKET_MODEL ?? BETA_PRESET.model)

function runBetaJob(job: BetaJob, work: Omit<BetaWork, 'jobs'>): BetaRow[] {
  const { seed, seat, arm } = job, { content, npcModel, events, weeks } = work
  const rows: BetaRow[] = [], traces = new Map<string, number[]>(), components = new Map<string, number[][]>()
  let week = 0
  try {
    const config = { ...matchConfig(seed, content, betaMarketModel, npcModel, events,
      BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52), ...(arm.rngSalt ? { rngSalt: arm.rngSalt } : {}) }
    // createInitialState expands riskSetupFromContent candidates, as in beta-risk; roundCommands supplies NPC cards.
    let state = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
      ...profiles.map((slot, index) => ({ id: slot.toLowerCase(), name: slot, profile: profiles[(index + (job.profileShift ?? 0)) % profiles.length] }))])
    const chosen = work.playerSeat === 'public-best' ? publicBestSeat(content) : seat
    state = startMatch(state, setupPicks(state, config, content, { regionId: chosen.regionId, categoryId: chosen.categoryId }), content, 30_000)
    let previous: WeeklyReport | undefined
    let replayFailure = '', lastFailure = ''
    const activeWeeks = new Map<string, number>()
    for (week = 1; week <= weeks; week++) {
      state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
      const equipment = arm.b4Equipped ? b4Equipment(state, content, config) : undefined
      const equipped = arm.b4Equipped ? b4EquippedPlayer(state, content, config, previous, arm.coverDays,
        job.b4Replay === undefined ? undefined : replayFailure ? [] : job.b4Replay[week] ?? []) : undefined
      if (equipped) {
        lastFailure = equipped.failure
        if (job.b4Replay !== undefined && equipped.failure) replayFailure ||= `week ${week}: ${equipped.failure}`
      }
      const policy = equipped ? [...(week === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: arm.priceIndexBps }] : []), ...equipped.commands]
        : playerPolicy(arm, state, content, config, previous)
      const commands = roundCommands(state, config, content, policy)
      const resolved = resolveWeek(state, commands, config, content)
      const weekly = weeklyRows(arm, seat, seed, state, resolved, work.diagnostics ? job.profileShift ?? 0 : undefined)
      if (equipment && equipped) {
        if (resolved.report.commandsDropped) replayFailure ||= `week ${week}: commands dropped during resolution`
        for (const product of equipment.activeProducts) {
          const key = `${product.productId}:${product.stars}`
          if (!activeWeeks.has(key)) activeWeeks.set(key, week)
        }
        const player = state.companies.find(row => row.profile === 'PLAYER')!
        const after = resolved.state.techState!.companies.find(row => row.companyId === player.id)!
        const category = content.market?.categories.find(row => row.categoryId === player.categoryId)
        for (const row of weekly) Object.assign(row, {
          exposure: 'incomplete', exposureReason: '',
          techSchedule: row.profile === 'PLAYER' ? JSON.stringify(equipped.schedule) : '',
          techPortfolio: row.profile === 'PLAYER' ? JSON.stringify(after.products.map(product => ({ ...product,
            owned: true, active: equipment.activeProducts.some(active => active.productId === product.productId),
            activeStars: equipment.activeProducts.find(active => active.productId === product.productId)?.stars ?? null,
            upkeepPaidVnd: safeSum(resolved.ledger.filter(entry => entry.companyId === player.id && entry.cause === `Tech upkeep ${product.productId}`)
              .flatMap(entry => entry.lines).filter(line => line.account === 'cash').map(line => line.credit - line.debit)),
            activeFromWeek: activeWeeks.get(`${product.productId}:1`) ?? null,
            currentStarActiveFromWeek: activeWeeks.get(`${product.productId}:${product.stars}`) ?? null,
            starActiveWeeks: Object.fromEntries([1, 2, 3].flatMap(star => activeWeeks.has(`${product.productId}:${star}`)
              ? [[star, activeWeeks.get(`${product.productId}:${star}`)]] : [])),
          }))) : '',
          techVendors: row.profile === 'PLAYER' ? JSON.stringify(equipment.vendors) : '',
          wmsLive: Number(equipment.activeProducts.some(product => product.productId === 'vin_wms' && product.stars === 2)),
          tmsLive: Number(equipment.activeProducts.some(product => product.productId === 'vin_tms' && product.stars === 2)),
          synergyLive: Number(equipment.vendors.some(vendor => vendor.vendorId === 'vin' && vendor.activeThreshold === 4)),
          pantryLive: Number(Boolean(category?.pantry?.maxWeeks && player.policies.priceIndexBps < 10000)),
          reallocationLive: Number(Boolean(category?.substitution && category.substitution.sameOutletBps + category.substitution.otherOutletBps > 0)),
        })
      }
      const scoring = resolved.state.scoring
      if (work.rankTrace && content.scoringV2 && content.scoringTargets && scoring) {
        // Score a finished copy at this report horizon without changing the simulation or its hash.
        const rankings = resolved.report.finalResult?.rankings ?? scoreFinalMatch({
          state: { ...resolved.state, phase: 'FINISHED', phaseDeadline: null }, targets: content.scoringTargets,
          companies: scoring.companies, weeks: scoring.weeks, scoringV2: content.scoringV2, startingCashVnd: content.startingCashVnd,
        })
        for (const row of weekly) {
          const trace = traces.get(row.companyId) ?? []
          const ranked = rankings.find(rank => rank.companyId === row.companyId)!
          trace.push(ranked.rank)
          traces.set(row.companyId, trace)
          row.rankTrace = week === weeks ? JSON.stringify(trace) : ''
          const parts = components.get(row.companyId) ?? []
          // Retain W52 too for the summary's exact raw-part comparison with W4.
          if ([4, 13, 26, 52].includes(week)) {
            const { profitVsPar, seatShare, capital, resilience } = ranked.v2!.componentsBps
            parts.push([profitVsPar, seatShare, capital, resilience])
            components.set(row.companyId, parts)
          }
          row.componentTrace = week === weeks ? JSON.stringify(parts) : ''
        }
      }
      rows.push(...weekly)
      state = resolved.state; previous = resolved.report
    }
    if (arm.b4Equipped) {
      const final = rows.filter(row => row.profile === 'PLAYER').at(-1)!
      const complete = !replayFailure && b4Portfolio.every(target => activeWeeks.has(`${target.productId}:${target.stars}`))
        && final.wmsLive === 1 && final.tmsLive === 1 && final.synergyLive === 1
      for (const row of rows) {
        row.exposure = complete ? 'complete' : 'incomplete'
        row.exposureReason = complete ? '' : replayFailure || lastFailure || 'Portfolio not fully active at endpoint'
      }
    }
  } catch (cause) {
    throw new Error(`ERROR beta-job ${jobLabel(job)} week=${week}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
  }
  return rows
}

function coordinateBetaJobs(data: PoolData) {
  const { jobs, port, signal, count, url, content, npcModel, events, weeks, diagnostics, playerSeat, rankTrace } = data
  const workers: Worker[] = [], results = new Array<BetaRow[]>(jobs.length)
  let cursor = 0, completed = 0, done = false
  const send = (message: PoolMessage) => {
    port.postMessage(message)
    Atomics.add(signal, 0, 1); Atomics.notify(signal, 0)
  }
  const finish = (message: PoolMessage) => {
    if (done) return
    done = true
    send(message)
    for (const worker of workers) void worker.terminate()
    port.close()
  }
  for (let i = 0; i < count; i++) {
    let index = cursor++
    const fail = (error: unknown) => finish({ error: `ERROR beta-worker ${jobLabel(jobs[index])}: ${error instanceof Error ? error.message : String(error)}` })
    try {
      const worker = new Worker(workerSource, { eval: true, workerData: { betaRole: 'job', url, content, npcModel, events, weeks, diagnostics, playerSeat, rankTrace } })
      workers.push(worker)
      worker.on('error', fail)
      worker.on('exit', code => { if (!done) fail(`Worker exited ${code}`) })
      worker.on('message', (message: { rows?: BetaRow[]; error?: string; elapsedMs: number }) => {
        if (done) return
        if (message.error !== undefined) return fail(message.error)
        if (!message.rows) return fail('Worker returned no rows')
        results[index] = message.rows
        send({ progress: `job ${++completed}/${jobs.length} ${jobLabel(jobs[index])} ${message.elapsedMs}ms` })
        if (completed === jobs.length) return finish({ results })
        if (cursor < jobs.length) worker.postMessage(jobs[index = cursor++])
      })
      worker.postMessage(jobs[index])
    } catch (error) { fail(error); return }
  }
}

if (workerData?.betaRole === 'pool') coordinateBetaJobs(workerData as PoolData)
if (workerData?.betaRole === 'job') {
  parentPort!.on('message', (job: BetaJob) => {
    const started = performance.now()
    try { parentPort!.postMessage({ rows: runBetaJob(job, workerData), elapsedMs: Math.round(performance.now() - started) }) }
    catch (error) { parentPort!.postMessage({ error: error instanceof Error ? error.message : String(error) }) }
  })
}

function parallelBetaRows(work: BetaWork, count: number): BetaRow[] {
  const { port1, port2 } = new MessageChannel(), signal = new Int32Array(new SharedArrayBuffer(4))
  const coordinator = new Worker(workerSource, { eval: true, workerData: { ...work, betaRole: 'pool',
    port: port2, signal, count: Math.min(count, work.jobs.length), url: import.meta.url }, transferList: [port2] })
  try {
    for (;;) {
      const observed = Atomics.load(signal, 0)
      let received
      while ((received = receiveMessageOnPort(port1))) {
        const message = received.message as PoolMessage
        if ('error' in message) throw new Error(message.error)
        if ('results' in message) return message.results.flat()
        console.log(message.progress)
      }
      Atomics.wait(signal, 0, observed)
    }
  } finally { port1.close(); void coordinator.terminate() }
}

// The legacy runMatch fixes four participants; Beta uses the same shared engine entry points with all seven profiles.
export function runBetaExperiment(experiment: BetaExperiment, base: Content, metadata: BetaMetadata,
  options: { testWeeks?: number; b4Replay?: Record<string, B4Schedule> } = {}): { rows: BetaRow[]; manifest: BetaManifest } {
  z.array(SeedSchema).nonempty().parse(experiment.seeds)
  z.array(z.strictObject({ id: z.string().regex(/^[A-Za-z0-9._-]+$/), priceIndexBps: PriceIndexBpsSchema,
    coverDays: z.number().int().positive().max(52), buyTech: z.boolean().optional(), player: BetaPlayerSchema.optional(), b4Equipped: z.boolean().optional(), rngSalt: MatchConfigSchema.shape.rngSalt })).nonempty().parse(experiment.arms)
  if (experiment.arms.some(arm => arm.b4Equipped) && experiment.name !== 'beta-ablation') throw new Error('b4-equipped requires beta-ablation')
  if (experiment.weeks !== 52 || base.contentVersion !== loadContent('an-phu-beta').contentVersion
    || !experiment.seats.length || new Set(experiment.seeds).size !== experiment.seeds.length
    || new Set(experiment.arms.map(arm => arm.id)).size !== experiment.arms.length
    || new Set(experiment.seats.map(seat => seat.id)).size !== experiment.seats.length
    || experiment.seats.some(seat => !eligibleSeats(base).some(row => row.id === seat.id && row.regionId === seat.regionId && row.categoryId === seat.categoryId))) {
    throw new Error('Invalid Beta experiment duration, content, seeds, arms or seats')
  }
  const npcModel = IdSchema.parse(experiment.npcModel ?? BETA_PRESET.npc)
  // In-process by default so tests that mock sim-core keep working; the CLI opts into all cores.
  const requested = process.env.TC_THREADS === undefined ? 1 : Number(process.env.TC_THREADS)
  if (!Number.isSafeInteger(requested) || requested < 1) throw new Error('TC_THREADS must be a positive integer')
  // Tests stop early but retain the production 52-week config and setup.
  const weeks = z.number().int().min(1).max(52).parse(options.testWeeks ?? experiment.weeks)
  const events = EventsModeSchema.parse(experiment.events), risks = EventsModeSchema.parse(experiment.risks)
  if (events === 'on' && experiment.name !== 'beta-npc-strength') throw new Error('Events on requires beta-npc-strength')
  if (risks === 'on' && (events !== 'on' || experiment.name !== 'beta-npc-strength')) throw new Error('Risks on requires beta-npc-strength with events on')
  const started = performance.now(), content = experimentContent(base, events, risks)
  const rotateProfiles = z.boolean().optional().parse(experiment.rotateProfiles)
  const playerSeat = PlayerSeatSchema.default('fixed').parse(experiment.playerSeat)
  const usesEquipped = experiment.arms.some(arm => arm.b4Equipped)
  const usesTechPlayer = experiment.arms.some(arm => arm.player === 'tech' || arm.player === 'tech1')
  const diagnostics = z.boolean().optional().parse(experiment.diagnostics) || rotateProfiles || usesTechPlayer || experiment.arms.some(arm => arm.player === 'service2') || playerSeat === 'public-best'
  const shifts = rotateProfiles ? profiles.map((_, index) => index) : [undefined]
  const jobs = experiment.seats.flatMap(seat => experiment.seeds.flatMap(seed => shifts.flatMap(profileShift =>
    experiment.arms.map(arm => {
      const replay = options.b4Replay?.[b4RunKey(seat.id, seed, profileShift)]
      if (options.b4Replay && !replay) throw new Error(`ERROR b4-missing-replay seed=${seed} week=1`)
      return { seed, seat, arm, ...(profileShift === undefined ? {} : { profileShift }), ...(replay ? { b4Replay: replay } : {}) }
    }))))
  const work = { jobs, content, npcModel, events: experiment.events, weeks, diagnostics, playerSeat, rankTrace: experiment.name === 'beta-npc-strength' }
  const rows = requested > 1 && jobs.length > 1 ? parallelBetaRows(work, requested) : jobs.flatMap((job, index) => {
    const started = performance.now(), rows = runBetaJob(job, work)
    console.log(`job ${index + 1}/${jobs.length} ${jobLabel(job)} ${Math.round(performance.now() - started)}ms`)
    return rows
  })
  const { seed: _seed, matchId: _matchId, ...effectiveConfig } = matchConfig(experiment.seeds[0], content, betaMarketModel,
    npcModel, experiment.events, BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  return { rows, manifest: {
    ...metadata, name: experiment.name, contentName: experiment.contentName, contentVersion: content.contentVersion,
    contentSha256: createHash('sha256').update(JSON.stringify(content)).digest('hex'), node: process.version,
    elapsedMs: Math.round(performance.now() - started), seeds: [...experiment.seeds], weeks: 52,
    seats: experiment.seats, arms: experiment.arms, preset: BETA_PRESET, effectiveConfig, risks, profiles,
    techProductId: experiment.arms.some(arm => arm.buyTech) ? techProduct(content) ?? null : null,
    playerPolicies: Object.fromEntries(experiment.arms.map(arm => [arm.id, arm.b4Equipped ? 'b4-equipped' : arm.player ?? 'baseline'])),
    npcModel, ...(experiment.trainingSeeds ? { trainingSeeds: experiment.trainingSeeds } : {}),
    ...(experiment.holdoutSeeds ? { holdoutSeeds: experiment.holdoutSeeds } : {}),
    ...(rotateProfiles ? { rotateProfiles: true } : {}), ...(diagnostics ? { diagnostics: true } : {}),
    ...(playerSeat === 'public-best' ? { playerSeat } : {}),
    measurement: {
      ...(experiment.name === 'beta-npc-strength' ? {
        componentTrace: 'Final rows only: JSON arrays of raw v2 bps [profitVsPar, seatShare, capital, resilience] at W4, W13, W26, W52 (final endpoint for summary means), using the same FINISHED-copy scorer as rankTrace. Earlier rows blank; short tests include only completed checkpoints.',
      } : {}),
      ...(playerSeat === 'public-best' ? {
        playerSeat: 'Player picks first from all open eligible region/category seats using the v3 public contribution proxy; ties by seat id. No occupancy/share yet and no hidden demand or RNG look-ahead. --seats/--seat-from select scheduled sample labels, not candidates; labels can repeat identical matches and are not independent observations.',
      } : {}),
      ...(diagnostics ? {
        playerSeatDiagnostics: 'chosenSeat is the player region/category on every row; sampleSeat retains the scheduled label. Player inSeatRank counts same-seat companies ahead in canonical final rank. Player scoreBps vs bestSeatNpcScoreBps (best canonical same-seat NPC); seatScoreGapBps = player minus NPC. Final-only; unavailable/no NPC = blank, solo rank = 1.',
        service2Player: 'Own SKU shelfSold plus outstanding own GT remainingQty; opening fallback after zero. Supplier timeliness checks pending ETAs before arrival; same constrained staffing/space/cash allocation as service.',
        profileSlots: 'Fixed company IDs/order and per-company RNG streams; profile at NPC slot i is profiles[(i + shift) % 7]. Player slot=0, NPC slots=1..7; shared setupPicks retains lonely-first. Shifts are counterbalanced observations, not independent seeds.',
        profileSeatSummary: 'Per arm/profile/assigned seat: split canonical wins, appearances, mean final weighted score components and mean per-match total revenue/profit and terminal cash. Blank score telemetry is unavailable, not zero.',
      } : {}),
      servicePlayer: 'Own clusterSku.shelfSold extrapolated using stockoutDays (no own lost-pack count in reports); opening inventory floor and only one previous report, not retained multi-week history. Inventory-position target includes supplier lead + 7-day review + coverDays.',
      pairing: 'Every arm uses identical seeds and player setup seats; NPC setup uses shared setupPicks and independent seeded streams.',
      profit: 'Ledger credits minus debits of all P&L accounts, including interest, channel_fees, tech_fees and insurance; tech purchases are assets.',
      fill: 'GT shelfSold-weighted demandServedBps; no demand/unavailable NPC report = blank; aggregate W4–52 by shelfSold, then median seeds.',
      bankrupt: 'Sticky canonical scoring insolvency (two-round overdue obligation); unavailable = blank. Unpaid wages are a separate proxy.',
      tech: usesEquipped
        ? 'b4-equipped: paid Vin DMS1 + ERP1 + WMS2 + TMS2, service2 operating policy/reserves. Base acquisition commands replayed on exact weeks; failures are incomplete. Opening active products govern live-week telemetry; draft ownership, payments, arrears and suspension are retained in techPortfolio. techFeesVnd includes upkeep and rerolls as canonical P&L; acquisition is capitalized.'
        : usesTechPlayer
        ? 'tech: service2 pricing/order/staffing algorithm plus report-driven purchases (WMS when picking binds, TMS when variable GT freight is material, HRMS only for funded 2-star training, DMS expansion only when gain beats cost, existing ERP controls); upgrades from week 10, no rerolls. tech1: same policy restricted to tier-1 families at 1 star, no ERP/upgrades. none: unchanged service2. Purchases preserve operating commitments, marginal upkeep and two payrolls; fees are P&L, purchases capitalized. Each arm uses its declared price index/cover days.'
        : 'One direct enabled DMS 1-star purchase, equipped in week 1; no upgrades, rerolls or unlocked-control advantage. Same 100/14 operations.',
      channels: 'GT packs from recentSales; online ledger revenue postings (net returns), attributed by opening/closing order IDs. Owned-store revenue is unavailable, not zero.',
      wins: 'NPC strength splits canonical final-rank ties; profit is used only to select the training plan.',
      gates: 'G1: strict falling median packs at 95/100/105/110 and midpoint elasticity [-3.5,-0.7] per sampled industry/region. G2: W6–52 positive profit, W4–52 fill 60–90%, max plan median net margin <=25%; diagnostic restatement, not full Beta acceptance.',
    },
    limits: [
      'Small sampled-seat defaults are diagnostics, never full 5-region/20-industry acceptance; enumerate --seats/--seat-from for coverage.',
      risks === 'on'
        ? `Events/seasons and risks on: content disruption/cyber/hazards enabled, peace off, default card fees/security prices and existing NPC tuning; player buys no defenses (no added security policy); NPC model: ${npcModel}.`
        : events === 'on'
        ? `Events/seasons are on with content scenario starts chosen by the seeded start-week stream; cards/hazards/cyber are off (risk content removed); NPC model: ${npcModel}.`
        : `Events/seasons/cards/hazards/cyber are off for balance isolation (risk content removed); NPC model: ${npcModel}.`,
      'NPC fill is unavailable without per-NPC reports; owned-store channel attribution needs engine telemetry.',
      usesEquipped
        ? 'Equipment exposure is not ROI: capacity/backlog, delivered freight and actual household pantry/retry activity must be inspected separately. This fixed service2 price policy adds no pantry price-cut cohort; pantry is not certified exposed. No production content or NPC policy changes.'
        : usesTechPlayer
        ? `Technology is a fixed sensible policy, not an optimal-policy search. tech1 isolates a tier-1 1-star portfolio, not individual-family causal ROI; ${risks === 'on' ? 'Risks on adds no player defense purchases' : `${events === 'on' ? 'risks' : 'events/risks'} off leaves security passives unmeasured`}. Reserve protects discretionary spending, not solvency under all future operating losses.`
        : 'Tech trial measures one paid DMS1 holding policy, not all families/star levels or optimal technology use; effects require engine integration.',
      'NPC strength thresholds are diagnostic point estimates; small or correlated samples cannot establish full Beta acceptance.',
    ],
  } }
}

export function toBetaCsv(rows: BetaRow[]): string {
  if (!rows.length) throw new Error('No Beta rows')
  const columns = Object.keys(rows[0]) as (keyof BetaRow)[]
  const cell = (value: string | number) => /[",\r\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value)
  return [columns.join(','), ...rows.map(row => columns.map(column => cell(row[column] ?? '')).join(','))].join('\n') + '\n'
}

export function playerRuns(rows: BetaRow[], expectedArms?: string[], expectedShifts?: number[]) {
  if (!rows.length) throw new Error('ERROR beta-empty seed=none week=1..52')
  const groups = new Map<string, BetaRow[]>()
  for (const row of rows.filter(row => row.profile === 'PLAYER')) {
    const key = `${row.sampleSeat}|${row.arm}|${row.seed}|${row.profileShift ?? 0}`
    const group = groups.get(key) ?? []; group.push(row); groups.set(key, group)
  }
  const arms = expectedArms ?? [...new Set(rows.map(row => row.arm))]
  for (const seat of new Set(rows.map(row => row.sampleSeat))) for (const seed of new Set(rows.map(row => row.seed))) for (const arm of arms) {
    for (const shift of expectedShifts ?? new Set(rows.map(row => row.profileShift ?? 0))) {
      if (!groups.has(`${seat}|${arm}|${seed}|${shift}`)) throw new Error(`ERROR beta-missing-pair seat=${seat} arm=${arm} seed=${seed} shift=${shift} week=1..52`)
    }
  }
  return [...groups.values()].map(group => {
    if (group.length !== 52 || new Set(group.map(row => row.week)).size !== 52 || group.some(row => row.week < 1 || row.week > 52)) {
      throw new Error(`ERROR beta-incomplete seed=${group[0].seed} week=1..52`)
    }
    const profit = safeSum(group.map(row => row.profitVnd)), revenue = safeSum(group.map(row => row.revenueVnd))
    const fills = group.filter(row => row.week >= 4 && row.fillBps !== ''), weight = safeSum(fills.map(row => row.fillWeightPacks))
    return { seat: group[0].sampleSeat, arm: group[0].arm, seed: group[0].seed, profileShift: group[0].profileShift ?? 0, profit, revenue,
      packs: safeSum(group.map(row => row.gtPacksSold)), margin: revenue > 0 ? profit / revenue : null,
      fill: weight ? fills.reduce((total, row) => total + Number(row.fillBps) * row.fillWeightPacks, 0) / weight / 10_000 : null,
      bankrupt: Math.max(...group.map(row => row.bankrupt === '' ? -1 : row.bankrupt)), weeks: group }
  })
}

export const maybeMedian = (values: number[]) => values.length ? median(values).toFixed(4) : 'n/a'
export const priceCoverArms = () => [95, 100, 105, 110].flatMap(price => [7, 14, 21].map(cover =>
  ({ id: `p${price}-c${cover}`, priceIndexBps: price * 100, coverDays: cover })))

export function selectedPriceCoverArms(input?: string[]): BetaArm[] {
  const grid = priceCoverArms()
  if (input === undefined) return grid
  const names = z.array(z.string().min(1)).nonempty().parse(input)
  if (new Set(names).size !== names.length || names.some(name => !grid.some(arm => arm.id === name))) throw new Error('Unknown or duplicate Beta arm name')
  return names.map(name => grid.find(arm => arm.id === name)!)
}

export function playerSeatSummary(rows: BetaRow[]): string[] {
  if (!rows.some(row => row.chosenSeat !== undefined)) return []
  const runs = playerRuns(rows)
  const observations = runs.map(run => {
    const final = run.weeks.find(row => row.week === 52)!
    const finals = rows.filter(row => row.week === 52 && row.arm === run.arm && row.sampleSeat === run.seat
      && row.seed === run.seed && (row.profileShift ?? 0) === run.profileShift)
    const winners = finals.filter(row => row.finalRank === 1).length
    if (!final.chosenSeat || finals.length !== 8 || !winners || finals.some(row => row.finalRank === '')) {
      throw new Error(`ERROR beta-player-seat-ranks seed=${run.seed} week=52`)
    }
    return { arm: run.arm, seat: final.chosenSeat, win: final.finalRank === 1 ? 1 / winners : 0 }
  })
  const line = (arm: string, seat: string, selected: typeof observations) => {
    const wins = selected.reduce((sum, row) => sum + row.win, 0)
    return `${arm} | ${seat} | ${wins.toFixed(4)} | ${selected.length} | ${(wins / selected.length).toFixed(4)}`
  }
  return ['Player win share by chosen seat (split canonical ties; scheduled appearances, not independent trials):',
    'With public-best, --seats/--seat-from retain sample labels; the player chooses from all public eligible seats. Repeated labels may duplicate identical matches.',
    'Arm | chosen seat | wins | appearances | win share', line('ALL', 'ALL', observations),
    ...[...new Set(observations.map(row => row.seat))].map(seat => line('ALL', seat, observations.filter(row => row.seat === seat))),
    ...[...new Set(observations.map(row => row.arm))].flatMap(arm => {
      const selected = observations.filter(row => row.arm === arm)
      return [line(arm, 'ALL', selected), ...[...new Set(selected.map(row => row.seat))].map(seat => line(arm, seat, selected.filter(row => row.seat === seat)))]
    })]
}

export function profileSeatSummary(rows: BetaRow[]): string[] {
  if (!rows.some(row => row.assignedSeat !== undefined)) return []
  const matches = new Map<string, BetaRow[]>()
  for (const row of rows) {
    const key = `${row.arm}|${row.sampleSeat}|${row.seed}|${row.profileShift ?? 0}`
    const match = matches.get(key) ?? []; match.push(row); matches.set(key, match)
  }
  const groups = new Map<string, { final: BetaRow; win: number; revenue: number; profit: number }[]>()
  for (const match of matches.values()) {
    const finals = match.filter(row => row.week === 52), winners = finals.filter(row => row.finalRank === 1).length
    if (finals.length !== 8 || new Set(finals.map(row => row.companyId)).size !== 8 || !winners
      || finals.some(row => row.finalRank === '' || row.finalRank < 1 || row.finalRank > 8)) {
      throw new Error(`ERROR beta-profile-seat-ranks seed=${match[0].seed} week=52`)
    }
    for (const final of finals) {
      const weekly = match.filter(row => row.companyId === final.companyId)
      if (weekly.length !== 52 || new Set(weekly.map(row => row.week)).size !== 52 || weekly.some(row => row.week < 1 || row.week > 52)) {
        throw new Error(`ERROR beta-profile-seat-incomplete seed=${final.seed} week=1..52`)
      }
      const key = `${final.arm} | ${final.profile} | ${final.assignedSeat}`
      const group = groups.get(key) ?? []
      group.push({ final, win: final.finalRank === 1 ? 1 / winners : 0,
        revenue: safeSum(weekly.map(row => row.revenueVnd)), profit: safeSum(weekly.map(row => row.profitVnd)) })
      groups.set(key, group)
    }
  }
  const isV2 = (group: { final: BetaRow }[]) => group.every(({ final }) => final.tier &&
    [final.v2ProfitScoreBps, final.v2SeatShareScoreBps, final.v2CapitalScoreBps, final.v2ResilienceScoreBps].every(value => typeof value === 'number'))
  const sections = [false, true].flatMap(v2 => {
    const selected = [...groups].filter(([, group]) => Boolean(isV2(group)) === v2)
    if (!selected.length) return []
    return [v2
      ? 'Arm | profile | assigned seat | wins | appearances | score | v2 profit vs par | v2 seat share | v2 capital | v2 resilience | tiers | revenue VND | profit VND | terminal cash VND'
      : 'Arm | profile | assigned seat | wins | appearances | score | equity | profit score | share | resilience | revenue VND | profit VND | terminal cash VND (v1 parts)',
    ...selected.map(([key, group]) => {
      const mean = (values: number[]) => (values.reduce((sum, value) => sum + value / values.length, 0)).toFixed(4)
      const score = (field: keyof BetaRow) =>
        group.every(row => typeof row.final[field] === 'number') ? mean(group.map(row => Number(row.final[field]))) : 'n/a'
      const parts: (keyof BetaRow)[] = v2
        ? ['v2ProfitScoreBps', 'v2SeatShareScoreBps', 'v2CapitalScoreBps', 'v2ResilienceScoreBps']
        : ['equityScoreBps', 'profitScoreBps', 'marketShareScoreBps', 'resilienceScoreBps']
      const tiers = ['S', 'A', 'B', 'C', 'D'].map(tier => `${tier}${group.filter(row => row.final.tier === tier).length}`).join(' ')
      return `${key} | ${group.reduce((sum, row) => sum + row.win, 0).toFixed(4)} | ${group.length} | ${[
        score('scoreBps'), ...parts.map(score), ...(v2 ? [tiers] : []),
        mean(group.map(row => row.revenue)), mean(group.map(row => row.profit)), mean(group.map(row => row.final.cashVnd)),
      ].join(' | ')}`
    })]
  })
  return ['Profile × assigned seat (all scheduled matches; means per appearance, weighted score parts in bps):', ...sections]
}
