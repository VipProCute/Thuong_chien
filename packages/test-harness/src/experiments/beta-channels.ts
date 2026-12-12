import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { availableParallelism } from 'node:os'
import { Worker } from 'node:worker_threads'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, SeedSchema, type CompanyChannelState, type Content, type LedgerEntry, type MatchState, type OnlineChannelContent, type OwnerOnlineOrder, type WeeklyReport } from '@tc/contracts'
import { createInitialState, makeResolveWeek, marketModels, roundCommands, setupPicks, startMatch, validateCommands } from '@tc/sim-core'
import { pruneOnlineOrdersValidated } from '../../../sim-core/src/channels/online.ts'
import { TRIAL_WEEKS, canonicalChannelBuild, channelPlayer, recordOnlineHistory, type CanonicalChannelBuild, type ChannelBuild, type OnlinePolicyDecision, type OnlinePolicyHistory } from '../channel-player.ts'
import { median } from '../experiment.ts'
import { BETA_PRESET, matchConfig } from '../match.ts'
import { eligibleSeats, experimentContent, profiles, safeSum, weeklyRows, type Seat } from './beta-common.ts'
import { wilson } from './beta-risk.ts'

export const arms = ['gt-only', 'gt-owned', 'cluster-chain', 'hybrid'] as const
export const b10Arms = ['gt-only', 'gt-marketplace', 'gt-d2c'] as const
const armSchema = z.enum([...arms, 'gt-marketplace', 'gt-d2c', 'replace-one', 'chain']).transform(canonicalChannelBuild)
const optionsSchema = z.strictObject({
  seeds: z.number().int().positive().max(10_000).default(1), seedFrom: SeedSchema.default(1),
  seats: z.union([z.literal('default'), z.array(z.string().min(1)).nonempty()]).default('default'),
  b10: z.boolean().default(false), forceOpen: z.boolean().default(false),
}).refine(row => row.seedFrom + row.seeds - 1 <= 0xffff_ffff, 'Seed range exceeds uint32')
  .refine(row => !row.forceOpen || row.b10, '--force-open requires B-10 (--b10)')

export function createExperiment(input: z.input<typeof optionsSchema> = {}, content = loadContent('an-phu-beta')) {
  const options = optionsSchema.parse(input), offered = eligibleSeats(content)
  // The GDD Hợp row is not content metadata; availability and pack eligibility are public catalogue facts.
  const suitable = ['C03', 'C05', 'C16', 'C17', 'C18', 'C19', 'C20'].filter(categoryId =>
    content.channels?.onlineSkuEligibility.some(row => row.categoryId === categoryId && row.onlineAllowed
      && (categoryId !== 'C05' || row.packClass === 'LARGE')
      && content.skus.some(sku => sku.id === row.skuId && sku.categoryId === categoryId)))
  const defaults = options.b10 ? suitable.filter(categoryId => offered.some(row => row.categoryId === categoryId)) : ['C10', 'C11', 'C15', 'C07']
  const ids = options.seats === 'default' ? defaults.map(categoryId => {
    const seat = offered.find(row => row.categoryId === categoryId)
    if (!seat) throw new Error(`No offered seat for ${categoryId}`)
    return seat.id
  }) : options.seats
  if (new Set(ids).size !== ids.length || ids.some(id => !offered.some(row => row.id === id))) throw new Error('Unknown or duplicate offered seat')
  const seats = ids.map(id => offered.find(row => row.id === id)!)
  if (options.b10 && (!seats.length || seats.some(seat => !suitable.includes(seat.categoryId)))) throw new Error('B-10 requires eligible offered Hợp seats (C05 large packs only)')
  if (options.b10 && new Set(seats.map(seat => seat.categoryId)).size !== seats.length) throw new Error('B-10 requires one seat per category')
  if (!options.b10 && options.seats === 'default' && !content.channels?.onlineSkuEligibility.some(row => row.categoryId === 'C07' && row.onlineAllowed)) {
    throw new Error('Default C07 comparison has no eligible online SKU')
  }
  return { name: 'beta-channels' as const, weeks: 52 as const, seeds: Array.from({ length: options.seeds }, (_, index) => options.seedFrom + index), seats,
    ...(options.b10 ? { mode: 'b10' as const, arms: b10Arms } : {}), ...(options.forceOpen ? { forceOpen: true as const } : {}) }
}

const onlineNumericFields = ['marketplaceOrders', 'd2cOrders', 'marketplaceRevenueVnd', 'd2cRevenueVnd',
  'marketplaceCogsVnd', 'd2cCogsVnd', 'marketplaceFeesVnd', 'd2cFeesVnd'] as const
type OnlineTelemetry = Partial<Record<typeof onlineNumericFields[number], number>> & {
  openingRejection?: string; admittedSkus?: string; provisionedPacks?: number; stockFit?: string
  trialWeeks?: number; closedAfterTrial?: boolean; forcedOpen?: true
}

export type ChannelRow = OnlineTelemetry & {
  seat: string; arm: CanonicalChannelBuild; seed: number; weeks: number; profitVnd: number; minCashVnd: number; minCashWeek: number
  allSitesOpenWeek: number | null; storeWagesVnd: number
  gtUnlockWeek: number; ownedUnlockWeek: number | null; marketplaceUnlockWeek: number | null; d2cUnlockWeek: number | null; onlineEligible: boolean
  channelCapexVnd: number; channelFeesVnd: number; channelContributionVnd: number; onlineContributionVnd: number
  endingCashVnd: number; equippedPortfolio: string; siteBids: number; unsignedSiteBids: number
  techCapexVnd: number; techFeesVnd: number; paybackWeek: number | null; bankrupt: boolean
  scoreV2Bps: number | null; rank: number | null; onlineOrders: number; smallOnlineOrders: number; smallOnlineLosses: number
  valueSmallOnlineOrders: number; valueSmallOnlineLosses: number
  worstSmallOrderProfitVnd: number | null; worstSmallOrderFreightVnd: number | null; blockers: string
}
export type ChannelTrace = ChannelRow & {
  week: number; weeklyProfitVnd: number; cashVnd: number; stateHash: string
  ownedRevenueVnd: number; ownedPacks: number; ownedCogsVnd: number; ownedSpoilageVnd: number
  ownedFixedVnd: number; ownedShelfPacks: number; salesStaff: number; payrollVnd: number
}
export type ChannelSiteTrace = {
  seat: string; arm: CanonicalChannelBuild; seed: number; week: number; siteId: string; skuId: string
  status: string; activationWeek: number | null; shelfPacks: number; serviceAdmittedPacks: number; ownedPacks: number
  shelfPriceVnd: number; storeFixedVnd: number; storeWagesVnd: number; staffed: boolean
}
const pnlAccounts = new Set(['revenue', 'cogs', 'rent', 'channel_fees', 'spoilage'])
const ownedCauses = new Set(['Owned store consumer sale', 'Retail site weekly fixed cost', 'Hàng hết hạn tại cửa hàng'])
const onlineCauses = new Set(['Online weekly fixed fee', 'Online order packing and shipping', 'Online order delivered',
  'Refused online order returned', 'Delivered online order returned'])
const debit = (entries: LedgerEntry[], account: string) => safeSum(entries.flatMap(row => row.lines)
  .filter(row => row.account === account).map(row => row.debit - row.credit))
const contribution = (entries: LedgerEntry[]) => safeSum(entries.flatMap(row => row.lines)
  .filter(row => pnlAccounts.has(row.account)).map(row => row.credit - row.debit))

export function paybackWeek(previous: number | null, week: number, opened: boolean, contributionVnd: number, capexVnd: number) {
  return previous ?? (opened && contributionVnd >= capexVnd ? week : null)
}

