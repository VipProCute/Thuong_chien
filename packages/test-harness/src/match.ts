import {
  CapacityRuleSchema, PriceMathSchema, StateRulesSchema, ContentSchema, EventsModeSchema, IdSchema, MatchWeeksSchema, RoundSchema, SeedSchema, WeekOfYearSchema, MAX_COMMAND_QTY, mulDivFloor,
  type Command, type Content, type LedgerEntry, type MatchConfig, type MatchState,
  type ValidatedCommand, type WeeklyReport,
} from '@tc/contracts'
import { createInitialState, createRng, seedFor, startMatch, setupPicks, roundCommands, makeResolveWeek, marketModels, type MarketModel } from '@tc/sim-core'

export type MatchResult = {
  seed: number
  /** Stored match duration (config.weeks); at most 12 for short test runs. */
  weeks: MatchConfig['weeks']
  content: Content
  model?: string
  npc?: string
  stateRules?: MatchConfig['stateRules'] | null
  priceMath?: MatchConfig['priceMath']
  capacityRule?: MatchConfig['capacityRule']
  events?: MatchConfig['events']
  startWeekOfYear?: number
  models?: Record<string, MarketModel>
  reports: WeeklyReport[]
  /** Initial PREPARE snapshot followed by each completed week. */
  states: MatchState[]
  ledger: LedgerEntry[]
  stateHashes: string[]
  commands: ValidatedCommand[][]
  /** Re-runs this exact match (same player setup and policy) for the replay invariant. */
  rerun: () => MatchResult
}

/** Player seat overrides; the default is industrial/C07 with `playerCommands`. */
export type PlayerOptions = {
  regionId?: string
  categoryId?: string
  policy?: (state: MatchState, content: Content, previous?: WeeklyReport) => Command[]
}

/** Same default as new server matches (server/src/app.ts); pass `model` for another one. */
export const DEFAULT_MARKET_MODEL = 'logit-v2'

/** Beta release options, same as new server matches (server/src/app.ts makeConfig). Not the default: G1–G4 history stays comparable. */
export const BETA_PRESET = { weeks: 52, model: 'logit-v3', npc: 'utility-v3', events: 'on', stateRules: 'v2', capacityRule: 'neutral', priceMath: 'integer' } as const

/** Content with scenario targets, which switch final scoring on. shortcut: placeholder targets ("to measure", decisions.md T271) until S0 calibration on headless seeds. */
export function betaContent(content: Content): Content {
  return content.scoringTargets ? content : { ...content, scoringTargets: { equityVnd: 2 * content.startingCashVnd, cumulativeProfitVnd: content.startingCashVnd, marketShareBps: 1250 } }
}

export function matchConfig(seed: number, content: Content, model = DEFAULT_MARKET_MODEL, npc?: string, events?: MatchConfig['events'], capacityRule: MatchConfig['capacityRule'] = 'neutral', priceMath: MatchConfig['priceMath'] = 'integer', stateRules: MatchConfig['stateRules'] | null = 'v2', weeks: MatchConfig['weeks'] = 12): MatchConfig {
  const mode = EventsModeSchema.optional().parse(events)
  const starts = content.scenarioStarts ?? []
  return { matchId: 'acceptance', seed, contentVersion: content.contentVersion, weeks, prepareSeconds: 30, mode: 'STANDARD_PVE',
    marketModel: IdSchema.parse(model), capacityRule: CapacityRuleSchema.parse(capacityRule), priceMath: PriceMathSchema.parse(priceMath), ...(npc === undefined ? {} : { npcModel: IdSchema.parse(npc) }),
    ...(stateRules === null ? {} : { stateRules: StateRulesSchema.parse(stateRules) }),
    ...(mode === undefined ? {} : { events: mode }),
    ...(mode === 'on' ? { startWeekOfYear: starts.length ? starts[createRng(seedFor(seed, 'start-week', 0)).nextInt(starts.length)] : 1 } : {}) }
}

