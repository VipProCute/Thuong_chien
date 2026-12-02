import { z } from 'zod'
import {
  BpsSchema, CompanyIdSchema, IdSchema, LotIdSchema, MoneyVndSchema, QtySchema,
  RegionIdSchema, RiskContentSchema, RiskHazardScheduleSchema, RiskMatchStateSchema,
  RiskSettingsSchema, SignedMoneyVndSchema, StorageSchema, mulDivFloor,
  type RiskCompanyState, type RiskMatchState,
} from '@tc/contracts'
import { createRng, seedFor } from '../rng/index.ts'

const RoundSchema = z.number().int().min(1).max(52)
const MatchWeeksSchema = z.union([z.literal(12), z.literal(26), z.literal(52)])
const ScheduleInputSchema = z.strictObject({
  seed: z.number().int().min(0).max(0xffffffff), round: RoundSchema,
  matchWeeks: MatchWeeksSchema, tutorial: z.boolean(), settings: RiskSettingsSchema,
  // Placement, durations and probabilities are content inputs, not invented distributions.
  candidates: z.array(z.strictObject({ event: RiskHazardScheduleSchema, occurrenceBps: BpsSchema })).max(52),
})
const InventorySchema = z.strictObject({
  lotId: LotIdSchema, regionId: RegionIdSchema, warehouseId: IdSchema.nullable(),
  storage: StorageSchema, qty: QtySchema.positive(), costVnd: MoneyVndSchema,
  unitCostVnd: MoneyVndSchema.optional(),
}).refine(lot => lot.unitCostVnd === undefined || BigInt(lot.unitCostVnd) * BigInt(lot.qty) <= BigInt(lot.costVnd),
  'Lot cost must cover its whole-pack unit costs')
const CompanySchema = z.strictObject({
  companyId: CompanyIdSchema, equityVnd: SignedMoneyVndSchema,
  cashVnd: MoneyVndSchema, mandatoryObligationsVnd: MoneyVndSchema,
  regionIds: z.array(RegionIdSchema).max(5),
  routes: z.array(z.strictObject({ routeId: IdSchema, regionId: RegionIdSchema })),
  warehouses: z.array(z.strictObject({ warehouseId: IdSchema, regionId: RegionIdSchema })),
  // Company-owned stock only; null warehouseId denotes owned shelf stock, never GT stock.
  inventory: z.array(InventorySchema), hasVendorApp: z.boolean(),
  // Authoritative T282 coefficients, including applicable vendor effects; Cloud remains to measure.
  recoveryEffects: z.array(z.strictObject({
    family: z.enum(['Backup/DR', 'Cloud']), reductionBps: BpsSchema,
  })).max(2),
})
const ImpactSchema = z.strictObject({
  eventId: IdSchema, companyId: CompanyIdSchema, affectedWeeklyVolumePacks: QtySchema,
  // Effective physical severity after non-tech protection; power spoilage/hour remains to measure.
  inventoryLossBps: BpsSchema, recoveryFeeVnd: MoneyVndSchema,
  storeHoursCutBps: BpsSchema,
})
const ResolveInputSchema = z.strictObject({
  round: RoundSchema, matchWeeks: MatchWeeksSchema, tutorial: z.boolean(),
  content: RiskContentSchema.shape.hazards, state: RiskMatchStateSchema,
  companies: z.array(CompanySchema).min(1).max(8), impacts: z.array(ImpactSchema).max(416),
})

