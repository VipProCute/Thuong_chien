import { expect, it } from 'vitest'
import { ContentSchema, fixtureMatchConfig, type Command, type MatchConfig } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { composeV3 } from '../src/npc/utility-v3-compose.ts'
import { createRng } from '../src/rng/index.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { operationsFromContent, riskOpening, validateCommands } from '../src/validate.ts'
import { getDisruptionCardRejection } from '../src/risk/cards.ts'
import { resolveWeek } from '../src/round.ts'

function fixture() {
  const content = ContentSchema.parse({ ...structuredClone(anPhuBeta), tech: undefined, channels: undefined, onlineReach: undefined, research: undefined,
    riskSetup: { ...anPhuBeta.riskSetup!, settings: { disruptionEnabled: true, cyberEnabled: false, hazardsEnabled: false, peace: false } } })
  const config: MatchConfig = { ...fixtureMatchConfig, contentVersion: content.contentVersion, weeks: 26,
    seed: 340, npcModel: 'utility-v3', marketModel: 'logit-v3', stateRules: 'v2', events: 'off' }
  const players = [{ id: 'player', name: 'Human', profile: 'PLAYER' as const },
    { id: 'aggressive', name: 'Aggressive', profile: 'COST_LEADER' as const },
    { id: 'rival', name: 'Rival', profile: 'LEAN_OPERATOR' as const }]
  let state = createInitialState(config, content, players)
  state = startMatch(state, players.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })), content, 30_000)
  state.round = 8
  for (const risk of state.riskState!.companies) risk.counterWindow = { resolveRound: 7, equipmentThroughRound: 6, counters: [] }
  state.publicSignals = players.map(row => ({ companyId: row.id, name: row.name, regionId: 'industrial', categoryId: 'C07',
    observedPrices: [], marketShareBps: 1000, activeOutletCount: 12 }))
  state.scoring = { companies: players.map(row => ({ companyId: row.id, technologyInvestmentVnd: 0,
    otherAssetsVnd: 0, otherLiabilitiesVnd: 0, insolvent: false })), weeks: [{ round: 7, totalMarketSellOutVnd: 300_000_000, companies: players.map(row => ({
    companyId: row.id, shelfValueSold: 100_000_000, netProfitVnd: 0, mandatoryOpexVnd: 0,
    operatingCashFlowVnd: 0, debtServiceDueVnd: 0, regionId: 'industrial', categoryId: 'C07',
  })) }] }
  return { content, config, state }
}
const cards = (commands: Command[]) => commands.filter(command => command.type === 'PLAY_DISRUPTION_CARD')
const decide = (view: ReturnType<typeof fixture>, seed = 340, base: Command[] = []) =>
  composeV3(view.state, 'aggressive', view.content, createRng(seed), base, view.config)

it('ERROR T340 legal production card uses own completed sell-out and pays through shared rules seed=340 week=8', () => {
  const view = fixture(), before = structuredClone(view)
  const commands = decide(view), plays = cards(commands)
  expect(plays).toHaveLength(1)
  expect(plays[0].cardId).toBe('malware')
  expect(validateCommands(view.state, 'aggressive', commands, view.content, view.config).rejected).toEqual([])
  const context = riskOpening(view.state, view.config, view.content, operationsFromContent(view.content, view.state))
  expect(getDisruptionCardRejection(context, { id: 'test', attackerCompanyId: 'aggressive', command: plays[0] })).toBeNull()
  const resolved = resolveWeek(view.state, [{ companyId: 'aggressive', command: plays[0] }], view.config, view.content)
  expect(resolved.state.riskState!.cardResolutions).toHaveLength(1)
  expect(resolved.state.riskState!.cardResolutions[0]).toMatchObject({ attackerCompanyId: 'aggressive', chargedVnd: 8_000_000 })
  expect(view).toEqual(before)
  expect(decide(view)).toEqual(commands)
  view.state.scoring!.weeks[0]!.companies.find(row => row.companyId === 'aggressive')!.shelfValueSold = 40_000_000
  view.content.npcCardTuning!.costThresholdBps.COST_LEADER = 7497
  expect(cards(decide(view))).toEqual([])
  view.content.npcCardTuning!.costThresholdBps.COST_LEADER = 7496
  expect(cards(decide(view))).toHaveLength(1)
}, 120_000)

