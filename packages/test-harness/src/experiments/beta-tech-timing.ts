import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { betaTechBaseline } from '../../../content/src/beta-tech.ts'
import { ContentSchema, SeedSchema, TechFamilyIdSchema, mulDivFloor, type Content, type TechCommand, type TechFamily } from '@tc/contracts'
import { applyTechCommand, createInitialState, resolveWeek, roundCommands, startMatch, techApplicabilityKeys, validateCommands } from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from '../match.ts'
import { median } from '../experiment.ts'
import { experimentContent, safeSum } from './beta-common.ts'

const optionsSchema = z.strictObject({
  seeds: z.number().int().positive().max(10_000).default(2), seedFrom: SeedSchema.default(1),
  families: z.array(TechFamilyIdSchema).nonempty().default(['dms', 'erp', 'scm', 'ai_forecast']),
  catalogue: z.enum(['baseline', 'current']).default('current'),
}).refine(value => value.seedFrom + value.seeds - 1 <= 0xffff_ffff, 'Seed range exceeds uint32')
  .refine(value => new Set(value.families).size === value.families.length, 'Duplicate families')
export const createExperiment = (input: z.input<typeof optionsSchema> = {}) => ({
  name: 'beta-tech-timing' as const, weeks: 52 as const, ...optionsSchema.parse(input),
})
export type TimingRow = {
  family: TechFamily['id']; tier: TechFamily['tier']; productId: string; arm: 'focused' | 'unfocused'; seed: number
  reachedWeek: number | null; abandonedWeek: number | null; observedThroughWeek: number; finalStars: number
  rerollCount: number; rerollCostVnd: number; purchaseCostVnd: number; upkeepCostVnd: number; endingCashVnd: number
}

function targetProduct(content: Content, familyId: TechFamily['id']) {
  const tech = content.tech!
  const product = tech.products.filter(row => row.enabled && row.familyId === familyId
    && tech.vendors.some(vendor => vendor.id === row.vendorId && vendor.enabled))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)[0]
  if (!product || !tech.families.some(row => row.id === familyId && row.enabled)) throw new Error(`No enabled target for ${familyId}`)
  return product
}