export type HazardScheduleInput = z.infer<typeof ScheduleInputSchema>
export type HazardContext = z.infer<typeof ResolveInputSchema>
type Event = RiskMatchState['hazardSchedule'][number]
type Company = HazardContext['companies'][number]
type Impact = HazardContext['impacts'][number]
export type HazardStockLoss = { lotId: string; lostPacks: number; lostCostVnd: number }
export type HazardEffect = {
  eventId: Event['id']
  companyId: RiskCompanyState['companyId']
  hazardId: Event['hazardId']
  scope: Event['scope']
  startedDay: number
  endsDayExclusive: number
  routeCapacityCutBps: number
  orderCapacityCutBps: number
  storeHoursCutBps: number
  manualMode: boolean
  disablesAutomation: boolean
  stopsNewD2cOrders: boolean
  affectedWeeklyVolumePacks: number
  exposedStockCostVnd: number
  stockLosses: HazardStockLoss[]
  lostStockPacks: number
  lostStockCostVnd: number
  recoveryFeeVnd: number
  directLossCapVnd: number
  /** Reserve the shared cooldown when applying this directive, even if operations lose no orders. */
  majorIncidentRound: number | null
}
export type HazardResult = {
  effects: HazardEffect[]
  skipped: { eventId: Event['id']; companyId: RiskCompanyState['companyId']; code:
    'ALREADY_RESOLVED' | 'COOLDOWN' | 'ACTIVE_INCIDENT' | 'NO_VENDOR_APP' }[]
}

const compareIds = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const compareEvents = (a: Event, b: Event) => a.startsDay - b.startsDay || compareIds(a.id, b.id)
function unique(ids: string[], label: string) {
  if (new Set(ids).size !== ids.length) throw new Error(`Duplicate hazard ${label}`)
}
function sum(values: number[]): number {
  const total = values.reduce((result, value) => result + BigInt(value), 0n)
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Hazard arithmetic overflow')
  return Number(total)
}
function checkTime(round: number, matchWeeks: number) {
  if (round > matchWeeks) throw new Error('Hazard round exceeds match duration')
}
function checkEvent(event: Event, matchWeeks: number) {
  if (event.startsDay + event.durationDays > matchWeeks * 7) throw new Error('Hazard exceeds match duration')
}

/** Roll explicitly placed opportunities on an isolated stream; the host owns season/rate calibration. */
export function scheduleHazards(input: HazardScheduleInput): Event[] {
  const { seed, round, matchWeeks, tutorial, settings, candidates } = ScheduleInputSchema.parse(input)
  checkTime(round, matchWeeks)
  unique(candidates.map(row => row.event.id), 'event id')
  for (const { event } of candidates) {
    checkEvent(event, matchWeeks)
    if (Math.floor(event.startsDay / 7) + 1 !== round) throw new Error('Hazard candidate must start in the scheduled round')
  }
  if (tutorial || !settings.hazardsEnabled || settings.peace || round <= 3) return []
  return candidates.filter(({ event, occurrenceBps }) =>
    createRng(seedFor(seed, `risk.hazards.schedule:${event.id}`, round)).nextInt(10000) < occurrenceBps)
    .map(row => row.event).sort(compareEvents)
}