function completedOnlineOrders(opening: CompanyChannelState | undefined, closing: CompanyChannelState | undefined,
  terms: readonly OnlineChannelContent[], week: number) {
  const liveIds = (channels: CompanyChannelState | undefined, horizon: number) => new Set(channels
    // Ignore retention age: current-week orders can be final too, but the engine retains them until next week.
    ? pruneOnlineOrdersValidated({ ...channels, onlineOrders: channels.onlineOrders.map(order => ({ ...order, placedDay: 0 })) }, terms, horizon).onlineOrders.map(order => order.id) : [])
  const openingLive = liveIds(opening, week - 1), closingLive = liveIds(closing, week)
  const alreadyFinal = new Set(opening?.onlineOrders.filter(order => !openingLive.has(order.id)).map(order => order.id))
  const orders = new Map([...(opening?.onlineOrders ?? []), ...(closing?.onlineOrders ?? [])].map(order => [order.id, order]))
  return [...orders.values()].filter(order => order.status !== 'CANCELLED' && !alreadyFinal.has(order.id) && !closingLive.has(order.id))
}

export function finalizedOnlineOrders(opening: CompanyChannelState | undefined, closing: CompanyChannelState | undefined,
  entries: LedgerEntry[], terms: readonly OnlineChannelContent[], week: number): OwnerOnlineOrder[] {
  const closingIds = new Set(closing?.onlineOrders.map(order => order.id))
  const postings = new Map(entries.filter(entry => entry.week === week && entry.companyId === (closing ?? opening)?.companyId)
    .map(entry => [entry.txId, entry]))
  return completedOnlineOrders(opening, closing, terms, week).map(order => {
    if (closingIds.has(order.id)) return order
    const corrected = { ...order, fees: { ...order.fees }, settlement: order.settlement && { ...order.settlement } }
    // Pruning removes the closing snapshot, not the original transit-lot costs needed by the policy.
    for (const action of ['deliver', 'return', 'settle']) {
      const entry = postings.get(`online-${action}-${order.id}`)
      if (!entry) continue
      const day = (entry.week - 1) * 7 + entry.day
      if (entry.txId === `online-deliver-${order.id}` && entry.cause === 'Online order delivered') {
        corrected.status = 'DELIVERED'; corrected.deliveredDay = day; corrected.recognizedRevenueVnd = order.grossVnd
        const fee = debit([entry], 'channel_fees')
        if (order.kind === 'MARKETPLACE') corrected.fees.platformVnd = fee
        else corrected.fees.paymentVnd = fee
      }
      if (entry.txId === `online-return-${order.id}`) {
        corrected.status = entry.cause === 'Refused online order returned' ? 'REFUSED' : 'RETURNED'
        corrected.returnedDay = day; corrected.recognizedRevenueVnd = 0
        corrected.fees.returnHandlingVnd = safeSum(entry.lines.filter(line => line.account === 'channel_fees').map(line => line.debit))
      }
      if (entry.txId === `online-settle-${order.id}` && corrected.settlement) corrected.settlement.outstandingVnd = 0
    }
    if (corrected.status === 'RETURNED' && corrected.settlement) corrected.settlement.outstandingVnd = 0
    return corrected
  })
}

// GDD §4.12 example basket 120,000; shortcut: fixed threshold, revisit per category if R33 targets change.
export const SMALL_ORDER_VND = 100_000

export function smallOrderEvidence(opening: CompanyChannelState | undefined, closing: CompanyChannelState | undefined,
  entries: LedgerEntry[], terms: readonly OnlineChannelContent[], week: number) {
  const completed = completedOnlineOrders(opening, closing, terms, week)
  const closingIds = new Set(closing?.onlineOrders.map(order => order.id))
  const small = completed.filter(row => safeSum(row.lines.map(line => line.qty)) === 1)
  const valueSmall = completed.filter(row => row.grossVnd < SMALL_ORDER_VND)
  const prunedPostings = new Map<string, LedgerEntry[]>()
  for (const entry of entries.filter(entry => entry.week === week && entry.companyId === (closing ?? opening)?.companyId)) {
    if (!/^online-(deliver|return|settle)-/.test(entry.txId)) continue
    const id = entry.txId.replace(/^online-(deliver|return|settle)-/, '')
    const rows = prunedPostings.get(id) ?? []; rows.push(entry); prunedPostings.set(id, rows)
  }
  const measured = completed.flatMap(order => {
    if (!order.transitLots) return []
    const cogs = order.status === 'DELIVERED' ? safeSum(order.transitLots.map(lot => safeSum([lot.qty * lot.unitCostVnd, lot.costRemainderVnd]))) : 0
    const fees = safeSum(Object.entries(order.fees).filter(([key]) => order.status !== 'RETURNED' || !['platformVnd', 'paymentVnd'].includes(key)).map(([, value]) => value))
    // A pruned order's opening snapshot needs this week's delivery/return P&L; retained copies already include it.
    const delta = closingIds.has(order.id) ? 0 : contribution(prunedPostings.get(order.id) ?? [])
    return [{ order, profit: safeSum([order.recognizedRevenueVnd, -cogs, -fees, delta]), freight: order.fees.sellerShippingVnd }]
  }).sort((a, b) => a.profit - b.profit)
  const onePack = measured.filter(row => safeSum(row.order.lines.map(line => line.qty)) === 1)
  return { onlineOrders: completed.length, smallOnlineOrders: small.length, smallOnlineLosses: onePack.filter(row => row.profit < 0).length,
    valueSmallOnlineOrders: valueSmall.length,
    valueSmallOnlineLosses: measured.filter(row => row.order.grossVnd < SMALL_ORDER_VND && row.profit < 0).length,
    worstSmallOrderProfitVnd: onePack[0]?.profit ?? null, worstSmallOrderFreightVnd: onePack[0]?.freight ?? null }
}

export function onlineKindEvidence(opening: CompanyChannelState | undefined, closing: CompanyChannelState | undefined,
  entries: LedgerEntry[], terms: readonly OnlineChannelContent[], week: number, finalized: readonly OwnerOnlineOrder[]) {
  const orders = new Map([...(opening?.onlineOrders ?? []), ...(closing?.onlineOrders ?? [])].map(order => [order.id, order]))
  const byKind = new Map(terms.map(term => [term.kind, [] as LedgerEntry[]]))
  const companyId = (closing ?? opening)?.companyId
  // The round reposts channel entries under generic tx_<week>_<n> ids (unique server keys), so only a single-kind company is attributable.
  const kinds = [...new Set([...(opening?.onlineChannels ?? []), ...(closing?.onlineChannels ?? [])].map(channel => channel.kind))]
  const soleKind = kinds.length === 1 ? kinds[0] : undefined
  for (const entry of entries.filter(entry => entry.week === week && entry.companyId === companyId)) {
    if (entry.cause === 'Online weekly fixed fee') {
      const active = closing?.onlineChannels.filter(channel => channel.status === 'OPEN' && channel.activationWeek <= week) ?? []
      const allocations = active.map(channel => {
        const fixed = terms.find(term => term.kind === channel.kind)?.weeklyFixedVnd
        if (fixed == null) throw new Error('Unresolved online fixed fee allocation')
        byKind.get(channel.kind)!.push({ ...entry, lines: [{ account: 'channel_fees', debit: fixed, credit: 0 }] })
        return fixed
      })
      if (safeSum(allocations) !== debit([entry], 'channel_fees')) throw new Error('Online fixed fee does not reconcile')
    } else if (entry.cause === 'Online channel setup') {
      const kind = terms.find(term => entry.txId === `online-setup-${companyId}-${term.kind}-w${week}`)?.kind ?? soleKind
      if (!kind) throw new Error('Unknown online setup kind')
      byKind.get(kind)!.push(entry)
    } else if (onlineCauses.has(entry.cause)) {
      const id = entry.txId.replace(/^online-(dispatch|deliver|return)-/, '')
      const kind = orders.get(id)?.kind ?? soleKind
      if (!kind) throw new Error(`Missing online ledger order ${id}`)
      byKind.get(kind)!.push(entry)
    }
  }
  const marketplace = byKind.get('MARKETPLACE') ?? [], d2c = byKind.get('D2C') ?? []
  return { marketplaceOrders: finalized.filter(order => order.kind === 'MARKETPLACE').length,
    d2cOrders: finalized.filter(order => order.kind === 'D2C').length,
    marketplaceRevenueVnd: safeSum([-debit(marketplace, 'revenue')]), d2cRevenueVnd: safeSum([-debit(d2c, 'revenue')]),
    marketplaceCogsVnd: debit(marketplace, 'cogs'), d2cCogsVnd: debit(d2c, 'cogs'),
    marketplaceFeesVnd: debit(marketplace, 'channel_fees'), d2cFeesVnd: debit(d2c, 'channel_fees') }
}

