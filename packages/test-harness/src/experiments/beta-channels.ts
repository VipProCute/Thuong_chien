import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { availableParallelism } from 'node:os'
import { Worker } from 'node:worker_threads'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, SeedSchema, type Content, type LedgerEntry, type OnlineOrder, type WeeklyReport } from '@tc/contracts'
import { createInitialState, resolveWeek, roundCommands, setupPicks, startMatch, validateCommands } from '@tc/sim-core'
import { channelPlayer, type ChannelBuild } from '../channel-player.ts'
import { median } from '../experiment.ts'
import { BETA_PRESET, matchConfig } from '../match.ts'
import { eligibleSeats, experimentContent, profiles, safeSum, weeklyRows, type Seat } from './beta-common.ts'
import { wilson } from './beta-risk.ts'

export const arms = ['gt-only', 'chain', 'hybrid'] as const
const optionsSchema = z.strictObject({
  seeds: z.number().int().positive().max(10_000).default(1), seedFrom: SeedSchema.default(1),
  seats: z.union([z.literal('default'), z.array(z.string().min(1)).nonempty()]).default('default'),
}).refine(row => row.seedFrom + row.seeds - 1 <= 0xffff_ffff, 'Seed range exceeds uint32')

export function createExperiment(input: z.input<typeof optionsSchema> = {}, content = loadContent('an-phu-beta')) {
  const options = optionsSchema.parse(input), offered = eligibleSeats(content)
  // C06/C14 cannot sell online by contract; C07 is the suitable ambient/large-pack comparison.
  const ids = options.seats === 'default' ? ['C10', 'C11', 'C15', 'C07'].map(categoryId => {
    const seat = offered.find(row => row.categoryId === categoryId)
    if (!seat) throw new Error(`No offered seat for ${categoryId}`)
    return seat.id
  }) : options.seats
  if (new Set(ids).size !== ids.length || ids.some(id => !offered.some(row => row.id === id))) throw new Error('Unknown or duplicate offered seat')
  const seats = ids.map(id => offered.find(row => row.id === id)!)
  if (options.seats === 'default' && !content.channels?.onlineSkuEligibility.some(row => row.categoryId === 'C07' && row.onlineAllowed)) {
    throw new Error('Default C07 comparison has no eligible online SKU')
  }
  return { name: 'beta-channels' as const, weeks: 52 as const, seeds: Array.from({ length: options.seeds }, (_, index) => options.seedFrom + index), seats }
}