function exposed(event: Event, company: Company): boolean {
  const scope = event.scope
  switch (scope.kind) {
    case 'COMPANY': return scope.companyId === company.companyId
    case 'WAREHOUSE': return scope.companyId === company.companyId
      && company.warehouses.some(row => row.warehouseId === scope.warehouseId && row.regionId === scope.regionId)
    case 'ROUTE': return company.routes.some(row => row.routeId === scope.routeId && row.regionId === scope.regionId)
    case 'REGION': return company.regionIds.includes(scope.regionId)
  }
}
function exposedInventory(event: Event, company: Company): Company['inventory'] {
  const scope = event.scope
  if (event.hazardId === 'warehouse_flood' && scope.kind === 'WAREHOUSE') {
    return company.inventory.filter(lot => lot.warehouseId === scope.warehouseId && lot.regionId === scope.regionId)
  }
  if (event.hazardId === 'power_outage' && scope.kind === 'REGION') {
    return company.inventory.filter(lot => lot.regionId === scope.regionId && (lot.storage === 'chilled' || lot.storage === 'frozen'))
  }
  return []
}
function durationDays(event: Event, company: Company): number {
  if (event.hazardId !== 'datacenter_outage') return event.durationDays
  let numerator = BigInt(event.durationDays), denominator = 1n
  for (const effect of company.recoveryEffects) {
    numerator *= BigInt(10000 - effect.reductionBps)
    denominator *= 10000n
  }
  // Round once after composing recovery; never discount the resulting duration-based loss again.
  return Math.max(1, Number((numerator + denominator - 1n) / denominator))
}
function stockLosses(inventory: Company['inventory'], severityBps: number, budgetVnd: number): HazardStockLoss[] {
  const losses: HazardStockLoss[] = []
  const allocations = inventory.map(lot => ({
    lot, lostPacks: mulDivFloor(lot.qty, severityBps, 10000),
    remainder: BigInt(lot.qty) * BigInt(severityBps) % 10000n,
  }))
  const remainder = mulDivFloor(sum(inventory.map(lot => lot.qty)), severityBps, 10000)
    - sum(allocations.map(row => row.lostPacks))
  // Conserve aggregate severity before financial caps; lot fragmentation must not discard fractions.
  allocations.sort((a, b) => a.remainder === b.remainder ? compareIds(a.lot.lotId, b.lot.lotId)
    : a.remainder > b.remainder ? -1 : 1)
  for (let i = 0; i < remainder; i++) allocations[i].lostPacks++
  for (const allocation of allocations.sort((a, b) => compareIds(a.lot.lotId, b.lot.lotId))) {
    const { lot } = allocation
    let { lostPacks } = allocation
    if (lot.costVnd > 0) {
      // Largest whole-pack write-off whose floor-allocated lot cost fits the remaining budget.
      const affordable = lot.unitCostVnd === undefined
        ? ((BigInt(budgetVnd) + 1n) * BigInt(lot.qty) - 1n) / BigInt(lot.costVnd)
        : lot.unitCostVnd === 0 ? BigInt(lot.qty) : BigInt(budgetVnd) / BigInt(lot.unitCostVnd)
      if (affordable < BigInt(lostPacks)) lostPacks = Number(affordable)
      if (lostPacks === lot.qty && lot.costVnd > budgetVnd) lostPacks--
    }
    if (lostPacks === 0) continue
    const lostCostVnd = lot.unitCostVnd === undefined ? mulDivFloor(lot.costVnd, lostPacks, lot.qty)
      : lostPacks === lot.qty ? lot.costVnd : lostPacks * lot.unitCostVnd
    budgetVnd -= lostCostVnd
    losses.push({ lotId: lot.lotId, lostPacks, lostCostVnd })
  }
  return losses
}
function lastMajorRound(risk: RiskCompanyState): number {
  return Math.max(risk.lastMajorIncidentRound ?? 0, ...risk.incidents
    .filter(row => row.source.kind !== 'CARD' && (row.lostVolumePacks > 0 || row.lostStockCostVnd > 0 || row.recoveryFeeVnd > 0))
    .map(row => Math.floor(row.startedDay / 7) + 1))
}