export function runTimingBuyer(content: Content, seed: number, familyId: TechFamily['id'], arm: TimingRow['arm']): TimingRow {
  const target = targetProduct(content, familyId), tech = content.tech!
  const family = tech.families.find(row => row.id === familyId)!
  const config = matchConfig(seed, content, BETA_PRESET.model, BETA_PRESET.npc, 'off',
    BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  let state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  const required: TechFamily['id'][] = []
  function requireFamily(id: TechFamily['id']) {
    if (required.includes(id)) return
    required.push(id)
    const data = tech.families.find(row => row.id === id)!
    data.requires.equippedFamilyIds.forEach(requireFamily)
    tech.families.filter(row => row.enabled && row.kind === 'ACTIVE').slice(0, data.requires.minPaidActiveApps)
      .forEach(row => requireFamily(row.id))
  }
  requireFamily(familyId)
  const exposure = techApplicabilityKeys(tech, { company: state.companies[0]!, content, channels: state.channelsState?.companies[0] })
  const unsupported = required.find(id => tech.families.find(row => row.id === id)!.applicability.some(key => !exposure.includes(key)))
  if (unsupported) throw new Error(`ERROR beta-tech-timing unsupported family=${unsupported} at fixed industrial/C07 exposure seed=${seed} week=1`)
  const products = required.map(id => targetProduct(content, id))
  const result: TimingRow = { family: familyId, tier: family.tier, productId: target.id, arm, seed,
    reachedWeek: null, abandonedWeek: null, observedThroughWeek: 0, finalStars: 0,
    rerollCount: 0, rerollCostVnd: 0, purchaseCostVnd: 0, upkeepCostVnd: 0, endingCashVnd: state.companies[0]!.cash }
  let week = 0
  try {
    for (week = 1; week <= 52; week++) {
      state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
      const company = state.companies[0]!
      const reserve = safeSum(company.workforce.map(row => row.headcount * row.weeklyWageVnd * 2))
      let draft = state.techState!.companies[0]!, cash = company.cash
      const commands: TechCommand[] = []
      const ctx = { seed, content: tech, durationWeeks: 52 as const, business: { company, content,
        channels: state.channelsState?.companies[0] },
        research: state.researchState && content.research ? { state: state.researchState, content: content.research } : undefined }
      const ownedStars = (id: string) => draft.products.find(row => row.productId === id)?.stars ?? 0
      const send = (command: TechCommand) => {
        const step = applyTechCommand(ctx, draft, command, cash)
        draft = step.company; cash = step.cashVnd; commands.push(command)
      }
      const focus = () => {
        if (arm === 'focused' && ownedStars(target.id) > 0 && draft.shop.focusProductId !== target.id) {
          send({ type: 'SET_TECH_FOCUS', productId: target.id })
        }
      }
      focus()
      for (;;) {
        const wanted = products.filter(row => ownedStars(row.id) < (row.id === target.id ? 3 : 1))
        if (!wanted.length) break
        const nextPrice = (product: typeof target) => {
          const offer = draft.shop.offers.find(row => row.status === 'AVAILABLE' && row.productId === product.id)
          if (offer?.status === 'AVAILABLE') return offer.priceVnd
          const data = tech.families.find(row => row.id === product.familyId)!
          return data.kind === 'ACTIVE' && ownedStars(product.id) === 0
            ? mulDivFloor(data.basePriceVnd, tech.rules.directFirstActivePriceBps, 10_000)
            : mulDivFloor(data.basePriceVnd, ownedStars(product.id) + 1, 1)
        }
        // Stop permanently, rather than using future free refreshes after the cash rule has fired.
        if (wanted.some(product => cash < safeSum([reserve, nextPrice(product)]))) {
          result.abandonedWeek = week
          break
        }
        const offer = draft.shop.offers.find(row => row.status === 'AVAILABLE' && wanted.some(product => product.id === row.productId))
        if (offer?.status === 'AVAILABLE') {
          send({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true }); focus(); continue
        }
        const direct = wanted.find(product => tech.families.some(row => row.id === product.familyId && row.kind === 'ACTIVE')
          && ownedStars(product.id) === 0)
        if (direct) { send({ type: 'BUY_DIRECT_ACTIVE', productId: direct.id, equip: true }); focus(); continue }
        // Do not pay to search while every remaining SKU is blocked by a tier, history, equipment or star gate.
        const searchable = wanted.some(product => {
          const data = tech.families.find(row => row.id === product.familyId)!
          return (tech.shopTierWeightsByWeek ?? tech.rules.tierWeightsByWeek)
            .findLast(band => band.fromWeek <= week)!.weightsBps[data.tier - 1]! > 0
            && (ownedStars(product.id) < 2 || week >= tech.rules.star3MinWeek.weeks26And52)
            && data.requires.equippedFamilyIds.every(id => draft.products.some(row => row.familyId === id && row.equipped))
            && draft.products.filter(row => row.equipped && tech.families.some(data => data.id === row.familyId && data.kind === 'ACTIVE')).length >= data.requires.minPaidActiveApps
            && (state.researchState?.companies[0]?.history.filter(row => row.round < week).length ?? 0) >= data.requires.minHistoryWeeks
        })
        if (!searchable || draft.shop.rerollsUsed >= tech.rules.maxRerollsPerWeek
          || cash < safeSum([reserve, tech.rules.rerollCostVnd, ...wanted.map(nextPrice)])) break
        send({ type: 'REROLL_SHOP' })
      }
      const validation = validateCommands(state, 'player', commands, content, config)
      if (validation.rejected.length) throw new Error(validation.rejected.map(row => `${row.command.type}: ${row.reason}`).join('; '))
      const resolved = resolveWeek(state, roundCommands(state, config, content, commands), config, content)
      const debits = (account: string, entries = resolved.ledger) => safeSum(entries.flatMap(row => row.lines)
        .filter(line => line.account === account).map(line => line.debit - line.credit))
      result.rerollCount += commands.filter(row => row.type === 'REROLL_SHOP').length
      result.rerollCostVnd = safeSum([result.rerollCostVnd,
        debits('tech_fees', resolved.ledger.filter(row => row.cause === 'Thuê tư vấn tìm giải pháp công nghệ'))])
      result.purchaseCostVnd = safeSum([result.purchaseCostVnd, debits('tech_asset')])
      result.upkeepCostVnd = safeSum([result.upkeepCostVnd,
        debits('tech_fees', resolved.ledger.filter(row => row.cause.startsWith('Tech upkeep ')))])
      state = resolved.state
      result.observedThroughWeek = week
      result.finalStars = state.techState!.companies[0]!.products.find(row => row.productId === target.id)?.stars ?? 0
      result.endingCashVnd = state.companies[0]!.cash
      if (result.finalStars === 3) { result.reachedWeek = week; break }
      if (result.abandonedWeek !== null) break
    }
  } catch (cause) {
    throw new Error(`ERROR beta-tech-timing family=${familyId} arm=${arm} seed=${seed} week=${week}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
  }
  return result
}

export function summarizeTiming(rows: TimingRow[]) {
  return [...new Set(rows.map(row => row.family))].flatMap(family => (['focused', 'unfocused'] as const).map(arm => {
    const selected = rows.filter(row => row.family === family && row.arm === arm)
    if (!selected.length) throw new Error(`ERROR beta-tech-timing missing arm=${arm} family=${family}`)
    const successes = selected.filter(row => row.reachedWeek !== null)
    const distribution = (values: number[]) => ({ median: values.length ? median(values) : null,
      p90: values.length ? [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.9) - 1]! : null })
    return { family, tier: selected[0]!.tier, productId: selected[0]!.productId, arm, runs: selected.length, reached: successes.length,
      reachedWeekAmongSuccesses: distribution(successes.map(row => row.reachedWeek!)),
      neverReachedShare: (selected.length - successes.length) / selected.length,
      abandonmentShare: selected.filter(row => row.abandonedWeek !== null).length / selected.length,
      rerollCountUntilOutcome: distribution(selected.map(row => row.rerollCount)),
      rerollCostVndUntilOutcome: distribution(selected.map(row => row.rerollCostVnd)),
      rerollCountUntilThreeStars: distribution(successes.map(row => row.rerollCount)),
      rerollCostVndUntilThreeStars: distribution(successes.map(row => row.rerollCostVnd)) }
  }))
}

const cliOptions = { seeds: { type: 'string' }, 'seed-from': { type: 'string' },
  families: { type: 'string' }, catalogue: { type: 'string' }, 'output-dir': { type: 'string' } } as const

export async function runCliIfSelected() {
  try {
    if (parseArgs({ allowPositionals: true, strict: false, options: cliOptions }).positionals[0] !== 'beta-tech-timing') return false
  } catch { return false }
  await runCli()
  return true
}

export async function runCli() {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: cliOptions })
    z.tuple([z.literal('beta-tech-timing')]).parse(positionals)
    const integer = z.string().regex(/^\d+$/).transform(Number).optional()
    const experiment = createExperiment({ seeds: integer.parse(values.seeds), seedFrom: integer.parse(values['seed-from']),
      families: values.families?.split(',') as TechFamily['id'][] | undefined,
      catalogue: values.catalogue as 'baseline' | 'current' | undefined })
    const base = loadContent('an-phu-beta')
    const content = experimentContent(ContentSchema.parse(experiment.catalogue === 'baseline' ? { ...base, tech: betaTechBaseline } : base))
    experiment.families.forEach(id => targetProduct(content, id))
    const sourceSha256 = createHash('sha256').update(await readFile(fileURLToPath(import.meta.url))).digest('hex')
    const startedAt = new Date().toISOString(), started = performance.now(), rows: TimingRow[] = []
    for (let offset = 0; offset < experiment.seeds; offset++) {
      const seed = experiment.seedFrom + offset
      for (const family of experiment.families) for (const arm of ['focused', 'unfocused'] as const) {
        rows.push(runTimingBuyer(content, seed, family, arm))
      }
      console.log(`beta-tech-timing seed ${offset + 1}/${experiment.seeds} complete`)
    }
    const groups = summarizeTiming(rows), elapsedMs = Math.round(performance.now() - started)
    let gitCommit = 'unknown'
    try { gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
    catch { /* Source archives need not contain git metadata. */ }
    const { version } = z.object({ version: z.string().min(1) }).parse(JSON.parse(await readFile(new URL('../../../contracts/package.json', import.meta.url), 'utf8')))
    const summary = { experiment, groups, elapsedMs, extrapolated500SeedMs: Math.round(elapsedMs * 500 / experiment.seeds),
      measurement: {
        buyer: 'One player at industrial/C07, empty opening portfolio, no NPCs or replenishment; normal opening inventory sales, payroll, upkeep and shared weekly resolution. Stop observing at 3 stars, permanent abandonment, or week 52.',
        targets: 'Lexicographically first enabled vendor SKU per family. Buy target and required equipment through live offers; ACTIVE first purchase uses direct buy when absent from shop. Required equipment bought to 1 star, never synthetic grants.',
        focus: 'Focused arm sets target focus immediately after first ownership; unfocused never sets it. Same seed and initial shop. No locking; buy all needed live offers before rerolling; at most catalogue max rerolls/week. Skip searches blocked by tier/history/equipment/star gates.',
        budget: 'Permanent abandonment before 3 stars if cash cannot cover any next required SKU purchase plus two current weekly payrolls (same reserve as baseline playerCommands). Rerolls preserve that reserve plus all next required purchases; if unaffordable, wait for free next-week shop. No income forecasts or cash injections.',
        timing: 'Purchase-command week, not effect activation week. Median = middle/average middle; p90 = nearest rank ceil(0.9*n). Timing and untilThreeStars spend condition on successes only; null means no successes, never zero or week 53. neverReachedShare includes abandonment and week-52 censoring. UntilOutcome spend includes all failures and required equipment.',
        runtime: 'Serial wall-clock measured around buyer runs and aggregation only; 500-seed estimate is linear for the same family selection, not an executed run.',
      }, limits: ['Cash-drawdown scripted buyer is not an operating-company balance, ROI, PvP, or optimal-policy experiment.',
        'Default covers all four tiers and ACTIVE in tiers 1 and 2; no ACTIVE exists in tiers 3 or 4.',
        'Family selections requiring unavailable fixed business exposure (including cloud, waf and anti_ddos) are rejected, not counted as abandonment.',
        'No S19 PASS threshold is invented; small samples and success-conditioned percentiles require coordinator interpretation.'] }
    const directory = values['output-dir'] ?? fileURLToPath(new URL(`../../results/beta-tech-timing/${experiment.catalogue}/`, import.meta.url))
    const columns = Object.keys(rows[0]!) as (keyof TimingRow)[]
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'rows.csv'), [columns.join(','), ...rows.map(row => columns.map(key => row[key] ?? '').join(','))].join('\n') + '\n')
    await writeFile(join(directory, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
    const { seed: _seed, matchId: _matchId, ...effectiveConfig } = matchConfig(experiment.seedFrom, content, BETA_PRESET.model,
      BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
    await writeFile(join(directory, 'manifest.json'), JSON.stringify({ name: experiment.name, gitCommit, contractsVersion: version,
      startedAt, node: process.version, contentVersion: content.contentVersion,
      contentSha256: createHash('sha256').update(JSON.stringify(content)).digest('hex'),
      sourceSha256,
      seeds: Array.from({ length: experiment.seeds }, (_, offset) => experiment.seedFrom + offset), weeks: 52,
      families: experiment.families, catalogue: experiment.catalogue, events: 'off', risks: 'off', preset: BETA_PRESET, effectiveConfig, elapsedMs }, null, 2) + '\n')
    for (const group of groups) console.log(`${group.family} tier=${group.tier} ${group.arm} n=${group.runs} reached=${group.reached} median/p90=${group.reachedWeekAmongSuccesses.median ?? 'n/a'}/${group.reachedWeekAmongSuccesses.p90 ?? 'n/a'} never=${group.neverReachedShare} abandoned=${group.abandonmentShare} rerolls median=${group.rerollCountUntilOutcome.median} cost VND median=${group.rerollCostVndUntilOutcome.median}`)
    console.log(`beta-tech-timing: ${experiment.seeds} seeds, ${rows.length} runs, ${elapsedMs} ms; extrapolated 500 seeds ${summary.extrapolated500SeedMs} ms (not run)`)
    console.log(`Results: ${directory}`)
  } catch (error) {
    console.error(`ERROR experiment: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