export function createChannelResolver(observed: Map<string, { admitted: number; sold: number }>) {
  const model = marketModels[BETA_PRESET.model]!
  return makeResolveWeek({ [model.id]: { ...model, sellOutDay(input) {
    const admitted = input.shelves.filter(row => row.supplierCompanyId === 'player' && row.outletId.startsWith('owned_'))
      .map(row => ({ key: `${row.outletId.slice(6)}|${row.skuId}`, qty: row.qty }))
    const result = model.sellOutDay(input)
    for (const shelf of admitted) {
      const value = observed.get(shelf.key) ?? { admitted: 0, sold: 0 }
      value.admitted = safeSum([value.admitted, shelf.qty])
      observed.set(shelf.key, value)
    }
    for (const sale of result.sales.filter(row => row.supplierCompanyId === 'player' && row.outletId.startsWith('owned_'))) {
      const key = `${sale.outletId.slice(6)}|${sale.skuId}`
      const value = observed.get(key) ?? { admitted: 0, sold: 0 }
      value.sold = safeSum([value.sold, sale.qty])
      observed.set(key, value)
    }
    return result
  } } })
}

export function channelSiteRows(content: Content, before: MatchState, after: MatchState,
  identity: Pick<ChannelRow, 'seat' | 'arm' | 'seed'>, observed: Map<string, { admitted: number; sold: number }>): ChannelSiteTrace[] {
  const player = before.companies.find(company => company.id === 'player')!, week = before.round
  const channels = after.channelsState?.companies.find(row => row.companyId === player.id)
  const homeSites = content.channels!.retailSites.filter(site => site.regionId === player.regionId)
    .sort((a, b) => a.openingCostVnd - b.openingCostVnd || a.id.localeCompare(b.id))
  let skip = identity.arm === 'replace-one' ? 0 : content.startingWorkforce.sales
  const paidStoreStaff = player.workforce.filter(group => group.role === 'sales' && group.effectiveDay <= (week - 1) * 7 + 1).flatMap(group => {
    const route = Math.min(skip, group.headcount); skip -= route
    return Array.from({ length: group.headcount - route }, () => group.weeklyWageVnd)
  })
  const ownedSites = homeSites.filter(site => channels?.retailSites.some(signed => signed.siteId === site.id && signed.status !== 'CLOSED'))
  if (['gt-owned', 'cluster-chain', 'hybrid', 'replace-one'].includes(identity.arm) && (identity.arm === 'cluster-chain' || !ownedSites.length)
    && paidStoreStaff.length > safeSum(ownedSites.map(site => site.staffRequired ?? 0))) {
    const candidate = homeSites.find(site => !after.channelsState!.companies.some(company => company.retailSites.some(row => row.siteId === site.id && row.status !== 'CLOSED')))
    if (candidate) ownedSites.push(candidate)
  }
  let staffOffset = 0
  return ownedSites.flatMap(site => {
    const signed = channels?.retailSites.find(row => row.siteId === site.id)
    const assigned = paidStoreStaff.slice(staffOffset, staffOffset + (site.staffRequired ?? 0)); staffOffset += assigned.length
    return content.skus.filter(row => row.categoryId === player.categoryId).map(sku => {
      const evidence = observed.get(`${site.id}|${sku.id}`)
      return { seat: identity.seat, arm: identity.arm, seed: identity.seed, week, siteId: site.id, skuId: sku.id,
        status: signed?.status ?? 'HIRING', activationWeek: signed?.activationWeek ?? null,
        shelfPacks: safeSum(channels?.ownedShelfLots.filter(lot => lot.location.siteId === site.id && lot.skuId === sku.id).map(lot => lot.qty) ?? []),
        serviceAdmittedPacks: evidence?.admitted ?? 0, ownedPacks: evidence?.sold ?? 0,
        shelfPriceVnd: sku.shelfPriceVnd,
        storeFixedVnd: signed?.status === 'OPEN' && signed.activationWeek <= week ? signed.weeklyFixedCashCostVnd : 0,
        storeWagesVnd: safeSum(assigned), staffed: assigned.length >= (site.staffRequired ?? 0) }
    })
  })
}