function validateContext(context: HazardContext) {
  const { round, matchWeeks, state, companies, impacts } = context
  checkTime(round, matchWeeks)
  unique(context.content.events.map(event => event.id), 'content peril')
  unique(companies.map(company => company.companyId), 'company')
  if (companies.length !== state.companies.length || state.companies.some(risk => !companies.some(row => row.companyId === risk.companyId))) {
    throw new Error('Hazards require exactly one opening row per match company')
  }
  for (const event of state.hazardSchedule) {
    checkEvent(event, matchWeeks)
    if (event.scope.kind === 'WAREHOUSE') {
      const scope = event.scope
      const company = companies.find(row => row.companyId === scope.companyId)!
      if (!company.warehouses.some(row => row.warehouseId === scope.warehouseId && row.regionId === scope.regionId)) {
        throw new Error('Unknown hazard warehouse or warehouse region')
      }
    }
    if (event.scope.kind === 'ROUTE') {
      const scope = event.scope
      if (!companies.some(company => company.routes.some(route => route.routeId === scope.routeId && route.regionId === scope.regionId))) {
        throw new Error('Unknown hazard route or route region')
      }
    }
    if (event.scope.kind === 'REGION') {
      const regionId = event.scope.regionId
      if (!companies.some(company => company.regionIds.includes(regionId))) throw new Error('Unknown hazard region')
    }
  }
  for (const company of companies) {
    const risk = state.companies.find(row => row.companyId === company.companyId)!
    if (risk.counterWindow.resolveRound !== round || (risk.lastMajorIncidentRound ?? 0) > round
      || risk.incidents.some(row => row.startedDay >= round * 7)) throw new Error('Hazard history or counter window is future dated')
    unique(company.regionIds, 'region')
    unique(company.routes.map(row => row.routeId), 'route')
    unique(company.warehouses.map(row => row.warehouseId), 'warehouse')
    unique(company.inventory.map(row => row.lotId), 'lot')
    unique(company.recoveryEffects.map(row => row.family), 'recovery effect')
    for (const row of [...company.routes, ...company.warehouses, ...company.inventory]) {
      if (!company.regionIds.includes(row.regionId)) throw new Error('Hazard exposure is outside company regions')
    }
    for (const lot of company.inventory) {
      if (lot.warehouseId !== null && !company.warehouses.some(row => row.warehouseId === lot.warehouseId && row.regionId === lot.regionId)) {
        throw new Error('Inventory must belong to a known warehouse in its region')
      }
    }
    for (const family of ['Backup/DR', 'Cloud'] as const) {
      const equipped = risk.counterWindow.counters.some(row => row.family === family)
      if (equipped !== company.recoveryEffects.some(row => row.family === family)) {
        throw new Error('Recovery coefficient must match prior-week equipped counters')
      }
    }
  }
  unique(impacts.map(row => `${row.eventId}:${row.companyId}`), 'impact')
  for (const impact of impacts) {
    const event = state.hazardSchedule.find(row => row.id === impact.eventId)
    const company = companies.find(row => row.companyId === impact.companyId)
    if (!event || !company || !exposed(event, company) || Math.floor(event.startsDay / 7) + 1 !== round) {
      throw new Error('Impact must reference an exposed company and current-round event')
    }
    if (impact.inventoryLossBps > 0 && event.hazardId !== 'warehouse_flood' && event.hazardId !== 'power_outage') {
      throw new Error('Only flood and power outage destroy stock')
    }
    if (impact.storeHoursCutBps > 0 && event.hazardId !== 'power_outage') throw new Error('Store hours input is only for power outage')
  }
}

