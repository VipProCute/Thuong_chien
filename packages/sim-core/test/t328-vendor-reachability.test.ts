import { describe, expect, it } from 'vitest'
import { ContentSchema, MatchStateSchema, fixtureMatchConfig, isBalanced,
  type Command, type MatchState, type TechCommand, type TechCompanyState, type ValidatedCommand } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { seatAvailable } from '../src/sector.ts'
import { applyTechCommand, techApplicabilityKeys, techEffects, type TechContext } from '../src/tech/lifecycle.ts'
import { activateOnlineChannels } from '../src/channels/online.ts'
import { availableCash, validateCommands } from '../src/validate.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'

// A year's normal opening-cash allocations, paid once through setup, isolates access from profitability.
const content = ContentSchema.parse({ ...anPhuBeta, startingCashVnd: anPhuBeta.startingCashVnd * 52 })
const catalogue = content.tech!
const config = { ...fixtureMatchConfig, seed: 328, weeks: 52 as const, stateRules: 'v2' as const,
  marketModel: 'logit-v3' as const, contentVersion: content.contentVersion }
const vendors = catalogue.vendors.filter(row => row.enabled)
const thresholds = vendors.flatMap(vendor => vendor.thresholds.filter(row => row.enabled)
  .map(row => ({ vendorId: vendor.id, count: row.count, id: `${vendor.id}:${row.count}` })))
const seats = content.regions.filter(row => row.open).flatMap(region => content.categories
  .filter(category => seatAvailable(content, region.id, category.id))
  .map(category => ({ regionId: region.id, categoryId: category.id, id: `${region.id}/${category.id}` })))
// Four contrasting storage regimes; the content availability filter excludes three invalid seats.
const sample = seats.filter(row => ['C01', 'C06', 'C14', 'C15'].includes(row.categoryId))
const resolve = makeResolveWeek(marketModels)
const product = (id: string) => catalogue.products.find(row => row.id === id)!
const family = (id: string) => catalogue.families.find(row => row.id === id)!
const message = (name: string, week: number) => `ERROR T328 ${name} seed=${config.seed} week=${week}`

function context(state: MatchState, companyId: string): TechContext {
  const channels = state.channelsState!.companies.find(row => row.companyId === companyId)!
  return { seed: config.seed, content: catalogue, durationWeeks: config.weeks,
    business: { company: state.companies.find(row => row.id === companyId)!, content,
      channels: activateOnlineChannels(channels, state.round) },
    research: { state: state.researchState!, content: content.research! } }
}

function opening(seat: typeof seats[number]): MatchState {
  const players = vendors.map(row => ({ id: row.id, name: row.publicName, profile: 'PLAYER' as const }))
  return startMatch(createInitialState(config, content, players),
    players.map(row => ({ companyId: row.id, regionId: seat.regionId, categoryId: seat.categoryId })), content, 30_000)
}

type Evidence = { firstWeek: number | null; maxUsable: number; seen: Set<string>; blocked: Set<string> }
function failureReason(row: typeof thresholds[number], evidence: Evidence, tech: TechCompanyState, ctx: TechContext): string {
  const keys = techApplicabilityKeys(catalogue, ctx.business, tech.shop.week)
  const usable = catalogue.products.filter(p => p.enabled && p.vendorId === row.vendorId && family(p.familyId).enabled
    && family(p.familyId).applicability.every(key => keys.includes(key)))
  const tier = vendors.find(v => v.id === row.vendorId)!.thresholds.find(t => t.count === row.count)!
  const reasons: string[] = []
  if (usable.length < row.count || !tier.effects.some(effect => keys.includes(effect.scope))) {
    const absent = new Set(catalogue.products.filter(p => p.vendorId === row.vendorId).flatMap(p => family(p.familyId).applicability)
      .concat(tier.effects.map(effect => effect.scope)).filter(key => !keys.includes(key)))
    reasons.push(`exposure limit: ${usable.length} applicable families; absent scopes=${[...absent].join(',')}`)
  }
  const unseen = usable.filter(p => !tech.products.some(owned => owned.productId === p.id) && !evidence.seen.has(p.id)).map(p => p.id)
  if (unseen.length) reasons.push(`offer never appears (possible prerequisite/history gates): ${unseen.join(',')}`)
  if (evidence.blocked.size) reasons.push(`observed cost/slot/capacity rejections: ${[...evidence.blocked].join('; ')}`)
  if (!reasons.length) reasons.push('greedy policy did not activate this exact tier; not an impossibility proof')
  return `max usable stack=${evidence.maxUsable}/${row.count}; slots=${catalogue.rules.capacitySlots[tech.capacityLevel - 1]}; ${reasons.join('; ')}`
}

