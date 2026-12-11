import { z } from 'zod'
import { CategoryIdSchema, ClusterIdSchema, CompanyIdSchema, IdSchema, LotIdSchema, MatchIdSchema, OutletIdSchema, RegionIdSchema, RoleSchema, SkuIdSchema, SupplierIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema, SignedMoneyVndSchema } from './money.ts'
import { CommandSchema, MAX_COMMAND_MONEY_VND, MAX_COMMAND_QTY, PriceIndexBpsSchema, RoundSchema, VersionSchema } from './commands.ts'
import { ContentVersionSchema, WeekOfYearSchema } from './content.ts'
import { AccountSchema } from './ledger.ts'
import { TechMatchStateSchema } from './tech.ts'
import { MatchChannelStateSchema } from './channels.ts'
import { RiskMatchStateSchema } from './risk.ts'
import { ResearchMatchStateSchema, SectorMatchStateSchema } from './sector.ts'
import { MatchFinanceStateSchema } from './finance.ts'
import { DmsMatchStateSchema, ErpMatchStateSchema, HrmsMatchStateSchema } from './operations.ts'

export const SeedSchema = z.number().int().min(0).max(0xffff_ffff)
export const EventsModeSchema = z.enum(['off', 'on'])
export const CapacityRuleSchema = z.enum(['company-order', 'neutral'])
export const PriceMathSchema = z.enum(['float', 'integer'])
export const StateRulesSchema = z.enum(['v2'])
export const MatchWeeksSchema = z.union([z.literal(12), z.literal(26), z.literal(52)])
export type MatchWeeks = z.infer<typeof MatchWeeksSchema>
export const CompanyProfileSchema = z.enum(['PLAYER', 'COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'SERVICE_CHAMPION', 'BRAND_BUILDER', 'LEAN_OPERATOR', 'BALANCED'])
export type CompanyProfile = z.infer<typeof CompanyProfileSchema>
export const MatchConfigSchema = z.strictObject({
  matchId: MatchIdSchema, seed: SeedSchema, contentVersion: ContentVersionSchema,
  weeks: MatchWeeksSchema.default(12), prepareSeconds: z.literal(30).default(30), mode: z.enum(['STANDARD_PVE', 'PVP']),
  // Missing = 'logit-v1' forever (old saves); new matches write the id explicitly when the default model changes.
  marketModel: IdSchema.optional(),
  // Missing keeps legacy RNG keys; only market and shared-capacity streams accept this salt.
  rngSalt: z.string().min(1).max(32).regex(/^[a-z0-9-]+$/).optional(),
  // Missing = company-order forever; only new matches opt into neutral shared capacity.
  capacityRule: CapacityRuleSchema.optional(),
  // Missing = float forever; only new matches opt into cross-runtime integer weights.
  priceMath: PriceMathSchema.optional(),
  // Missing = legacy forever; only new matches cancel blocked POs and prune settled invoices.
  stateRules: StateRulesSchema.optional(),
  // Missing = 'rules-v1' forever; explicit models opt into company-history tracking.
  npcModel: IdSchema.optional(),
  startWeekOfYear: WeekOfYearSchema.optional(),
  // Missing = off; do not materialize defaults in persisted config (old saves replay unchanged).
  events: EventsModeSchema.optional(),
})
export type MatchConfig = z.infer<typeof MatchConfigSchema>
export const PhaseSchema = z.enum(['SETUP', 'PREPARE', 'LOCKED', 'RESOLVING', 'REPORT', 'FINISHED'])
export type Phase = z.infer<typeof PhaseSchema>
export const EpochMsSchema = QtySchema
export const SimulationDaySchema = z.number().int().min(0).max(10_000)

export const PricePolicySchema = CommandSchema.options[0].omit({ type: true })
export const DeliveryLimitSchema = CommandSchema.options[1].omit({ type: true })
export const ReplenishmentPolicySchema = z.strictObject({
  skuId: SkuIdSchema, minQty: QtySchema.max(MAX_COMMAND_QTY), targetQty: QtySchema.max(MAX_COMMAND_QTY),
  maxSpendVnd: MoneyVndSchema.max(MAX_COMMAND_MONEY_VND),
}).refine(value => value.minQty <= value.targetQty, { message: 'minQty must not exceed targetQty' })
export const WorkforceGroupSchema = z.strictObject({
  role: RoleSchema, headcount: QtySchema.max(10_000), weeklyWageVnd: MoneyVndSchema,
  effectiveDay: SimulationDaySchema,
})
export const CompanySchema = z.strictObject({
  id: CompanyIdSchema, name: z.string().min(1).max(120),
  profile: CompanyProfileSchema,
  cash: MoneyVndSchema, regionId: RegionIdSchema.nullable(), categoryId: CategoryIdSchema.nullable(),
  partnerOutletIds: z.array(OutletIdSchema), warehouseCapacityUnits: QtySchema,
  policies: z.strictObject({
    priceIndexBps: PriceIndexBpsSchema.default(10000),
    prices: z.array(PricePolicySchema), deliveryLimits: z.array(DeliveryLimitSchema), replenishment: z.array(ReplenishmentPolicySchema),
  }),
  workforce: z.array(WorkforceGroupSchema),
})
export type Company = z.infer<typeof CompanySchema>
export const InventoryOwnerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('COMPANY'), companyId: CompanyIdSchema }),
  z.strictObject({ kind: z.literal('OUTLET'), outletId: OutletIdSchema }),
])
export const InventoryLocationSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('WAREHOUSE'), companyId: CompanyIdSchema, regionId: RegionIdSchema }),
  z.strictObject({ kind: z.literal('SHELF'), outletId: OutletIdSchema }),
])
export const InventoryLotSchema = z.strictObject({
  id: LotIdSchema, skuId: SkuIdSchema, owner: InventoryOwnerSchema, location: InventoryLocationSchema,
  supplierCompanyId: CompanyIdSchema.nullable(),
  qty: QtySchema, unitCostVnd: MoneyVndSchema, costRemainderVnd: MoneyVndSchema,
  receivedDay: SimulationDaySchema, expiryDay: SimulationDaySchema,
  /** Shelf lots only: price the outlet set when it received the lot; missing = SKU reference shelf price. */
  shelfPriceVnd: MoneyVndSchema.optional(),
}).superRefine((lot, ctx) => {
  if (lot.expiryDay < lot.receivedDay) ctx.addIssue({ code: 'custom', message: 'Lot expires before receipt' })
  if (lot.location.kind === 'WAREHOUSE' && (lot.owner.kind !== 'COMPANY' || lot.owner.companyId !== lot.location.companyId)) {
    ctx.addIssue({ code: 'custom', message: 'Warehouse lot must belong to warehouse company' })
  }
  if (lot.location.kind === 'SHELF' && (lot.owner.kind !== 'OUTLET' || lot.owner.outletId !== lot.location.outletId || lot.supplierCompanyId === null)) {
    ctx.addIssue({ code: 'custom', message: 'GT shelf lot must belong to outlet and retain supplier attribution' })
  }
  if (lot.shelfPriceVnd !== undefined && lot.location.kind !== 'SHELF') ctx.addIssue({ code: 'custom', message: 'Only shelf lots carry a shelf price' })
  if (lot.qty === 0 && lot.costRemainderVnd !== 0) ctx.addIssue({ code: 'custom', message: 'Empty lot cannot retain cost' })
  if (BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd) > BigInt(Number.MAX_SAFE_INTEGER)) {
    ctx.addIssue({ code: 'custom', message: 'Lot value overflow' })
  }
})
export type InventoryLot = z.infer<typeof InventoryLotSchema>
export const PurchaseOrderSchema = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, supplierId: SupplierIdSchema, skuId: SkuIdSchema,
  qty: QtySchema.positive(), unitCostVnd: MoneyVndSchema, placedDay: SimulationDaySchema,
  etaDay: SimulationDaySchema, payableId: IdSchema.nullable(),
}).refine(po => po.etaDay >= po.placedDay && BigInt(po.qty) * BigInt(po.unitCostVnd) <= BigInt(Number.MAX_SAFE_INTEGER), { message: 'Invalid PO ETA or value overflow' })
export const GtOrderSchema = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, outletId: OutletIdSchema, clusterId: ClusterIdSchema, skuId: SkuIdSchema,
  qty: QtySchema.positive(), remainingQty: QtySchema, wholesalePriceVnd: MoneyVndSchema,
  shelfPriceVnd: MoneyVndSchema, orderedDay: SimulationDaySchema, deliveryDay: SimulationDaySchema,
  receivableDays: z.number().int().min(7).max(14),
}).refine(order => order.remainingQty <= order.qty && order.deliveryDay >= order.orderedDay
  && BigInt(order.qty) * BigInt(order.wholesalePriceVnd) <= BigInt(Number.MAX_SAFE_INTEGER), { message: 'Invalid GT order quantity, ETA or value' })