/** Return loss/operation directives only. Host applies once, records actual lost volume, and handles claims. */
export function resolveHazards(input: HazardContext): HazardResult {
  const context = ResolveInputSchema.parse(input)
  validateContext(context)
  const { round, tutorial, content, state, companies, impacts } = context
  const result: HazardResult = { effects: [], skipped: [] }
  if (tutorial || !state.settings.hazardsEnabled || state.settings.peace || round <= content.earlyProtectionRounds) return result
  const majorRounds = new Map(state.companies.map(risk => [risk.companyId, lastMajorRound(risk)]))
  const activeThrough = new Map<string, number>()
  for (const risk of state.companies) {
    for (const incident of risk.incidents) {
      if (incident.source.kind !== 'HAZARD') continue
      const key = `${risk.companyId}:${incident.source.hazardId}`
      activeThrough.set(key, Math.max(activeThrough.get(key) ?? 0, incident.endsDayExclusive))
    }
  }
  const events = state.hazardSchedule.filter(event => Math.floor(event.startsDay / 7) + 1 === round).sort(compareEvents)
  for (const event of events) {
    for (const company of [...companies].sort((a, b) => compareIds(a.companyId, b.companyId))) {
      if (!exposed(event, company)) continue
      const risk = state.companies.find(row => row.companyId === company.companyId)!
      let code: HazardResult['skipped'][number]['code'] | null = null
      if (risk.incidents.some(row => row.source.kind === 'HAZARD' && row.source.eventId === event.id)) code = 'ALREADY_RESOLVED'
      else if (event.hazardId === 'datacenter_outage' && !company.hasVendorApp) code = 'NO_VENDOR_APP'
      else if ((majorRounds.get(company.companyId) ?? 0) > 0 && round - majorRounds.get(company.companyId)! < content.majorEventCooldownRounds) code = 'COOLDOWN'
      else if ((activeThrough.get(`${company.companyId}:${event.hazardId}`) ?? 0) > event.startsDay) code = 'ACTIVE_INCIDENT'
      if (code) { result.skipped.push({ eventId: event.id, companyId: company.companyId, code }); continue }
      const impact = impacts.find(row => row.eventId === event.id && row.companyId === company.companyId)
      if (!impact) throw new Error('Missing explicit hazard impact inputs for exposed company')
      const inventory = exposedInventory(event, company)
      const exposedStockCostVnd = sum(inventory.map(lot => lot.costVnd))
      const directLossCapVnd = mulDivFloor(Math.max(0, company.equityVnd), content.directLossCapBpsOfPositiveEquity, 10000)
      const definition = content.events.find(row => row.id === event.hazardId)!
      const severity = definition.id === 'warehouse_flood' ? Math.min(impact.inventoryLossBps, definition.inventoryLossCapBps) : impact.inventoryLossBps
      const stockBudgetVnd = Math.min(directLossCapVnd, mulDivFloor(exposedStockCostVnd, severity, 10000))
      const losses = stockLosses(inventory, severity, stockBudgetVnd)
      const lostStockCostVnd = sum(losses.map(row => row.lostCostVnd))
      const recoveryFeeVnd = Math.min(impact.recoveryFeeVnd, directLossCapVnd - lostStockCostVnd,
        Math.max(0, company.cashVnd - company.mandatoryObligationsVnd))
      const routeCapacityCutBps = definition.id === 'storm_flood' ? definition.routeCapacityCutBps : 0
      const orderCapacityCutBps = definition.id === 'datacenter_outage' ? definition.orderCapacityCutBps : 0
      const major = lostStockCostVnd > 0 || recoveryFeeVnd > 0 || (impact.affectedWeeklyVolumePacks > 0
        && (routeCapacityCutBps > 0 || orderCapacityCutBps > 0 || impact.storeHoursCutBps > 0))
      if (major) majorRounds.set(company.companyId, round)
      result.effects.push({
        eventId: event.id, companyId: company.companyId, hazardId: event.hazardId, scope: event.scope,
        startedDay: event.startsDay, endsDayExclusive: event.startsDay + durationDays(event, company),
        routeCapacityCutBps, orderCapacityCutBps, storeHoursCutBps: impact.storeHoursCutBps,
        manualMode: definition.id === 'datacenter_outage' && definition.manualMode,
        disablesAutomation: definition.id === 'datacenter_outage' && definition.disablesAutomation,
        stopsNewD2cOrders: definition.id === 'datacenter_outage' && definition.stopsNewD2cOrders,
        affectedWeeklyVolumePacks: impact.affectedWeeklyVolumePacks, exposedStockCostVnd,
        stockLosses: losses, lostStockPacks: sum(losses.map(row => row.lostPacks)), lostStockCostVnd,
        recoveryFeeVnd, directLossCapVnd, majorIncidentRound: major ? round : null,
      })
      activeThrough.set(`${company.companyId}:${event.hazardId}`, event.startsDay + durationDays(event, company))
      for (const loss of losses) {
        const lot = company.inventory.find(row => row.lotId === loss.lotId)!
        lot.qty -= loss.lostPacks
        lot.costVnd -= loss.lostCostVnd
      }
      company.inventory = company.inventory.filter(lot => lot.qty > 0)
      company.cashVnd -= recoveryFeeVnd
    }
  }
  return result
}