function play(seat: typeof seats[number], throughWeek: number = config.weeks) {
  let state = opening(seat)
  const evidence = new Map(thresholds.map(row => [row.id,
    { firstWeek: null, maxUsable: 0, seen: new Set<string>(), blocked: new Set<string>() } as Evidence]))
  const commandsUsed = new Map<string, number>()
  let lastWeek = 1
  for (let week = 1; week <= throughWeek; week++) {
    lastWeek = week
    state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: 30_000 }
    for (const vendor of vendors) {
      const tech = state.techState!.companies.find(row => row.companyId === vendor.id)!
      const stack = techEffects(context(state, vendor.id), tech).vendors.find(row => row.vendorId === vendor.id)!
      for (const row of thresholds.filter(row => row.vendorId === vendor.id)) {
        const record = evidence.get(row.id)!
        record.maxUsable = Math.max(record.maxUsable, stack.count)
        if (stack.activeThreshold === row.count && stack.effects.length && record.firstWeek === null) record.firstWeek = week
      }
    }
    if ([...evidence.values()].every(row => row.firstWeek !== null) || week === config.weeks) break
    const accepted: ValidatedCommand[] = []
    for (const vendor of vendors) {
      const pending = thresholds.filter(row => row.vendorId === vendor.id && evidence.get(row.id)!.firstWeek === null)
      if (!pending.length) continue
      const ctx = context(state, vendor.id)
      let tech = state.techState!.companies.find(row => row.companyId === vendor.id)!
      let cash = Number(availableCash(state, ctx.business!.company))
      const draft: Command[] = []
      const attempt = (command: TechCommand) => {
        try {
          const step = applyTechCommand(ctx, tech, command, cash)
          tech = step.company; cash = step.cashVnd; draft.push(command)
          return true
        } catch (error) {
          for (const row of pending) evidence.get(row.id)!.blocked.add(error instanceof Error ? error.message : String(error))
          return false
        }
      }
      const needsWeb = vendor.id === 'cmc' || vendor.id === 'bkav'
      const webStarted = ctx.business!.channels!.onlineChannels.some(row => row.kind === 'D2C' && row.status !== 'CLOSED')
      const target = pending[0]!.count
      if (catalogue.rules.capacitySlots[tech.capacityLevel - 1]! < target + (needsWeb ? 2 : 0)
        && week >= catalogue.rules.capacityUnlockWeeks[tech.capacityLevel - 1]!) attempt({ type: 'UPGRADE_IT_CAPACITY' })
      for (const owned of tech.products.filter(row => !row.equipped)) {
        attempt({ type: 'EQUIP_TECH', productId: owned.productId, sellReplaced: true })
      }
      for (let refresh = 0; refresh <= catalogue.rules.maxRerollsPerWeek; refresh++) {
        for (const offer of tech.shop.offers) {
          if (offer.status !== 'AVAILABLE') continue
          for (const row of pending) evidence.get(row.id)!.seen.add(offer.productId)
          if (tech.products.some(row => row.productId === offer.productId)) continue
          const offered = product(offer.productId)
          const helper = needsWeb && !webStarted && ['dms', 'crm'].includes(offered.familyId)
            && !tech.products.some(row => row.familyId === offered.familyId && row.equipped)
          const count = tech.products.filter(row => row.vendorId === vendor.id && row.equipped).length
          // FPT2 needs DWH + Forecast; two arbitrary paid apps would skip its conditional effect.
          const wanted = offered.vendorId === vendor.id && count < target
            && !(vendor.id === 'fpt' && target === 2 && !['dwh', 'ai_forecast'].includes(offered.familyId))
          if (!helper && !wanted) continue
          if (tech.products.filter(row => row.equipped).length >= catalogue.rules.capacitySlots[tech.capacityLevel - 1]!
            && !tech.products.some(row => row.equipped && row.familyId === offered.familyId)) {
            for (const row of pending) evidence.get(row.id)!.blocked.add(`IT capacity ${tech.capacityLevel}: no free slot`)
            continue
          }
          if (attempt({ type: 'BUY_OFFER', offerId: offer.offerId, equip: false })) {
            attempt({ type: 'EQUIP_TECH', productId: offer.productId, sellReplaced: true })
          }
        }
        const count = tech.products.filter(row => row.vendorId === vendor.id && row.equipped).length
        const helpersReady = !needsWeb || webStarted || ['dms', 'crm'].every(id => tech.products.some(row => row.familyId === id && row.equipped))
        if ((count >= target && helpersReady) || refresh === catalogue.rules.maxRerollsPerWeek) break
        if (!attempt({ type: 'REROLL_SHOP' })) break
      }
      // Channel gates are frozen at week opening, so newly bought helpers wait until next week's draft.
      if (needsWeb && !webStarted) {
        const active = techEffects(ctx, state.techState!.companies.find(row => row.companyId === vendor.id)!).activeProducts
        if (['dms', 'crm'].every(id => active.some(row => row.familyId === id))) draft.push({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
      }
      const checked = validateCommands(state, vendor.id, draft, content, config)
      expect(checked.rejected, message(`${seat.id}/${vendor.id} preview-vs-validation`, week)).toEqual([])
      expect(draft.length, message(`${seat.id}/${vendor.id} draft-limit`, week)).toBeLessThanOrEqual(50)
      accepted.push(...checked.accepted)
      for (const command of draft) commandsUsed.set(command.type, (commandsUsed.get(command.type) ?? 0) + 1)
    }
    const result = resolve({ ...state, phase: 'LOCKED', phaseDeadline: null }, accepted, config, content)
    expect(result.ledger.every(isBalanced), message(`${seat.id} balanced-ledger`, week)).toBe(true)
    for (const company of result.state.companies) {
      expect(company.cash, message(`${seat.id}/${company.id} cash`, week)).toBe(
        result.state.ledgerBalances.find(row => row.companyId === company.id)!.balances.cash)
    }
    state = result.state
  }
  expect(() => MatchStateSchema.parse(state), message(`${seat.id} save-schema`, lastWeek)).not.toThrow()
  const failures = thresholds.filter(row => evidence.get(row.id)!.firstWeek === null).map(row => ({ threshold: row.id,
    reason: failureReason(row, evidence.get(row.id)!, state.techState!.companies.find(t => t.companyId === row.vendorId)!, context(state, row.vendorId)) }))
  const firstWeeks = Object.fromEntries(thresholds.map(row => [row.id, evidence.get(row.id)!.firstWeek]))
  if (throughWeek === config.weeks) console.info(`T328 ${seat.id} seed=${config.seed} week=${lastWeek} openingCashVnd=${content.startingCashVnd} ${JSON.stringify({ firstWeeks, FAIL: failures })}`)
  return { firstWeeks, failures, lastWeek, commandsUsed, state }
}

function sweep(selected: typeof seats) {
  const failures: { seat: string; threshold: string; reason: string }[] = []
  for (const seat of selected) {
    const result = play(seat)
    expect(Object.keys(result.firstWeeks), message(`${seat.id} threshold-coverage`, result.lastWeek)).toHaveLength(thresholds.length)
    for (const type of ['BUY_OFFER', 'EQUIP_TECH', 'REROLL_SHOP', 'UPGRADE_IT_CAPACITY', 'OPEN_ONLINE_CHANNEL']) {
      expect(result.commandsUsed.get(type) ?? 0, message(`${seat.id} ${type}`, result.lastWeek)).toBeGreaterThan(0)
    }
    failures.push(...result.failures.map(row => ({ seat: seat.id, ...row })))
  }
  expect(failures, message('V01 FAIL list (policy witnesses, not global impossibility)', 52)).toEqual([])
}

describe('T328 real Beta vendor reachability', () => {
  it('ERROR seat and representative coverage seed=328 week=1', () => {
    expect(seats).toHaveLength(97)
    expect(sample).toHaveLength(17)
    expect(new Set(sample.map(row => row.regionId)).size).toBe(5)
    expect(new Set(sample.map(row => content.categories.find(c => c.id === row.categoryId)!.storage)).size).toBe(4)
    expect(thresholds).toHaveLength(28)
    const state = opening(sample[0]!)
    expect(state.companies.every(row => row.cash === content.startingCashVnd)).toBe(true)
    expect(state.techState!.companies.every(row => row.products.length === 0 && row.capacityLevel === 1)).toBe(true)
    expect(state.researchState!.companies.every(row => row.history.length === 0)).toBe(true)
  })

  it('ERROR real-command smoke is not 52-week reachability evidence seed=328 week=6', () => {
    const result = play(sample[0]!, 6)
    console.info(`T328 smoke-only ${sample[0]!.id} seed=328 week=6 firstWeeks=${JSON.stringify(result.firstWeeks)}`)
    for (const type of ['BUY_OFFER', 'EQUIP_TECH', 'REROLL_SHOP', 'UPGRADE_IT_CAPACITY']) {
      expect(result.commandsUsed.get(type) ?? 0, message(type, 6)).toBeGreaterThan(0)
    }
    expect(result.state.researchState!.throughRound, message('real resolved history', 6)).toBe(6)
    expect(result.state.techState!.companies.every(row => row.shop.week === 7), message('real next-week shops', 6)).toBe(true)
    expect(Object.values(result.firstWeeks).some(week => week !== null), message('observed live threshold', 6)).toBe(true)
  }, 60_000)

  it('ERROR missing business exposure and unseen offers are diagnostic failures seed=328 week=1', () => {
    const state = opening(sample[0]!)
    const tier = thresholds.find(row => row.vendorId === 'cmc' && row.count === 2)!
    const reason = failureReason(tier, { firstWeek: null, maxUsable: 0, seen: new Set(), blocked: new Set(['Insufficient cash']) },
      state.techState!.companies.find(row => row.companyId === tier.vendorId)!, context(state, tier.vendorId))
    expect(reason).toContain('exposure limit:')
    expect(reason).toContain('digital_infrastructure')
    expect(reason).toContain('offer never appears')
    expect(reason).toContain('Insufficient cash')
  })

  // The representative attempt exceeded 120s; both long sweeps belong on Modal after the coordinator commits this file.
  // python -m modal run --detach scripts/modal/tune_npc.py --label t328-sample --cores 2 --budget-usd 1 --cmd "env T328_REPRESENTATIVE=1 npx vitest run --root packages/sim-core test/t328-vendor-reachability.test.ts -t representative-17 --no-file-parallelism --maxWorkers 1"
  const representative = process.env.T328_REPRESENTATIVE === '1' ? it : it.skip
  representative('ERROR representative-17 real-shop thresholds seed=328 week=52', () => sweep(sample), 3_600_000)

  // python -m modal run --detach scripts/modal/tune_npc.py --label t328-full --cores 2 --budget-usd 1 --cmd "env T328_FULL=1 npx vitest run --root packages/sim-core test/t328-vendor-reachability.test.ts -t full-97 --no-file-parallelism --maxWorkers 1"
  const full = process.env.T328_FULL === '1' ? it : it.skip
  full('ERROR full-97 real-shop thresholds seed=328 week=52', () => sweep(seats), 21_600_000)
})