it('ERROR T340 shields insolvency unlock cooldown spend and cumulative cash remain authoritative seed=340 week=8', () => {
  for (const reason of ['shield', 'insolvent', 'early', 'cooldown', 'spend', 'buffer', 'base'] as const) {
    const view = fixture()
    if (reason === 'shield') view.state.riskState!.companies.filter(row => row.companyId !== 'aggressive').forEach(row => { row.shieldThroughRound = 8 })
    if (reason === 'insolvent') view.state.scoring!.companies.filter(row => row.companyId !== 'aggressive').forEach(row => { row.insolvent = true })
    if (reason === 'early' || reason === 'cooldown') {
      view.state.round = reason === 'early' ? 7 : 9
      view.state.scoring!.weeks[0]!.round = view.state.round - 1
      for (const risk of view.state.riskState!.companies) risk.counterWindow = {
        resolveRound: view.state.round - 1, equipmentThroughRound: view.state.round - 2, counters: [],
      }
      if (reason === 'cooldown') view.state.riskState!.companies.find(row => row.companyId === 'aggressive')!.lastCardRound = 8
    }
    if (reason === 'spend') view.state.companies.find(row => row.id === 'aggressive')!.cash = 79_999_999
    if (reason === 'buffer') view.content.npcCardTuning!.cashBufferWeeks = 52
    const supplier = view.content.suppliers.find(row => row.offers.some(offer => offer.skuId === 'C07-01'))!
    const base: Command[] = reason === 'base' ? [{ type: 'PLACE_PO', supplierId: supplier.id, skuId: 'C07-01', qty: 100 }] : []
    if (reason === 'base') {
      view.state.companies.find(row => row.id === 'aggressive')!.cash = 80_000_000
      Object.assign(supplier.offers.find(row => row.skuId === 'C07-01')!, { unitCostVnd: 600_000, moq: 100 })
      expect(validateCommands(view.state, 'aggressive', base, view.content, view.config).rejected).toEqual([])
      expect(decide(view, 340, base)).toContainEqual(base[0])
    }
    expect(cards(decide(view, 340, base)), reason).toEqual([])
  }
}, 120_000)

it('ERROR T340 content aggression and legacy opt-out reject missing observations and invalid tuning seed=340 week=8', () => {
  const view = fixture()
  view.state.companies.find(row => row.id === 'aggressive')!.profile = 'LEAN_OPERATOR'
  expect(cards(decide(view))).toEqual([])
  view.state.companies.find(row => row.id === 'aggressive')!.profile = 'SERVICE_CHAMPION'
  expect(cards(decide(view))).toHaveLength(1)
  view.state.scoring!.weeks[0]!.companies.filter(row => row.companyId !== 'aggressive').forEach(row => { row.shelfValueSold = 0 })
  expect(cards(decide(view))).toHaveLength(1)
  view.state.scoring!.weeks = []
  expect(cards(decide(view))).toEqual([])
  delete view.content.npcCardTuning
  expect(cards(decide(view))).toEqual([])
  for (const tuning of [{ ...anPhuBeta.npcCardTuning!, cashBufferWeeks: -1 },
    { ...anPhuBeta.npcCardTuning!, defenseBandThresholds: { mediumMinScore: 5, thickMinScore: 2 } },
    { ...anPhuBeta.npcCardTuning!, tieBreak: 'human-first' },
    { ...anPhuBeta.npcCardTuning!, costThresholdBps: { ...anPhuBeta.npcCardTuning!.costThresholdBps, COST_LEADER: Number.MAX_SAFE_INTEGER + 1 } }]) {
    expect(ContentSchema.safeParse({ ...view.content, npcCardTuning: tuning }).success).toBe(false)
  }
}, 120_000)

it('ERROR T340 simultaneous legal NPC cards keep one impacting target and refund excess seed=340 week=8', () => {
  const view = fixture()
  view.state.companies.find(row => row.id === 'rival')!.profile = 'SERVICE_CHAMPION'
  const submissions = ['aggressive', 'rival'].map((companyId, index) => {
    const command = cards(composeV3(view.state, companyId, view.content,
      { nextU32: () => 0, nextInt: () => index }, [], view.config))[0]!
    expect(command.targetCompanyId).toBe('player')
    return { companyId, command }
  })
  const resolved = resolveWeek(view.state, submissions, view.config, view.content)
  const plays = resolved.state.riskState!.cardResolutions
  expect(plays).toHaveLength(2)
  expect(plays.filter(row => row.outcome === 'REFUNDED')).toHaveLength(1)
  expect(plays.filter(row => row.outcome !== 'REFUNDED')).toHaveLength(1)
  expect(plays.find(row => row.outcome === 'REFUNDED')!.refundedVnd).toBe(8_000_000)
}, 120_000)

it('ERROR T340 equal public rank overlap and bands give human no preference with deterministic seeded ties seed=340 week=8', () => {
  const view = fixture(), counts = { player: 0, rival: 0 }
  for (let seed = 1; seed <= 8; seed++) {
    const command = cards(decide(view, seed))[0]!
    expect(cards(decide(view, seed))[0]).toEqual(command)
    counts[command.targetCompanyId as keyof typeof counts]++
  }
  expect(counts.player).toBeGreaterThan(0)
  expect(counts.rival).toBeGreaterThan(0)
  view.state.companies.find(row => row.id === 'player')!.profile = 'BALANCED'
  view.state.publicSignals.forEach(row => { row.name = 'Same public name' })
  for (let seed = 1; seed <= 8; seed++) {
    const renamed = cards(decide(view, seed))[0]
    const original = cards(decide(fixture(), seed))[0]
    expect(renamed).toEqual(original)
  }
}, 120_000)