export const RecentSaleSchema = z.strictObject({
  day: SimulationDaySchema, outletId: OutletIdSchema, skuId: SkuIdSchema, supplierCompanyId: CompanyIdSchema, qty: QtySchema,
})
export const OutletStockHistorySchema = z.array(z.strictObject({
  outletId: OutletIdSchema, skuId: SkuIdSchema,
  days: z.array(z.strictObject({ day: SimulationDaySchema.min(1), soldQty: QtySchema })).min(1).max(7),
}).refine(row => row.days.every((entry, i) => (i === 0 || entry.day > row.days[i - 1].day)
  && entry.day >= row.days[row.days.length - 1].day - 6), { message: 'Invalid in-stock observation window' }))
  .max(10_000).refine(rows => new Set(rows.map(row => `${row.outletId}|${row.skuId}`)).size === rows.length,
    { message: 'Duplicate outlet stock history' })
export const ReceivableSchema =z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, outletId: OutletIdSchema, invoiceId: IdSchema,
  amountVnd: MoneyVndSchema, outstandingVnd: MoneyVndSchema, dueDay: SimulationDaySchema,
}).refine(value => value.outstandingVnd <= value.amountVnd, { message: 'Outstanding exceeds invoice' })
export const PayableSchema = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, supplierId: SupplierIdSchema, purchaseOrderId: IdSchema,
  amountVnd: MoneyVndSchema, outstandingVnd: MoneyVndSchema, dueDay: SimulationDaySchema,
}).refine(value => value.outstandingVnd <= value.amountVnd, { message: 'Outstanding exceeds invoice' })
const optionalAccounts = ['interest', 'loan', 'fixed_asset', 'channel_fees', 'tech_asset', 'tech_fees', 'insurance'] as const
const legacyAccounts = AccountSchema.exclude(optionalAccounts).options
type LegacyAccount = (typeof legacyAccounts)[number]
type OptionalAccount = (typeof optionalAccounts)[number]
const LegacyBalancesSchema = z.strictObject(Object.fromEntries(legacyAccounts.map(account => [account, SignedMoneyVndSchema])) as Record<LegacyAccount, typeof SignedMoneyVndSchema>)
const optionalBalances = Object.fromEntries(optionalAccounts.map(account => [account, SignedMoneyVndSchema.optional()])) as Record<OptionalAccount, z.ZodOptional<typeof SignedMoneyVndSchema>>
export const LedgerBalancesSchema = z.strictObject({
  companyId: CompanyIdSchema,
  // Missing = 0; omit zero optional accounts so legacy states and replay hashes stay byte-identical.
  balances: LegacyBalancesSchema.extend(optionalBalances)
    .transform(balances => Object.fromEntries(Object.entries(balances).filter(([account, value]) =>
      !optionalAccounts.includes(account as OptionalAccount) || (value !== undefined && value !== 0))) as Record<LegacyAccount, number> & Partial<Record<OptionalAccount, number>>),
})
export const PublicCompanySignalSchema = z.strictObject({
  companyId: CompanyIdSchema, name: z.string().min(1).max(120),
  regionId: RegionIdSchema.nullable(), categoryId: CategoryIdSchema.nullable(),
  observedPrices: z.array(PricePolicySchema), marketShareBps: BpsSchema.nullable(), activeOutletCount: QtySchema,
})
export type PublicCompanySignal = z.infer<typeof PublicCompanySignalSchema>
export const CompanyHistoryRowSchema = z.strictObject({
  round: RoundSchema, priceIndexBps: PriceIndexBpsSchema,
  packsSold: QtySchema, revenueVnd: MoneyVndSchema,
  stockoutDays: z.number().int().min(0).max(7),
})
export type CompanyHistoryRow = z.infer<typeof CompanyHistoryRowSchema>
export const MarketMemorySchema = z.strictObject({
  pantry: z.array(z.strictObject({
    id: IdSchema, cohortId: IdSchema, skuId: SkuIdSchema, qty: QtySchema.positive(),
    receivedDay: SimulationDaySchema, expiryDay: SimulationDaySchema,
  }).refine(lot => lot.expiryDay >= lot.receivedDay, { message: 'Pantry expires before receipt' })),
  futureDemandDebits: z.array(z.strictObject({
    cohortId: IdSchema, categoryId: CategoryIdSchema, day: SimulationDaySchema, units: QtySchema.positive(),
  })),
  deferredNeeds: z.array(z.strictObject({
    id: IdSchema, cohortId: IdSchema, categoryId: CategoryIdSchema, comparisonGroupId: IdSchema,
    units: QtySchema.positive(), budgetVnd: MoneyVndSchema, createdDay: SimulationDaySchema, expiryDay: SimulationDaySchema,
  }).refine(need => need.expiryDay >= need.createdDay, { message: 'Deferred need expires before creation' })),
  loyalty: z.array(z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('OUTLET'), cohortId: IdSchema, outletId: OutletIdSchema, affinityBps: BpsSchema }),
    z.strictObject({ kind: z.literal('BRAND'), cohortId: IdSchema, brandId: IdSchema, affinityBps: BpsSchema }),
  ])),
}).superRefine((memory, ctx) => {
  const keys = {
    pantry: memory.pantry.map(row => row.id), deferredNeeds: memory.deferredNeeds.map(row => row.id),
    futureDemandDebits: memory.futureDemandDebits.map(row => `${row.cohortId}|${row.categoryId}|${row.day}`),
    loyalty: memory.loyalty.map(row => `${row.cohortId}|${row.kind}|${row.kind === 'OUTLET' ? row.outletId : row.brandId}`),
  }
  for (const [field, values] of Object.entries(keys)) {
    if (new Set(values).size !== values.length) ctx.addIssue({ code: 'custom', message: 'Duplicate market memory row', path: [field] })
  }
})
export type MarketMemory = z.infer<typeof MarketMemorySchema>
export const CompanyScoringMetricsSchema = z.strictObject({
  netProfitVnd: SignedMoneyVndSchema, mandatoryOpexVnd: MoneyVndSchema,
  operatingCashFlowVnd: SignedMoneyVndSchema, debtServiceDueVnd: MoneyVndSchema,
})
export const ScoringCompanySchema = z.strictObject({
  companyId: CompanyIdSchema, technologyInvestmentVnd: MoneyVndSchema,
  otherAssetsVnd: MoneyVndSchema, otherLiabilitiesVnd: MoneyVndSchema, insolvent: z.boolean(),
})
export const ScoringWeekSchema = z.strictObject({
  round: RoundSchema, totalMarketSellOutVnd: MoneyVndSchema,
  companies: z.array(CompanyScoringMetricsSchema.extend({
    companyId: CompanyIdSchema, shelfValueSold: MoneyVndSchema,
    regionId: RegionIdSchema.optional(), categoryId: CategoryIdSchema.optional(),
  }).refine(row => (row.regionId === undefined) === (row.categoryId === undefined),
    { message: 'Scoring seat requires both regionId and categoryId' })).min(1).max(8),
}).superRefine((week, ctx) => {
  if (new Set(week.companies.map(row => row.companyId)).size !== week.companies.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate scoring company' })
  }
  if (week.companies.reduce((sum, row) => sum + BigInt(row.shelfValueSold), 0n) > BigInt(week.totalMarketSellOutVnd)) {
    ctx.addIssue({ code: 'custom', message: 'Company sell-out exceeds whole-map sell-out' })
  }
})
export const MatchScoringSchema = z.strictObject({
  companies: z.array(ScoringCompanySchema).min(1).max(8), weeks: z.array(ScoringWeekSchema).max(52),
})
export type CompanyScoringMetrics = z.infer<typeof CompanyScoringMetricsSchema>
export type ScoringCompany = z.infer<typeof ScoringCompanySchema>
export type ScoringWeek = z.infer<typeof ScoringWeekSchema>
export type MatchScoring = z.infer<typeof MatchScoringSchema>
export const MatchStateSchema = z.strictObject({
  matchId: MatchIdSchema, contentVersion: ContentVersionSchema,
  round: z.number().int().min(0).max(52), phase: PhaseSchema,
  phaseDeadline: EpochMsSchema.nullable(), version: VersionSchema,
  companies: z.array(CompanySchema).min(1).max(8), inventoryLots: z.array(InventoryLotSchema),
  purchaseOrders: z.array(PurchaseOrderSchema), gtOrders: z.array(GtOrderSchema),
  receivables: z.array(ReceivableSchema), payables: z.array(PayableSchema),
  ledgerBalances: z.array(LedgerBalancesSchema), publicSignals: z.array(PublicCompanySignalSchema),
  recentSales: z.array(RecentSaleSchema).default([]),
  /** V3r GT observations before checkout; retain the last stocked day when the window is empty. Engine-only. */
  outletStockHistory: OutletStockHistorySchema.optional(),
  /** Market model memory across weeks (string key → safe integer). Engine-only, never in an owner projection. */
  marketCarry: z.record(z.string().min(1).max(160), SignedMoneyVndSchema).optional(),
  /** Beta pantry packs, future consumption in standard units, one-return deferrals and loyalty; engine-only. */
  marketMemory: MarketMemorySchema.optional(),
  /** Complete scoring inputs, including whole-map local supply. Never project rivals' private financials. */
  scoring: MatchScoringSchema.optional(),
  /** Own sell-out, wholesale revenue and distinct shelf-exhaustion days. Engine-only. */
  companyHistory: z.record(CompanyIdSchema, z.array(CompanyHistoryRowSchema).max(52)).optional(),
  /** Beta slices (T202–T205, T228): absent = the system is off; engine-only, owners get only their DTOs. *State names never collide with owner DTO fields. */
  techState: TechMatchStateSchema.optional(), channelsState: MatchChannelStateSchema.optional(), riskState: RiskMatchStateSchema.optional(),
  sectorState: SectorMatchStateSchema.optional(), researchState: ResearchMatchStateSchema.optional(), financeState: MatchFinanceStateSchema.optional(),
  dmsState: DmsMatchStateSchema.optional(), erpState: ErpMatchStateSchema.optional(), hrmsState: HrmsMatchStateSchema.optional(),
}).superRefine((state, ctx) => {
  const matchCompanies = new Set(state.companies.map(company => company.id))
  for (const key of ['techState', 'channelsState', 'riskState', 'sectorState', 'researchState', 'financeState', 'dmsState', 'erpState', 'hrmsState'] as const) {
    if (state[key]?.companies.some(row => !matchCompanies.has(row.companyId))) ctx.addIssue({ code: 'custom', message: 'Beta slice company must be a match company', path: [key] })
  }
  for (const key of ['sectorState', 'researchState'] as const) {
    if (state[key] && state[key].matchId !== state.matchId) ctx.addIssue({ code: 'custom', message: 'Beta slice belongs to another match', path: [key] })
  }
  if (state.researchState && state.researchState.throughRound > state.round) ctx.addIssue({ code: 'custom', message: 'Research history cannot be ahead of the match', path: ['researchState'] })
  for (const [companyId, rows] of Object.entries(state.companyHistory ?? {})) {
    if (!state.companies.some(company => company.id === companyId)) {
      ctx.addIssue({ code: 'custom', message: 'History must belong to a match company', path: ['companyHistory', companyId] })
    }
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].round > state.round || (i > 0 && rows[i].round <= rows[i - 1].round)) {
        ctx.addIssue({ code: 'custom', message: 'History rounds must increase and not exceed the state round', path: ['companyHistory', companyId, i, 'round'] })
      }
    }
  }
  if (state.scoring) {
    const companyIds = new Set(state.companies.map(company => company.id))
    const complete = (rows: { companyId: string }[]) => rows.length === companyIds.size
      && new Set(rows.map(row => row.companyId)).size === rows.length && rows.every(row => companyIds.has(row.companyId))
    if (companyIds.size !== state.companies.length || !complete(state.scoring.companies) || state.scoring.weeks.some(week => !complete(week.companies))) {
      ctx.addIssue({ code: 'custom', message: 'Scoring requires exactly one row per match company', path: ['scoring'] })
    }
    const completedWeeks = state.phase === 'SETUP' ? 0
      : state.phase === 'REPORT' || state.phase === 'FINISHED' ? state.round : state.round - 1
    if (state.scoring.weeks.length !== completedWeeks || state.scoring.weeks.some((week, i) => week.round !== i + 1)) {
      ctx.addIssue({ code: 'custom', message: 'Scoring requires every completed week in order', path: ['scoring', 'weeks'] })
    }
  }
  if ((state.phase === 'SETUP') !== (state.round === 0)) ctx.addIssue({ code: 'custom', message: 'Only SETUP uses round zero' })
  if ((state.phase === 'PREPARE') !== (state.phaseDeadline !== null)) ctx.addIssue({ code: 'custom', message: 'Only PREPARE has a server deadline' })
})
export type MatchState = z.infer<typeof MatchStateSchema>
export type WorkforceGroup = z.infer<typeof WorkforceGroupSchema>
export type PurchaseOrder = z.infer<typeof PurchaseOrderSchema>
export type RecentSale = z.infer<typeof RecentSaleSchema>
export type GtOrder =z.infer<typeof GtOrderSchema>
export type Receivable = z.infer<typeof ReceivableSchema>
export type Payable = z.infer<typeof PayableSchema>