export function playerCommands(state: MatchState, content: Content, previous?: WeeklyReport, coverDays = 10): Command[] {
  if (coverDays === 0) return []
  const player = state.companies.find(company => company.profile === 'PLAYER')!
  const commands: Command[] = []
  const reserve = 2 * player.workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0)
  let cash = player.cash
  let capacity = player.warehouseCapacityUnits - state.inventoryLots.reduce((sum, lot) =>
    sum + (lot.location.kind === 'WAREHOUSE' && lot.location.companyId === player.id
      ? lot.qty * content.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits : 0), 0)
  for (const po of state.purchaseOrders.filter(po => po.companyId === player.id)) {
    cash -= mulDivFloor(po.qty, po.unitCostVnd, 1)
    capacity -= po.qty * content.skus.find(sku => sku.id === po.skuId)!.pack.capacityUnits
  }
  for (const sku of content.skus.filter(sku => sku.categoryId === player.categoryId)) {
    const stock = state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === player.id && lot.skuId === sku.id).reduce((sum, lot) => sum + lot.qty, 0)
    const pending = state.purchaseOrders.filter(po => po.companyId === player.id && po.skuId === sku.id).reduce((sum, po) => sum + po.qty, 0)
    const opening = content.startingInventory.find(lot => lot.skuId === sku.id)?.qty ?? 0
    const lastWeekDelivered = previous?.clusterSku.filter(row => row.skuId === sku.id).reduce((sum, row) => sum + row.delivered, 0) ?? opening
    const targetCover = opening === 0 ? sku.pack.standardUnits : Math.ceil(lastWeekDelivered / 7 * coverDays)
    const target = Math.max(0, targetCover - stock - pending)
    if (target === 0) continue
    const supplier = content.suppliers.find(supplier => supplier.offers.some(offer => offer.skuId === sku.id))
    const offer = supplier?.offers.find(offer => offer.skuId === sku.id)
    if (!supplier || !offer) continue
    const qty = Math.min(MAX_COMMAND_QTY, Math.ceil(target / offer.moq) * offer.moq,
      offer.unitCostVnd ? Math.floor(Math.max(0, cash - reserve) / offer.unitCostVnd) : MAX_COMMAND_QTY,
      Math.floor(Math.max(0, capacity) / sku.pack.capacityUnits))
    if (qty < offer.moq) continue
    commands.push({ type: 'PLACE_PO', supplierId: supplier.id, skuId: sku.id, qty })
    cash -= mulDivFloor(qty, offer.unitCostVnd, 1)
    capacity -= qty * sku.pack.capacityUnits
  }
  return commands
}

export function runMatch(input: { seed: number; weeks: number; content: Content; player?: PlayerOptions; model?: string; npc?: string; stateRules?: MatchConfig['stateRules'] | null; capacityRule?: MatchConfig['capacityRule']; priceMath?: MatchConfig['priceMath']; events?: MatchConfig['events']; startWeekOfYear?: number; models?: Record<string, MarketModel> }): MatchResult {
  const seed = SeedSchema.parse(input.seed)
  const weeks = RoundSchema.parse(input.weeks)
  const content = ContentSchema.parse(input.content)
  // Short test runs (1..12) keep the 12-week config; longer matches store 26 or 52 (the engine requires stateRules v2).
  const config = matchConfig(seed, content, input.model, input.npc, input.events, input.capacityRule, input.priceMath, input.stateRules, weeks <= 12 ? 12 : MatchWeeksSchema.parse(weeks))
  if (input.startWeekOfYear !== undefined) config.startWeekOfYear = WeekOfYearSchema.parse(input.startWeekOfYear)
  const resolveWeek = makeResolveWeek(input.models ?? marketModels)
  let state = createInitialState(config, content, [
    { id: 'player', name: 'Player', profile: 'PLAYER' },
    { id: 'cost_leader', name: 'Cost leader', profile: 'COST_LEADER' },
    { id: 'coverage_builder', name: 'Coverage builder', profile: 'COVERAGE_BUILDER' },
    { id: 'digital_optimizer', name: 'Digital optimizer', profile: 'DIGITAL_OPTIMIZER' },
  ])
  state = startMatch(state, setupPicks(state, config, content, {
    regionId: input.player?.regionId ?? 'industrial', categoryId: input.player?.categoryId ?? 'C07',
  }), content, 30_000)
  const result: MatchResult = { seed, weeks: config.weeks, content, ...(input.model === undefined ? {} : { model: input.model }), ...(config.npcModel === undefined ? {} : { npc: config.npcModel }),
    capacityRule: config.capacityRule, priceMath: config.priceMath, stateRules: config.stateRules ?? null,
    ...(config.events === undefined ? {} : { events: config.events }), ...(config.startWeekOfYear === undefined ? {} : { startWeekOfYear: config.startWeekOfYear }),
    ...(input.models === undefined ? {} : { models: input.models }), states: [state], reports: [], ledger: [], stateHashes: [], commands: [], rerun: () => runMatch(input) }
  for (let week = 1; week <= weeks; week++) {
    state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
    const commands = roundCommands(state, config, content, (input.player?.policy ?? playerCommands)(state, content, result.reports.at(-1)))
    try {
      const resolved = resolveWeek(state, commands, config, content)
      result.commands.push(commands)
      result.reports.push(resolved.report)
      result.states.push(resolved.state)
      result.stateHashes.push(resolved.stateHash)
      result.ledger.push(...resolved.ledger)
      state = resolved.state
    } catch (cause) {
      throw new Error(`ERROR resolve seed=${seed} week=${week}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
    }
  }
  return result
}
