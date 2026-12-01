import { z } from 'zod'
import { CategoryIdSchema, ClusterIdSchema, CompanyIdSchema, IdSchema, LotIdSchema, MatchIdSchema, OutletIdSchema, RegionIdSchema, RoleSchema, SkuIdSchema, SupplierIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema, SignedMoneyVndSchema } from './money.ts'
import { CommandSchema, MAX_COMMAND_MONEY_VND, MAX_COMMAND_QTY, PriceIndexBpsSchema, RoundSchema, VersionSchema } from './commands.ts'
import { ContentVersionSchema, WeekOfYearSchema } from './content.ts'
import { AccountSchema } from './ledger.ts'

export const SeedSchema = z.number().int().min(0).max(0xffff_ffff)
export const EventsModeSchema = z.enum(['off', 'on'])
export const CapacityRuleSchema = z.enum(['company-order', 'neutral'])
export const PriceMathSchema = z.enum(['float', 'integer'])
export const StateRulesSchema = z.enum(['v2'])
export const MatchConfigSchema = z.strictObject({
  matchId: MatchIdSchema, seed: SeedSchema, contentVersion: ContentVersionSchema,
  weeks: z.literal(12).default(12), prepareSeconds: z.literal(30).default(30), mode: z.enum(['STANDARD_PVE', 'PVP']),
  // Missing = 'logit-v1' forever (old saves); new matches write the id explicitly when the default model changes.
  marketModel: IdSchema.optional(),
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
  profile: z.enum(['PLAYER', 'COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER']),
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
export const ReceivableSchema =z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, outletId: OutletIdSchema, invoiceId: IdSchema,
  amountVnd: MoneyVndSchema, outstandingVnd: MoneyVndSchema, dueDay: SimulationDaySchema,
}).refine(value => value.outstandingVnd <= value.amountVnd, { message: 'Outstanding exceeds invoice' })
export const PayableSchema = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, supplierId: SupplierIdSchema, purchaseOrderId: IdSchema,
  amountVnd: MoneyVndSchema, outstandingVnd: MoneyVndSchema, dueDay: SimulationDaySchema,
}).refine(value => value.outstandingVnd <= value.amountVnd, { message: 'Outstanding exceeds invoice' })
export const LedgerBalancesSchema = z.strictObject({
  companyId: CompanyIdSchema,
  balances: z.record(AccountSchema, SignedMoneyVndSchema),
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
export const MatchStateSchema = z.strictObject({
  matchId: MatchIdSchema, contentVersion: ContentVersionSchema,
  round: z.number().int().min(0).max(12), phase: PhaseSchema,
  phaseDeadline: EpochMsSchema.nullable(), version: VersionSchema,
  companies: z.array(CompanySchema).min(1).max(8), inventoryLots: z.array(InventoryLotSchema),
  purchaseOrders: z.array(PurchaseOrderSchema), gtOrders: z.array(GtOrderSchema),
  receivables: z.array(ReceivableSchema), payables: z.array(PayableSchema),
  ledgerBalances: z.array(LedgerBalancesSchema), publicSignals: z.array(PublicCompanySignalSchema),
  recentSales: z.array(RecentSaleSchema).default([]),
  /** Market model memory across weeks (string key → safe integer). Engine-only, never in an owner projection. */
  marketCarry: z.record(z.string().min(1).max(160), SignedMoneyVndSchema).optional(),
  /** Own sell-out, wholesale revenue and distinct shelf-exhaustion days. Engine-only. */
  companyHistory: z.record(CompanyIdSchema, z.array(CompanyHistoryRowSchema).max(12)).optional(),
}).superRefine((state, ctx) => {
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