export function runChannelArm(content: Content, seat: Seat, seed: number, arm: ChannelBuild, testWeeks = 52,
  b10 = arm === 'gt-marketplace' || arm === 'gt-d2c', forceOpen = false) {
  optionsSchema.parse({ b10, forceOpen })
  const weeks = z.number().int().min(1).max(52).parse(testWeeks)
  SeedSchema.parse(seed)
  const canonicalArm = armSchema.parse(arm)
  if (forceOpen && canonicalArm !== 'gt-only' && canonicalArm !== 'gt-marketplace' && canonicalArm !== 'gt-d2c') {
    throw new Error('--force-open requires a B-10 arm')
  }
  const config = matchConfig(seed, content, BETA_PRESET.model, 'utility-v3', 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  let state = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
    ...profiles.map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))])
  state = startMatch(state, setupPicks(state, config, content, { regionId: seat.regionId, categoryId: seat.categoryId }), content, 30_000)
  const initialCash = state.companies.find(row => row.id === 'player')!.cash
  const row: ChannelRow = { seat: seat.id, arm: canonicalArm, seed, weeks: 0, profitVnd: 0, minCashVnd: initialCash, minCashWeek: 0,
    allSitesOpenWeek: null, storeWagesVnd: 0,
    gtUnlockWeek: 1, ownedUnlockWeek: null, marketplaceUnlockWeek: null, d2cUnlockWeek: null,
    onlineEligible: content.channels?.onlineSkuEligibility.some(row => row.categoryId === seat.categoryId && row.onlineAllowed) ?? false,
    channelCapexVnd: 0, channelFeesVnd: 0, channelContributionVnd: 0, onlineContributionVnd: 0,
    endingCashVnd: initialCash, equippedPortfolio: '', siteBids: 0, unsignedSiteBids: 0,
    techCapexVnd: 0, techFeesVnd: 0, paybackWeek: null, bankrupt: false, scoreV2Bps: null, rank: null,
    onlineOrders: 0, smallOnlineOrders: 0, smallOnlineLosses: 0, valueSmallOnlineOrders: 0, valueSmallOnlineLosses: 0,
    worstSmallOrderProfitVnd: null, worstSmallOrderFreightVnd: null, blockers: '' }
  if (b10) Object.assign(row, { openingRejection: '', admittedSkus: '', provisionedPacks: 0, trialWeeks: 0, closedAfterTrial: false,
    ...Object.fromEntries(onlineNumericFields.map(key => [key, 0])), stockFit: '' })
  const history: OnlinePolicyHistory = new Map(), admittedSkus = new Set<string>(), rejections: string[] = []
  const traces: ChannelTrace[] = [], siteTraces: ChannelSiteTrace[] = [], blockers = new Set<string>()
  const observed = new Map<string, { admitted: number; sold: number }>()
  const resolveWeek = createChannelResolver(observed)
  let previous: WeeklyReport | undefined, week = 0
  try {
    for (week = 1; week <= weeks; week++) {
      state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
      let decision: OnlinePolicyDecision = { openingRejection: null, admittedSkus: [], provisionedPacks: 0, trialWeeks: 0, closedAfterTrial: false, stockFit: '' }
      const policy = b10 && (canonicalArm === 'gt-marketplace' || canonicalArm === 'gt-d2c')
        ? { history, ...(forceOpen ? { forceOpen: true } : {}), observe: (value: OnlinePolicyDecision) => { decision = value } } : undefined
      const commands = [...(week === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }] : []), ...channelPlayer(state, content, previous, arm, policy)]
      const checked = validateCommands(state, 'player', commands, content, config)
      for (const rejected of checked.rejected) {
        if (!['OPEN_RETAIL_SITE', 'OPEN_ONLINE_CHANNEL', 'SET_ONLINE_PRICE', 'SET_CHANNEL_MIX'].includes(rejected.command.type)) {
          throw new Error(`${rejected.command.type}: ${rejected.reason}`)
        }
        blockers.add(`${rejected.command.type}${'kind' in rejected.command ? `/${rejected.command.kind}` : ''}: ${rejected.reason}`)
      }
      observed.clear()
      const resolved = resolveWeek(state, roundCommands(state, config, content, checked.accepted.map(row => row.command)), config, content)
      const entries = resolved.ledger.filter(entry => entry.companyId === 'player')
      const metrics = weeklyRows({ id: arm, priceIndexBps: 10_000, coverDays: 14 }, seat, seed, state, resolved).find(row => row.companyId === 'player')!
      row.profitVnd = safeSum([row.profitVnd, metrics.profitVnd])
      let cash = state.companies.find(row => row.id === 'player')!.cash
      for (let day = 1; day <= 7; day++) {
        cash = safeSum([cash, debit(entries.filter(entry => entry.day === day), 'cash')])
        if (cash < row.minCashVnd) { row.minCashVnd = cash; row.minCashWeek = week }
      }
      if (cash !== metrics.cashVnd) throw new Error('Daily cash trace does not reconcile')
      const setup = entries.filter(entry => entry.cause === 'Online channel setup')
      row.channelCapexVnd = safeSum([row.channelCapexVnd, debit(entries, 'fixed_asset'), debit(setup, 'channel_fees')])
      row.channelFeesVnd = safeSum([row.channelFeesVnd, debit(entries.filter(entry => ownedCauses.has(entry.cause) || onlineCauses.has(entry.cause)), 'channel_fees'),
        debit(entries.filter(entry => ownedCauses.has(entry.cause)), 'rent')])
      row.channelContributionVnd = safeSum([row.channelContributionVnd, contribution(entries.filter(entry => ownedCauses.has(entry.cause) || onlineCauses.has(entry.cause)))])
      row.onlineContributionVnd = safeSum([row.onlineContributionVnd, contribution(entries.filter(entry => onlineCauses.has(entry.cause))), -debit(setup, 'channel_fees')])
      row.techCapexVnd = safeSum([row.techCapexVnd, metrics.techInvestmentVnd])
      row.techFeesVnd = safeSum([row.techFeesVnd, metrics.techFeesVnd])
      const channels = resolved.state.channelsState?.companies.find(row => row.companyId === 'player')
      const bids = checked.accepted.map(row => row.command).filter(row => row.type === 'OPEN_RETAIL_SITE')
      row.siteBids += bids.length
      row.unsignedSiteBids += bids.filter(bid => !channels?.retailSites.some(site => site.siteId === bid.siteId && site.signedWeek === week)).length
      row.equippedPortfolio = resolved.state.techState?.companies.find(row => row.companyId === 'player')?.products
        .filter(product => product.equipped).map(product => `${product.familyId}:${product.stars}`).sort().join(' ') ?? ''
      row.endingCashVnd = metrics.cashVnd
      row.ownedUnlockWeek ??= channels?.retailSites.filter(site => site.activationWeek <= week && site.status === 'OPEN')
        .sort((a, b) => a.activationWeek - b.activationWeek)[0]?.activationWeek ?? null
      row.marketplaceUnlockWeek ??= channels?.onlineChannels.find(channel => channel.kind === 'MARKETPLACE' && channel.activationWeek <= week && channel.status === 'OPEN')?.activationWeek ?? null
      row.d2cUnlockWeek ??= channels?.onlineChannels.find(channel => channel.kind === 'D2C' && channel.activationWeek <= week && channel.status === 'OPEN')?.activationWeek ?? null
      const siteRows = channelSiteRows(content, state, resolved.state, row, observed)
      siteTraces.push(...siteRows)
      const weeklyStoreWages = safeSum([...new Map(siteRows.map(trace => [trace.siteId, trace.storeWagesVnd])).values()])
      row.storeWagesVnd = safeSum([row.storeWagesVnd, weeklyStoreWages])
      row.channelContributionVnd = safeSum([row.channelContributionVnd, -weeklyStoreWages])
      const homeSites = content.channels!.retailSites.filter(site => site.regionId === seat.regionId)
      if (homeSites.length && homeSites.every(site => siteRows.some(trace => trace.siteId === site.id && trace.status === 'OPEN' && trace.staffed))) {
        row.allSitesOpenWeek ??= week
      }
      const opened = [row.ownedUnlockWeek, row.marketplaceUnlockWeek, row.d2cUnlockWeek].some(value => value !== null)
      row.paybackWeek = paybackWeek(row.paybackWeek, week, opened, row.channelContributionVnd, row.channelCapexVnd)
      row.bankrupt ||= Boolean(resolved.state.scoring?.companies.find(company => company.companyId === 'player')?.insolvent)
      const final = resolved.report.finalResult?.rankings.find(company => company.companyId === 'player')
      row.scoreV2Bps = final?.v2 ? final.scoreBps : null
      row.rank = final?.rank ?? null
      const evidence = smallOrderEvidence(state.channelsState?.companies.find(row => row.companyId === 'player'),
        channels, entries, content.channels?.onlineChannels ?? [], week)
      if (b10) {
        const opening = state.channelsState?.companies.find(row => row.companyId === 'player')
        const terms = content.channels?.onlineChannels ?? []
        const finalized = finalizedOnlineOrders(opening, channels, entries, terms, week)
        if (policy) recordOnlineHistory(history, finalized)
        const values = onlineKindEvidence(opening, channels, entries, terms, week, finalized)
        for (const key of onlineNumericFields) row[key] = safeSum([row[key]!, values[key]])
        if (decision.openingRejection) rejections.push(`w${week}:${decision.openingRejection}`)
        for (const sku of decision.admittedSkus) admittedSkus.add(sku)
        row.openingRejection = rejections.join('; ')
        row.admittedSkus = [...admittedSkus].sort().join(' ')
        // A stock target, not cumulative purchases: the weekly trace and terminal row retain the current working capital target.
        row.provisionedPacks = decision.provisionedPacks
        row.stockFit = decision.stockFit
        row.trialWeeks = Math.max(row.trialWeeks ?? 0, decision.trialWeeks)
        row.closedAfterTrial ||= decision.closedAfterTrial
        if (decision.forcedOpen) row.forcedOpen = true
      }
      row.onlineOrders += evidence.onlineOrders
      row.smallOnlineOrders += evidence.smallOnlineOrders
      row.smallOnlineLosses += evidence.smallOnlineLosses
      row.valueSmallOnlineOrders += evidence.valueSmallOnlineOrders
      row.valueSmallOnlineLosses += evidence.valueSmallOnlineLosses
      if (evidence.worstSmallOrderProfitVnd !== null && (row.worstSmallOrderProfitVnd === null || evidence.worstSmallOrderProfitVnd < row.worstSmallOrderProfitVnd)) {
        row.worstSmallOrderProfitVnd = evidence.worstSmallOrderProfitVnd
        row.worstSmallOrderFreightVnd = evidence.worstSmallOrderFreightVnd
      }
      row.weeks = week; row.blockers = [...blockers].sort().join('; ')
      const player = resolved.state.companies.find(company => company.id === 'player')!
      const ownedSales = entries.filter(entry => entry.cause === 'Owned store consumer sale')
      traces.push({ ...row, ...(b10 ? { openingRejection: decision.openingRejection ?? '', admittedSkus: [...decision.admittedSkus].sort().join(' '),
        trialWeeks: decision.trialWeeks, closedAfterTrial: decision.closedAfterTrial } : {}),
        week, weeklyProfitVnd: metrics.profitVnd, cashVnd: metrics.cashVnd, stateHash: resolved.stateHash,
        ownedRevenueVnd: -debit(ownedSales, 'revenue'),
        ownedPacks: resolved.report.channelRevenue?.find(channel => channel.channel === 'OWNED_STORE')?.packs ?? 0,
        ownedCogsVnd: debit(ownedSales, 'cogs'),
        ownedSpoilageVnd: debit(entries.filter(entry => entry.cause === 'Hàng hết hạn tại cửa hàng'), 'spoilage'),
        ownedFixedVnd: safeSum(['rent', 'channel_fees'].map(account => debit(entries.filter(entry => entry.cause === 'Retail site weekly fixed cost'), account))),
        ownedShelfPacks: safeSum(channels?.ownedShelfLots.map(lot => lot.qty) ?? []),
        salesStaff: safeSum(player.workforce.filter(staff => staff.role === 'sales').map(staff => staff.headcount)),
        payrollVnd: debit(entries, 'wages') })
      state = resolved.state; previous = resolved.report
      if (weeks === 52 && week % 13 === 0) console.log(`beta-channels seed=${seed} seat=${seat.id} arm=${arm} week=${week}/52`)
    }
    if (weeks === 52 && (row.scoreV2Bps === null || row.rank === null)) throw new Error('Missing canonical v2 final score/rank')
  } catch (cause) {
    throw new Error(`ERROR beta-channels arm=${arm} seat=${seat.id} seed=${seed} week=${week}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
  }
  return { row, traces, siteTraces }
}

export function summarizeChannels(rows: ChannelRow[], weeks = 52, selectedArms: readonly CanonicalChannelBuild[] = arms) {
  if (!rows.length || rows.some(row => row.weeks !== weeks)
    || new Set(rows.map(row => `${row.seat}|${row.seed}|${row.arm}`)).size !== rows.length) throw new Error('Incomplete or duplicate channel runs')
  if (!selectedArms.includes('gt-only') || new Set(selectedArms).size !== selectedArms.length
    || rows.some(row => !selectedArms.includes(row.arm))) throw new Error('Invalid paired channel arms')
  for (const row of rows) for (const arm of selectedArms) {
    if (!rows.some(peer => peer.seat === row.seat && peer.seed === row.seed && peer.arm === arm)) throw new Error('Missing paired channel arm')
  }
  const distribution = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b)
    return { median: sorted.length ? median(sorted) : null, p10: sorted[Math.max(0, Math.ceil(sorted.length * 0.1) - 1)] ?? null,
      p90: sorted[Math.max(0, Math.ceil(sorted.length * 0.9) - 1)] ?? null }
  }
  return ['ALL', ...new Set(rows.map(row => row.seat))].flatMap(seat => selectedArms.map(arm => {
    const selected = rows.filter(row => row.arm === arm && (seat === 'ALL' || row.seat === seat))
    const wins = selected.filter(row => row.profitVnd > rows.find(peer => peer.seat === row.seat && peer.seed === row.seed && peer.arm === 'gt-only')!.profitVnd).length
    const recovered = selected.filter(row => row.paybackWeek !== null)
    const built = selected.filter(row => arm === 'gt-only' || (arm === 'gt-marketplace' ? row.marketplaceUnlockWeek !== null
      : arm === 'gt-d2c' ? row.d2cUnlockWeek !== null
        : arm === 'cluster-chain' ? row.allSitesOpenWeek !== null
          : arm !== 'hybrid' ? row.ownedUnlockWeek !== null
            : row.ownedUnlockWeek !== null && (!row.onlineEligible || row.marketplaceUnlockWeek !== null || row.d2cUnlockWeek !== null)))
    return { seat, arm, runs: selected.length, profitVnd: distribution(selected.map(row => row.profitVnd)),
      viable: selected.filter(row => row.profitVnd > 0 && !row.bankrupt).length,
      viableShare: selected.filter(row => row.profitVnd > 0 && !row.bankrupt).length / selected.length,
      realizedBuilds: built.length, viableRealizedBuilds: built.filter(row => row.profitVnd > 0 && !row.bankrupt).length,
      recovered: recovered.length, medianPaybackWeek: distribution(recovered.map(row => row.paybackWeek!)).median,
      pairedWinsVsGt: arm === 'gt-only' ? null : wins, pairedWinShareVsGt: arm === 'gt-only' ? null : wins / selected.length,
      pairedWinWilson95: arm === 'gt-only' ? null : wilson(wins, selected.length) }
  }))
}

export function summarizeB10Channels(rows: ChannelRow[], weeks = 52, seats: readonly Seat[] = []) {
  summarizeChannels(rows, weeks, b10Arms)
  const categoryBySeat = new Map(seats.map(seat => [seat.id, seat.categoryId]))
  for (const row of rows) if (!categoryBySeat.has(row.seat)) {
    const categoryId = /-(C\d{2})$/.exec(row.seat)?.[1]
    if (!categoryId) throw new Error(`Cannot identify B-10 seat category: ${row.seat}`)
    categoryBySeat.set(row.seat, categoryId)
  }
  const telemetry = (selected: ChannelRow[]) => ({
    ...Object.fromEntries(onlineNumericFields.map(key => [key, safeSum(selected.map(row => row[key] ?? 0))])),
    smallOrderThresholdVnd: SMALL_ORDER_VND,
    smallOnlineOrders: safeSum(selected.map(row => row.smallOnlineOrders)),
    smallOnlineLosses: safeSum(selected.map(row => row.smallOnlineLosses)),
    valueSmallOnlineOrders: safeSum(selected.map(row => row.valueSmallOnlineOrders)),
    valueSmallOnlineLosses: safeSum(selected.map(row => row.valueSmallOnlineLosses)),
    trialWeeks: safeSum(selected.map(row => row.trialWeeks ?? 0)),
    closedAfterTrial: selected.filter(row => row.closedAfterTrial).length,
    admittedSkus: [...new Set(selected.flatMap(row => row.admittedSkus?.split(' ').filter(Boolean) ?? []))].sort().join(' '),
    openingRejections: Object.fromEntries(['no-tech', 'cash', 'unit-loss', 'no-demand', 'no-stock-fit', 'payback'].map(reason => [reason,
      selected.flatMap(row => row.openingRejection?.split('; ') ?? []).filter(value => value.endsWith(`:${reason}`)).length])),
  })
  const categories = [...new Set(rows.map(row => categoryBySeat.get(row.seat)!))].map(categoryId => {
    const selected = rows.filter(row => categoryBySeat.get(row.seat) === categoryId)
    const controls = selected.filter(row => row.arm === 'gt-only')
    if (new Set(controls.map(row => row.seat)).size !== 1) throw new Error('B-10 requires one seat per category for seed-paired checks')
    const online = b10Arms.slice(1).map(arm => {
      const paired = controls.map(control => selected.find(row => row.seed === control.seed && row.arm === arm)!)
      const deltas = paired.map((row, index) => safeSum([row.profitVnd, -controls[index]!.profitVnd]))
      const wins = deltas.filter(delta => delta > 0).length
      const worst = paired.filter(row => row.worstSmallOrderProfitVnd !== null)
        .sort((a, b) => a.worstSmallOrderProfitVnd! - b.worstSmallOrderProfitVnd!)[0]
      return { arm, ...telemetry(paired), pairedSeeds: controls.length, pairedWinsVsGt: wins, pairedWinShareVsGt: wins / controls.length,
        medianIncrementalProfitVnd: median(deltas), beatsGtEverySeed: wins === controls.length,
        onlineOrders: safeSum(paired.map(row => row.onlineOrders)),
        worstSmallOrderProfitVnd: worst?.worstSmallOrderProfitVnd ?? null, worstSmallOrderFreightVnd: worst?.worstSmallOrderFreightVnd ?? null }
    })
    const anyOnlineWins = controls.filter(control => selected.some(row => row.seed === control.seed && row.arm !== 'gt-only' && row.profitVnd > control.profitVnd)).length
    return { categoryId, seat: controls[0]!.seat, seeds: controls.map(row => row.seed).sort((a, b) => a - b), arms: online,
      anyOnlineWinsVsGt: anyOnlineWins, anyOnlineBeatsGtEverySeed: anyOnlineWins === controls.length }
  })
  return { categories, telemetry: b10Arms.map(arm => ({ arm, ...telemetry(rows.filter(row => row.arm === arm)) })), nonDominance: {
    noOnlineArmBeatsGtEverySeed: categories.every(category => category.arms.every(arm => !arm.beatsGtEverySeed)),
    noAnyOnlineBeatsGtEverySeed: categories.every(category => !category.anyOnlineBeatsGtEverySeed),
    interpretation: 'Strict company-profit wins on sampled paired seeds only; ties are non-wins. Any-online chooses the better online arm per seed (an ex-post envelope, not an implementable policy). Not a B-10 acceptance verdict.',
  } }
}

const runSchema = z.strictObject({
  seat: z.string().min(1), arm: z.enum([...arms, 'gt-marketplace', 'gt-d2c', 'replace-one']), seed: SeedSchema, weeks: z.number().int().min(1).max(52),
  ...Object.fromEntries(['profitVnd', 'minCashVnd', 'minCashWeek', 'gtUnlockWeek', 'channelCapexVnd', 'channelFeesVnd',
    'channelContributionVnd', 'onlineContributionVnd', 'endingCashVnd', 'siteBids', 'unsignedSiteBids', 'techCapexVnd', 'techFeesVnd',
    'onlineOrders', 'smallOnlineOrders', 'smallOnlineLosses', 'storeWagesVnd'].map(key => [key, z.number().int().safe()])),
  valueSmallOnlineOrders: z.number().int().nonnegative().safe(),
  valueSmallOnlineLosses: z.number().int().nonnegative().safe(),
  ...Object.fromEntries(['ownedUnlockWeek', 'marketplaceUnlockWeek', 'd2cUnlockWeek', 'paybackWeek', 'allSitesOpenWeek',
    'scoreV2Bps', 'rank', 'worstSmallOrderProfitVnd', 'worstSmallOrderFreightVnd'].map(key => [key, z.number().int().safe().nullable()])),
  onlineEligible: z.boolean(), bankrupt: z.boolean(), equippedPortfolio: z.string(), blockers: z.string(),
  openingRejection: z.string().optional(), admittedSkus: z.string().optional(), stockFit: z.string().optional(),
  provisionedPacks: z.number().int().nonnegative().safe().optional(),
  trialWeeks: z.number().int().min(0).max(TRIAL_WEEKS).optional(), closedAfterTrial: z.boolean().optional(),
  forcedOpen: z.literal(true).optional(),
  ...Object.fromEntries(onlineNumericFields.map(key => [key, z.number().int().safe().optional()])),
})
const traceSchema = runSchema.safeExtend({ week: z.number().int().min(1).max(52), stateHash: z.string().min(1),
  ...Object.fromEntries(['weeklyProfitVnd', 'cashVnd', 'ownedRevenueVnd', 'ownedPacks', 'ownedCogsVnd', 'ownedSpoilageVnd',
    'ownedFixedVnd', 'ownedShelfPacks', 'salesStaff', 'payrollVnd'].map(key => [key, z.number().int().safe()])),
})
const siteTraceSchema = z.strictObject({ seat: z.string().min(1), arm: z.enum([...arms, 'gt-marketplace', 'gt-d2c', 'replace-one']), seed: SeedSchema,
  week: z.number().int().min(1).max(52), siteId: z.string().min(1), skuId: z.string().min(1), status: z.enum(['HIRING', 'BUILDING', 'OPEN', 'CLOSED']),
  activationWeek: z.number().int().min(1).max(53).nullable(), staffed: z.boolean(),
  ...Object.fromEntries(['shelfPacks', 'serviceAdmittedPacks', 'ownedPacks', 'shelfPriceVnd', 'storeFixedVnd', 'storeWagesVnd']
    .map(key => [key, z.number().int().nonnegative().safe()])),
})
const checkpointSchema = z.strictObject({ fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  result: z.strictObject({ row: runSchema, traces: z.array(traceSchema).min(1).max(52), siteTraces: z.array(siteTraceSchema) }),
})
const csv = (data: object[]) => {
  if (!data.length) return ''
  const columns = Object.keys(data[0])
  if (!columns.includes('forcedOpen') && data.some(row => 'forcedOpen' in row)) columns.push('forcedOpen')
  const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
  return [columns.join(','), ...data.map(row => columns.map(key => cell((row as Record<string, unknown>)[key])).join(','))].join('\n') + '\n'
}

export async function writeChannelRun(directory: string, result: ReturnType<typeof runChannelArm>, fingerprint: string) {
  const checkpoint = checkpointSchema.parse({ fingerprint, result })
  const runs = join(directory, 'runs')
  await mkdir(runs, { recursive: true })
  const path = join(runs, `${encodeURIComponent(result.row.seat)}-${result.row.seed}-${result.row.arm}.json`)
  const text = JSON.stringify(checkpoint) + '\n'
  try {
    const existing = await readFile(path, 'utf8')
    if (existing !== text) throw new Error(`Refusing to overwrite channel run ${path}`)
    return
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
  await writeFile(`${path}.partial`, text)
  await rename(`${path}.partial`, path)
}

export async function summarizeChannelDirectories(directories: string[], output: string, weeks = 52,
  selectedArms: readonly CanonicalChannelBuild[] = arms, b10 = false, seats: readonly Seat[] = []) {
  const results: ReturnType<typeof runChannelArm>[] = []
  let fingerprint: string | undefined
  for (const directory of directories) for (const name of (await readdir(join(directory, 'runs'))).filter(name => name.endsWith('.json')).sort()) {
    const checkpoint = checkpointSchema.parse(JSON.parse(await readFile(join(directory, 'runs', name), 'utf8')))
    if (fingerprint && fingerprint !== checkpoint.fingerprint) throw new Error('Incompatible channel shard fingerprints')
    fingerprint = checkpoint.fingerprint
    const result = checkpoint.result as unknown as ReturnType<typeof runChannelArm>
    const { row, traces, siteTraces } = result
    if (traces.length !== row.weeks || traces.some((trace, index) => trace.week !== index + 1 || trace.weeks !== trace.week
      || trace.seat !== row.seat || trace.seed !== row.seed || trace.arm !== row.arm)
      || siteTraces.some(trace => trace.week > row.weeks || trace.seat !== row.seat || trace.seed !== row.seed || trace.arm !== row.arm)
      || new Set(siteTraces.map(trace => `${trace.week}|${trace.siteId}|${trace.skuId}`)).size !== siteTraces.length) {
      throw new Error('Incomplete or inconsistent channel checkpoint')
    }
    results.push(result)
  }
  const rows = results.map(result => result.row), groups = summarizeChannels(rows, weeks, selectedArms)
  const summary = { groups, rows, ...(b10 ? { b10: summarizeB10Channels(rows, weeks, seats) } : {}) }
  await mkdir(output, { recursive: true })
  await writeFile(join(output, 'rows.csv'), csv(rows))
  await writeFile(join(output, 'weekly.csv'), csv(results.flatMap(result => result.traces)))
  await writeFile(join(output, 'sites.csv'), csv(results.flatMap(result => result.siteTraces)))
  await writeFile(join(output, 'summary.json'), JSON.stringify({ fingerprint, ...summary }, null, 2) + '\n')
  return summary
}

const workerSource = `
const { parentPort, workerData } = require('node:worker_threads');
require('node:module').registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context); }
  catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && specifier.endsWith('.js'))
      return nextResolve(specifier.slice(0, -3) + '.ts', context);
    throw error;
  }
}});
import(workerData.url).then(module => {
  parentPort.on('message', job => {
    try { parentPort.postMessage({ result: module.runChannelArm(workerData.content, job.seat, job.seed, job.arm, 52, workerData.b10, workerData.forceOpen) }); }
    catch (error) { parentPort.postMessage({ error: String(error) }); }
  });
}).catch(error => { throw error; });
`

async function runJobs(jobs: { seat: Seat; seed: number; arm: ChannelBuild }[], content: Content, threads: number,
  save: (result: ReturnType<typeof runChannelArm>) => Promise<void>, b10 = false, forceOpen = false) {
  const workers: Worker[] = [], results = new Array<ReturnType<typeof runChannelArm>>(jobs.length)
  let cursor = 0, completed = 0
  try {
    await new Promise<void>((resolve, reject) => {
      for (let lane = 0; lane < Math.min(threads, jobs.length); lane++) {
        let index = cursor++
        const worker = new Worker(workerSource, { eval: true, workerData: { url: import.meta.url, content, b10, ...(forceOpen ? { forceOpen: true } : {}) } })
        workers.push(worker)
        worker.on('error', reject)
        worker.on('exit', code => { if (completed !== jobs.length) reject(new Error(`Channel worker exited ${code}`)) })
        worker.on('message', (message: { result?: ReturnType<typeof runChannelArm>; error?: string }) => {
          if (!message.result) return reject(new Error(message.error ?? 'Channel worker returned no result'))
          const result = message.result
          save(result).then(() => {
            results[index] = result
            const row = result.row
            console.log(`beta-channels saved=${++completed}/${jobs.length} seed=${row.seed} seat=${row.seat} arm=${row.arm} profit=${row.profitVnd} minCash=${row.minCashVnd}@${row.minCashWeek} payback=${row.paybackWeek ?? 'null'}`)
            if (completed === jobs.length) return resolve()
            if (cursor < jobs.length) worker.postMessage(jobs[index = cursor++])
          }).catch(reject)
        })
        worker.postMessage(jobs[index])
      }
    })
    return results
  } finally { await Promise.all(workers.map(worker => worker.terminate())) }
}

export async function runCli() {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      seeds: { type: 'string' }, 'seed-from': { type: 'string' }, seats: { type: 'string' }, 'output-dir': { type: 'string' },
      arms: { type: 'string' }, summarize: { type: 'string', multiple: true }, b10: { type: 'boolean', default: false },
      'force-open': { type: 'boolean', default: false },
    } })
    optionsSchema.parse({ b10: values.b10, forceOpen: values['force-open'] })
    const directory = values['output-dir'] ?? fileURLToPath(new URL('../../results/beta-channels/', import.meta.url))
    const selectedArms = values.arms ? z.array(armSchema).nonempty().parse(values.arms.split(',')) : [...(values.b10 ? b10Arms : arms)]
    if (new Set(selectedArms).size !== selectedArms.length || !selectedArms.includes('gt-only')) throw new Error('Arms must include gt-only without duplicates')
    if (values.b10 ? selectedArms.length !== b10Arms.length || b10Arms.some(arm => !selectedArms.includes(arm))
      : selectedArms.some(arm => arm === 'gt-marketplace' || arm === 'gt-d2c')) throw new Error('B-10 requires --b10 with gt-only,gt-marketplace,gt-d2c')
    if (values.summarize) {
      z.literal('beta-channels').parse(positionals[0])
      const merged = await summarizeChannelDirectories([...values.summarize, ...positionals.slice(1)], directory, 52, selectedArms,
        values.b10, values.b10 ? eligibleSeats(ContentSchema.parse(loadContent('an-phu-beta'))) : [])
      console.log(JSON.stringify(merged.groups, null, 2))
      if (merged.b10) console.log(JSON.stringify(merged.b10, null, 2))
      console.log(`beta-channels merged: ${merged.rows.length} runs; Results: ${directory}`)
      return
    }
    z.tuple([z.literal('beta-channels')]).parse(positionals)
    const integer = z.string().regex(/^\d+$/).transform(Number).optional()
    const base = ContentSchema.parse(loadContent('an-phu-beta')), content = experimentContent(base)
    const experiment = createExperiment({ seeds: integer.parse(values.seeds), seedFrom: integer.parse(values['seed-from']), b10: values.b10, forceOpen: values['force-open'],
      seats: values.seats === undefined || values.seats === 'default' ? 'default' : values.seats.split(',') }, content)
    const startedAt = new Date().toISOString(), started = performance.now()
    const threads = z.number().int().positive().safe().parse(Number(process.env.TC_THREADS ?? Math.min(4, availableParallelism())))
    const sourceFiles = ['./beta-channels.ts', '../channel-player.ts', '../service-player.ts', './beta-common.ts', '../match.ts']
    const sourceSha256 = Object.fromEntries(await Promise.all(sourceFiles.map(async path => [path,
      createHash('sha256').update(await readFile(new URL(path, import.meta.url))).digest('hex')])))
    const jobs = experiment.seeds.flatMap(seed => experiment.seats.flatMap(seat => selectedArms.map(arm => ({ seed, seat, arm }))))
    let gitCommit = 'unknown'
    try { gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
    catch { /* Source archives need not contain git metadata. */ }
    const { version } = z.object({ version: z.string().min(1) }).parse(JSON.parse(await readFile(new URL('../../../contracts/package.json', import.meta.url), 'utf8')))
    const { seed: _seed, matchId: _matchId, ...effectiveConfig } = matchConfig(experiment.seeds[0], content, BETA_PRESET.model, 'utility-v3', 'off',
      BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
    const fingerprint = createHash('sha256').update(JSON.stringify({ content, sourceSha256, effectiveConfig, contractsVersion: version, gitCommit, arms: selectedArms,
      ...(values.b10 ? { mode: 'b10', measurementVersion: 3 } : {}), ...(experiment.forceOpen ? { forceOpen: true } : {}) })).digest('hex')
    const manifest = { ...experiment, ...(values.b10 ? { measurementVersion: 3 } : {}), gitCommit, contractsVersion: version, startedAt, node: process.version, threads, fingerprint,
      contentVersion: content.contentVersion, contentSha256: createHash('sha256').update(JSON.stringify(content)).digest('hex'), sourceSha256,
      arms: selectedArms, effectiveConfig, npcModel: 'utility-v3', events: 'off', risks: 'off', measurement: {
        policy: 'All arms p100-c14 servicePlayer operations and shared prerequisite-tech policy. gt-owned hires extra site staff and retains GT with 50/50 owned mix. cluster-chain hires for every home-region cluster, retaining GT until all sites are OPEN/staffed, then zeros GT. hybrid adds eligible online to gt-owned with equal shares. replace-one is the old single-site replacement (chain alias). No grants, layoffs or rerolls.',
        pairing: 'Identical seed, fixed player seat and NPC profiles/setup across arms; 7 utility-v3 NPCs. Seat selection is from offered seats only. Default C07 substitutes for online-excluded C06/C14.',
        cash: 'Minimum across opening cash (week 0) and daily closing cash reconstructed from the player ledger; reconciled with weekly engine cash. Earliest tied minimum retained.',
        unlock: 'First actual OPEN activation week, not the signing week or theoretical tech availability; never opened = null. GT starts week 1.',
        profit: 'All ledger P&L accounts via weeklyRows, including tech upkeep and online setup expensed by the engine. Fixed/tech assets are not expenses.',
        payback: 'First observed OPEN week with cumulative owned+online contribution >= cumulative site capex plus online setup. Contribution = recognized revenue - COGS - channel fees - site rent/fixed costs - owned spoilage - allocated store wages, excluding setup to avoid double counting. Shared route payroll/logistics/tech excluded; tech capex/fees separately recorded. Null if unopened or never recovered. Free opened channel may pay back at zero contribution. Earlier crossing stays even if later losses occur.',
        owned: 'Weekly site/SKU closing shelf stock from channel lots; service-admitted packs and owned sales observed at the unchanged market-model seam. Site fixed costs and allocated wages repeat across SKU rows: deduplicate by site/week before summing. Wages allocate opening active sales workforce wage groups in site catalogue order after reserving normal GT route staff (replace-one reserves none), including paid staff awaiting a bid. This is an accounting allocation, not engine staff identities. Company payroll is independently ledger-measured. Quotes use p100. No visits/conversion inferred.',
        online: 'Online contribution includes fulfilment, returns, fixed fees and setup; excludes shared overhead. Orders count once when final under the engine pruning rule, ignoring retention age; opening/closing IDs plus ledger P&L recover orders pruned that week. One-pack final orders expose exact snapshot COGS+fees, with refunded payment/platform fees excluded on returns. No completed measured orders = null loss example, not proof of profitability or no freight loss.',
        summary: 'Profit median and nearest-rank p10/p90; viable = profit > 0 and no sticky scoring insolvency. Realized-build counts separately prevent failed openings from masquerading as viability. Payback median conditions on recovery. Paired profit wins are strict, ties in denominator. Wilson 95% per seat uses independent seeds; ALL pools correlated seats and is descriptive only.',
      }, limits: ['Small sampled-seat smoke, not M10/B-10 acceptance. Sequential home-region site expansion, no policy optimization.',
        'Uses the supplied production catalogue without synthetic fulfilment substitutions; any unresolved terms remain command blockers. Assumption-filled costs are measurement candidates, not researched tariffs or balance acceptance.',
        'GT is a shared-prerequisite-tech control, not a no-tech control. B-9 insurance/DR is outside this experiment.',
        'Events/seasons/risks off for channel isolation. Builds may fail to unlock; report failures. Content candidates require paired confirmation; no engine tuning is performed by this experiment.'] }
    if (values.b10) {
      manifest.measurement.policy = 'B-10: gt-only unchanged shared-prerequisite-tech control; gt-marketplace and gt-d2c use only their named online kind. Each SKU must have positive forecast contribution after actual lot COGS, fulfilment, new/repeat acquisition cost, expected returns and applicable admin. Before own finalized history, use a two-pack/new-customer trial basket and prior GT sell-through: choice.ts:267–277 makes actual packs/order depend on runtime need, funds and stock, not category/kind content alone. Recover usable returned inventory COGS as the engine does; afterwards use cumulative finalized packs/order, new-customer share and original transit-lot COGS, including returns. Forecast uses the stock offered by daily allocations, not a second surplus haircut. Reassess weekly: zero uneconomic SKU mixes, but protect the first six selling weeks from activation against forecast-only closure; afterwards close when prospective contribution cannot cover continuing fixed fees. Setup is sunk on continuation. Opening must cover setup plus remaining fixed fees. No compulsory store or store hires. Preserve signed GT commitments, 14-day censored-demand cover and cash/procurement reserves; C05 LARGE only. No grants, layoffs or rerolls.'
      manifest.measurement.pairing = 'Identical seed, fixed player seat and 7 utility-v3 NPC profiles/setup across three arms. Defaults intersect offered seats and public online SKU eligibility with GDD Hợp C03, C05 LARGE, C16-C20, choosing the first offered region per category. Unavailable/ineligible categories are skipped; explicit seats must remain eligible Hợp, one seat per category.'
      manifest.measurement.online += ' B-10 adds finalized order counts and ledger net revenue/COGS/channel fees by kind, including setup/fixed fees and return reversals/refunds. Combined fixed entries split by actual OPEN activated channels and catalogue fixed terms, with reconciliation. Admin remains in company logistics, not these channel-fee columns. Weekly numeric fields are cumulative; openingRejection is the current reason (blank if none), admittedSkus the current sorted SKU list. Final rows retain w<week>:<reason> logs and cumulative SKU unions, including empty/zero telemetry for gt-only. trialWeeks counts completed selling weeks before the decision (capped at six; final row keeps the maximum); closedAfterTrial flags a closure this week (final row: ever closed). Value-small orders have gross < 100,000 VND, irrespective of pack count; both one-pack and value-band losses use lifecycle contribution excluding shared admin/fixed/setup. Summary trialWeeks sums run maxima and closedAfterTrial counts runs.'
      manifest.measurement.online += ' stockFit retains only the current decision in weekly traces and the last week in final rows: sku:durable/committed/reserve/inbound/po/target/credited, separated by semicolons. All quantities are sale packs; reserve is weekly reserveDemand and surplus = durable - committed - 2 * reserve. Target is capped observed weekly demand; credited is the positive-contribution feasible allocation, not a purchase or proof of opening. Capacity/MOQ-bounded partial stock is credited in provisioning and payback; zero is rejected. GT-only stockFit is empty.'
      manifest.measurement.summary += ' B-10 adds per-category strict paired profit wins, median incremental company profit, existing one-pack and gross-below-100,000-VND order/loss counts, plus summed per-kind ledger/order telemetry, admitted-SKU union and rejection-week counts per arm (also pooled across categories, including GT). Non-dominance checks both each online arm and the ex-post any-online envelope against GT on every sampled seed. Realized gt-marketplace/gt-d2c builds require the corresponding actual OPEN activation, not a store or the other online kind.'
      manifest.limits = ['B-10 candidate measurement, not acceptance. One offered region per eligible Hợp category, not dense/sparse or all-region coverage. Sampled non-dominance is not a universal guarantee.',
        'Public weekly surplus/forward-cover policy is an approximation: repeated daily mix fractions are not a hard daily reserve or dispatch cap. No minimum basket size/bundling command exists; small-order losses remain possible.',
        'Either online kind may rationally remain unopened or close. Ties are not strict profit wins; unopened builds are not realized builds. GT sell-through before own history and observed online demand afterwards do not identify incremental demand: household cannibalization and GT opportunity cost are not directly measured. The fixed/setup forecast is not profitability evidence.',
        ...manifest.limits.slice(1)]
      if (experiment.forceOpen) {
        manifest.measurement.policy = 'B-10 FORCE-OPEN diagnostic: gt-only is the unchanged shared-prerequisite-tech control; gt-marketplace and gt-d2c use only their named online kind. Bypass the opening forecast only for the first channel of that kind, opening in week 1 or as soon as prerequisite tech and setup/fixed-fee cash reserves allow. One bounded forced trial: protect the first six selling weeks from activation against forecast-only closure, then retain the own-history close rule; a CLOSED channel does not receive another forced trial, though normal forecast-based reopening remains possible. Before finalized own history use the two-pack/new-customer cold-start basket and prior GT sell-through; afterwards use cumulative finalized packs/order, new-customer share and original transit-lot COGS, including returns. Forecast includes usable return COGS recovery, fulfilment, acquisition and admin. T404 procurement remains unchanged: positive unit contribution and positive demand are required for extra online stock; unit-loss/no-demand SKUs provision nothing new beyond GT policy and can sell only eligible durable surplus. Preserve signed GT commitments, 14-day censored-demand cover, cash/procurement reserves and C05 LARGE eligibility. No compulsory stores, store hires, grants, layoffs, rerolls or threshold tuning.'
        manifest.measurement.online += ' forcedOpen=true marks diagnostic mode on every online-arm decision, including no-tech/cash blocks and post-trial closure, not a successful opening; omitted for GT and all default runs. admittedSkus includes eligible surplus-only SKUs as well as positive-forecast provisioning targets; provisionedPacks counts only the extraStock target. D2C surplus selling waits for activation.'
      }
    }
    await mkdir(join(directory, 'runs'), { recursive: true })
    await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
    const results = await runJobs(jobs, content, threads, result => writeChannelRun(directory, result, fingerprint), values.b10, experiment.forceOpen)
    const { groups, rows, b10 } = await summarizeChannelDirectories([directory], directory, 52, selectedArms, values.b10, experiment.seats)
    const elapsedMs = Math.round(performance.now() - started)
    await writeFile(join(directory, 'manifest.json'), JSON.stringify({ ...manifest, elapsedMs, completedRuns: results.length }, null, 2) + '\n')
    console.log(JSON.stringify(groups.filter(group => group.seat === 'ALL'), null, 2))
    if (b10) console.log(JSON.stringify(b10, null, 2))
    console.log(`beta-channels: ${experiment.seeds.length} seeds, ${experiment.seats.length} seats, ${rows.length} runs`)
    console.log(`Results: ${directory} (${elapsedMs} ms)`)
  } catch (error) {
    console.error(`ERROR experiment: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