export type ChannelRow = {
  seat: string; arm: ChannelBuild; seed: number; weeks: number; profitVnd: number; minCashVnd: number; minCashWeek: number
  gtUnlockWeek: number; ownedUnlockWeek: number | null; marketplaceUnlockWeek: number | null; d2cUnlockWeek: number | null; onlineEligible: boolean
  channelCapexVnd: number; channelFeesVnd: number; channelContributionVnd: number; onlineContributionVnd: number
  endingCashVnd: number; equippedPortfolio: string; siteBids: number; unsignedSiteBids: number
  techCapexVnd: number; techFeesVnd: number; paybackWeek: number | null; bankrupt: boolean
  scoreV2Bps: number | null; rank: number | null; onlineOrders: number; smallOnlineOrders: number; smallOnlineLosses: number
  worstSmallOrderProfitVnd: number | null; worstSmallOrderFreightVnd: number | null; blockers: string
}
export type ChannelTrace = ChannelRow & {
  week: number; weeklyProfitVnd: number; cashVnd: number; stateHash: string
  ownedRevenueVnd: number; ownedPacks: number; ownedCogsVnd: number; ownedSpoilageVnd: number
  ownedFixedVnd: number; ownedShelfPacks: number; salesStaff: number; payrollVnd: number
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

export function smallOrderEvidence(orders: OnlineOrder[]) {
  const completed = orders.filter(row => ['DELIVERED', 'RETURNED', 'REFUSED'].includes(row.status))
  const small = completed.filter(row => safeSum(row.lines.map(line => line.qty)) === 1)
  const measured = small.flatMap(order => {
    if (!order.transitLots) return []
    const cogs = order.status === 'DELIVERED' ? safeSum(order.transitLots.map(lot => safeSum([lot.qty * lot.unitCostVnd, lot.costRemainderVnd]))) : 0
    const fees = safeSum(Object.entries(order.fees).filter(([key]) => order.status !== 'RETURNED' || !['platformVnd', 'paymentVnd'].includes(key)).map(([, value]) => value))
    return [{ profit: safeSum([order.recognizedRevenueVnd, -cogs, -fees]), freight: order.fees.sellerShippingVnd }]
  }).sort((a, b) => a.profit - b.profit)
  return { onlineOrders: completed.length, smallOnlineOrders: small.length, smallOnlineLosses: measured.filter(row => row.profit < 0).length,
    worstSmallOrderProfitVnd: measured[0]?.profit ?? null, worstSmallOrderFreightVnd: measured[0]?.freight ?? null }
}

export function runChannelArm(content: Content, seat: Seat, seed: number, arm: ChannelBuild, testWeeks = 52) {
  const weeks = z.number().int().min(1).max(52).parse(testWeeks)
  SeedSchema.parse(seed)
  z.enum(arms).parse(arm)
  const config = matchConfig(seed, content, BETA_PRESET.model, 'utility-v3', 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  let state = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
    ...profiles.map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))])
  state = startMatch(state, setupPicks(state, config, content, { regionId: seat.regionId, categoryId: seat.categoryId }), content, 30_000)
  const initialCash = state.companies.find(row => row.id === 'player')!.cash
  const row: ChannelRow = { seat: seat.id, arm, seed, weeks: 0, profitVnd: 0, minCashVnd: initialCash, minCashWeek: 0,
    gtUnlockWeek: 1, ownedUnlockWeek: null, marketplaceUnlockWeek: null, d2cUnlockWeek: null,
    onlineEligible: content.channels?.onlineSkuEligibility.some(row => row.categoryId === seat.categoryId && row.onlineAllowed) ?? false,
    channelCapexVnd: 0, channelFeesVnd: 0, channelContributionVnd: 0, onlineContributionVnd: 0,
    endingCashVnd: initialCash, equippedPortfolio: '', siteBids: 0, unsignedSiteBids: 0,
    techCapexVnd: 0, techFeesVnd: 0, paybackWeek: null, bankrupt: false, scoreV2Bps: null, rank: null,
    onlineOrders: 0, smallOnlineOrders: 0, smallOnlineLosses: 0, worstSmallOrderProfitVnd: null, worstSmallOrderFreightVnd: null, blockers: '' }
  const traces: ChannelTrace[] = [], blockers = new Set<string>(), orders = new Map<string, OnlineOrder>()
  let previous: WeeklyReport | undefined, week = 0
  try {
    for (week = 1; week <= weeks; week++) {
      state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
      const commands = [...(week === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }] : []), ...channelPlayer(state, content, previous, arm)]
      const checked = validateCommands(state, 'player', commands, content, config)
      for (const rejected of checked.rejected) {
        if (!['OPEN_RETAIL_SITE', 'OPEN_ONLINE_CHANNEL', 'SET_ONLINE_PRICE', 'SET_CHANNEL_MIX'].includes(rejected.command.type)) {
          throw new Error(`${rejected.command.type}: ${rejected.reason}`)
        }
        blockers.add(`${rejected.command.type}${'kind' in rejected.command ? `/${rejected.command.kind}` : ''}: ${rejected.reason}`)
      }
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
      const opened = channels?.retailSites.some(site => site.activationWeek <= week && site.status === 'OPEN')
        || channels?.onlineChannels.some(channel => channel.activationWeek <= week && channel.status === 'OPEN') || false
      row.ownedUnlockWeek ??= channels?.retailSites.filter(site => site.activationWeek <= week && site.status === 'OPEN')
        .sort((a, b) => a.activationWeek - b.activationWeek)[0]?.activationWeek ?? null
      row.marketplaceUnlockWeek ??= channels?.onlineChannels.find(channel => channel.kind === 'MARKETPLACE' && channel.activationWeek <= week && channel.status === 'OPEN')?.activationWeek ?? null
      row.d2cUnlockWeek ??= channels?.onlineChannels.find(channel => channel.kind === 'D2C' && channel.activationWeek <= week && channel.status === 'OPEN')?.activationWeek ?? null
      row.paybackWeek = paybackWeek(row.paybackWeek, week, opened, row.channelContributionVnd, row.channelCapexVnd)
      row.bankrupt ||= Boolean(resolved.state.scoring?.companies.find(company => company.companyId === 'player')?.insolvent)
      const final = resolved.report.finalResult?.rankings.find(company => company.companyId === 'player')
      row.scoreV2Bps = final?.v2 ? final.scoreBps : null
      row.rank = final?.rank ?? null
      channels?.onlineOrders.forEach(order => orders.set(order.id, order))
      Object.assign(row, smallOrderEvidence([...orders.values()]))
      row.weeks = week; row.blockers = [...blockers].sort().join('; ')
      const player = resolved.state.companies.find(company => company.id === 'player')!
      const ownedSales = entries.filter(entry => entry.cause === 'Owned store consumer sale')
      traces.push({ ...row, week, weeklyProfitVnd: metrics.profitVnd, cashVnd: metrics.cashVnd, stateHash: resolved.stateHash,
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
  return { row, traces }
}

export function summarizeChannels(rows: ChannelRow[], weeks = 52) {
  if (!rows.length || rows.some(row => row.weeks !== weeks)
    || new Set(rows.map(row => `${row.seat}|${row.seed}|${row.arm}`)).size !== rows.length) throw new Error('Incomplete or duplicate channel runs')
  for (const row of rows) for (const arm of arms) {
    if (!rows.some(peer => peer.seat === row.seat && peer.seed === row.seed && peer.arm === arm)) throw new Error('Missing paired channel arm')
  }
  const distribution = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b)
    return { median: sorted.length ? median(sorted) : null, p10: sorted[Math.max(0, Math.ceil(sorted.length * 0.1) - 1)] ?? null,
      p90: sorted[Math.max(0, Math.ceil(sorted.length * 0.9) - 1)] ?? null }
  }
  return ['ALL', ...new Set(rows.map(row => row.seat))].flatMap(seat => arms.map(arm => {
    const selected = rows.filter(row => row.arm === arm && (seat === 'ALL' || row.seat === seat))
    const wins = selected.filter(row => row.profitVnd > rows.find(peer => peer.seat === row.seat && peer.seed === row.seed && peer.arm === 'gt-only')!.profitVnd).length
    const recovered = selected.filter(row => row.paybackWeek !== null)
    const built = selected.filter(row => arm === 'gt-only' || (arm === 'chain' ? row.ownedUnlockWeek !== null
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
    try { parentPort.postMessage({ result: module.runChannelArm(workerData.content, job.seat, job.seed, job.arm) }); }
    catch (error) { parentPort.postMessage({ error: String(error) }); }
  });
}).catch(error => { throw error; });
`

async function runJobs(jobs: { seat: Seat; seed: number; arm: ChannelBuild }[], content: Content, threads: number) {
  const workers: Worker[] = [], results = new Array<ReturnType<typeof runChannelArm>>(jobs.length)
  let cursor = 0, completed = 0
  try {
    await new Promise<void>((resolve, reject) => {
      for (let lane = 0; lane < Math.min(threads, jobs.length); lane++) {
        let index = cursor++
        const worker = new Worker(workerSource, { eval: true, workerData: { url: import.meta.url, content } })
        workers.push(worker)
        worker.on('error', reject)
        worker.on('exit', code => { if (completed !== jobs.length) reject(new Error(`Channel worker exited ${code}`)) })
        worker.on('message', (message: { result?: ReturnType<typeof runChannelArm>; error?: string }) => {
          if (!message.result) return reject(new Error(message.error ?? 'Channel worker returned no result'))
          results[index] = message.result
          const row = message.result.row
          console.log(`beta-channels job=${++completed}/${jobs.length} seed=${row.seed} seat=${row.seat} arm=${row.arm} profit=${row.profitVnd} minCash=${row.minCashVnd}@${row.minCashWeek} payback=${row.paybackWeek ?? 'null'}`)
          if (completed === jobs.length) return resolve()
          if (cursor < jobs.length) worker.postMessage(jobs[index = cursor++])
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
    } })
    z.tuple([z.literal('beta-channels')]).parse(positionals)
    const integer = z.string().regex(/^\d+$/).transform(Number).optional()
    const base = ContentSchema.parse(loadContent('an-phu-beta')), content = experimentContent(base)
    const experiment = createExperiment({ seeds: integer.parse(values.seeds), seedFrom: integer.parse(values['seed-from']),
      seats: values.seats === undefined || values.seats === 'default' ? 'default' : values.seats.split(',') }, content)
    const startedAt = new Date().toISOString(), started = performance.now()
    const threads = z.number().int().positive().safe().parse(Number(process.env.TC_THREADS ?? Math.min(4, availableParallelism())))
    const sourceFiles = ['./beta-channels.ts', '../channel-player.ts', '../service-player.ts', './beta-common.ts', '../match.ts']
    const sourceSha256 = Object.fromEntries(await Promise.all(sourceFiles.map(async path => [path,
      createHash('sha256').update(await readFile(new URL(path, import.meta.url))).digest('hex')])))
    const jobs = experiment.seeds.flatMap(seed => experiment.seats.flatMap(seat => arms.map(arm => ({ seed, seat, arm }))))
    const results = await runJobs(jobs, content, threads)
    const rows = results.map(result => result.row), traces = results.flatMap(result => result.traces)
    const groups = summarizeChannels(rows), elapsedMs = Math.round(performance.now() - started)
    let gitCommit = 'unknown'
    try { gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
    catch { /* Source archives need not contain git metadata. */ }
    const { version } = z.object({ version: z.string().min(1) }).parse(JSON.parse(await readFile(new URL('../../../contracts/package.json', import.meta.url), 'utf8')))
    const { seed: _seed, matchId: _matchId, ...effectiveConfig } = matchConfig(experiment.seeds[0], content, BETA_PRESET.model, 'utility-v3', 'off',
      BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
    const manifest = { ...experiment, gitCommit, contractsVersion: version, startedAt, node: process.version, elapsedMs, threads,
      contentVersion: content.contentVersion, contentSha256: createHash('sha256').update(JSON.stringify(content)).digest('hex'), sourceSha256,
      arms, effectiveConfig, npcModel: 'utility-v3', events: 'off', risks: 'off', measurement: {
        policy: 'All arms p100-c14 servicePlayer operations plus the same channelPlayer prerequisite tech policy (DMS/ERP/TMS2 and CRM1 where online eligible). One cheapest staffed regional site. No grants/rerolls. GT keeps GT; chain moves to 100% owned after activation; hybrid splits GT/owned/eligible marketplace/D2C equally. Channel costs change affordable POs and later decisions, not the service/pricing algorithm.',
        pairing: 'Identical seed, fixed player seat and NPC profiles/setup across arms; 7 utility-v3 NPCs. Seat selection is from offered seats only. Default C07 substitutes for online-excluded C06/C14.',
        cash: 'Minimum across opening cash (week 0) and daily closing cash reconstructed from the player ledger; reconciled with weekly engine cash. Earliest tied minimum retained.',
        unlock: 'First actual OPEN activation week, not the signing week or theoretical tech availability; never opened = null. GT starts week 1.',
        profit: 'All ledger P&L accounts via weeklyRows, including tech upkeep and online setup expensed by the engine. Fixed/tech assets are not expenses.',
        payback: 'First observed OPEN week with cumulative owned+online contribution >= cumulative site capex plus online setup. Contribution = recognized revenue - COGS - channel fees - site rent/fixed costs - owned spoilage, excluding setup to avoid double counting. Shared payroll/logistics/tech excluded; tech capex/fees separately recorded. Null if unopened or never recovered. Free opened channel may pay back at zero contribution. Earlier crossing stays even if later losses occur.',
        owned: 'Weekly owned revenue/packs from the owner report; COGS/spoilage and inclusive fixed cost (rent plus channel_fees) from ledger causes; closing shelf packs from channel lots; sales headcount and ledger payroll expense. These are sales/stock diagnostics, not measured visits or conversion. Shared payroll remains outside channel contribution.',
        online: 'Online contribution includes fulfilment, returns, fixed fees and setup; excludes shared overhead. One-pack terminal orders expose exact snapshot COGS+fees, with refunded payment/platform fees excluded on returns. No completed measured orders = null loss example, not proof of profitability or no freight loss.',
        summary: 'Profit median and nearest-rank p10/p90; viable = profit > 0 and no sticky scoring insolvency. Realized-build counts separately prevent failed openings from masquerading as viability. Payback median conditions on recovery. Paired profit wins are strict, ties in denominator. Wilson 95% per seat uses independent seeds; ALL pools correlated seats and is descriptive only.',
      }, limits: ['Small sampled-seat smoke, not M10/B-10 acceptance. One-site chain proxy, not optimized multi-site expansion.',
        'Uses the supplied production catalogue without synthetic fulfilment substitutions; any unresolved terms remain command blockers. Assumption-filled costs are measurement candidates, not researched tariffs or balance acceptance.',
        'GT is a shared-prerequisite-tech control, not a no-tech control. B-9 insurance/DR is outside this experiment.',
        'Events/seasons/risks off for channel isolation. Builds may fail to unlock; report failures. Content candidates require paired confirmation; no engine tuning is performed by this experiment.'] }
    const directory = values['output-dir'] ?? fileURLToPath(new URL('../../results/beta-channels/', import.meta.url))
    await mkdir(directory, { recursive: true })
    const csv = <T extends object>(data: T[]) => {
      const columns = Object.keys(data[0]) as (keyof T)[]
      const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
      return [columns.join(','), ...data.map(row => columns.map(key => cell(row[key])).join(','))].join('\n') + '\n'
    }
    await writeFile(join(directory, 'rows.csv'), csv(rows))
    await writeFile(join(directory, 'weekly.csv'), csv(traces))
    await writeFile(join(directory, 'summary.json'), JSON.stringify({ groups, rows }, null, 2) + '\n')
    await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    console.log(JSON.stringify(groups.filter(group => group.seat === 'ALL'), null, 2))
    console.log(`beta-channels: ${experiment.seeds.length} seeds, ${experiment.seats.length} seats, ${rows.length} runs, ${traces.length} weekly traces`)
    console.log(`Results: ${directory} (${elapsedMs} ms)`)
  } catch (error) {
    console.error(`ERROR experiment: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
