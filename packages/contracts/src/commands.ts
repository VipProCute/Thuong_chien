import { z } from 'zod'
import { ClusterIdSchema, IdSchema, RegionIdSchema, RoleSchema, SkuIdSchema, SupplierIdSchema } from './ids.ts'
import { MoneyVndSchema, QtySchema } from './money.ts'
import { TechCommandSchemas } from './tech.ts'
import { ChannelCommandSchemas } from './channels.ts'
import { RiskCommandSchemas } from './risk.ts'
import { SectorCommandSchemas } from './sector.ts'
import { FinanceCommandSchemas } from './finance.ts'
import { DmsCommandSchemas, ErpCommandSchemas, HrmsCommandSchemas } from './operations.ts'

export const MAX_COMMAND_MONEY_VND = 1_000_000_000_000
export const MAX_COMMAND_QTY = 1_000_000
export const MAX_COMMAND_HEADCOUNT = 10_000
const CommandMoneySchema = MoneyVndSchema.max(MAX_COMMAND_MONEY_VND)
const CommandQtySchema = QtySchema.max(MAX_COMMAND_QTY)
const HeadcountSchema = QtySchema.max(MAX_COMMAND_HEADCOUNT).positive()
export const PriceIndexBpsSchema = z.number().int().min(9500).max(11000)

export const CommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('SET_PRICE'), skuId: SkuIdSchema, priceVnd: CommandMoneySchema }),
  z.strictObject({ type: z.literal('SET_GT_DELIVERY_LIMIT'), clusterId: ClusterIdSchema, skuId: SkuIdSchema, maxPacksPerDay: CommandQtySchema }),
  z.strictObject({ type: z.literal('PLACE_PO'), supplierId: SupplierIdSchema, skuId: SkuIdSchema, qty: CommandQtySchema.positive() }),
  z.strictObject({ type: z.literal('SET_REPLENISHMENT'), skuId: SkuIdSchema, minQty: CommandQtySchema, targetQty: CommandQtySchema, maxSpendVnd: CommandMoneySchema })
    .refine(value => value.minQty <= value.targetQty, { message: 'minQty must not exceed targetQty', path: ['targetQty'] }),
  z.strictObject({ type: z.literal('EXPAND_OUTLETS'), regionId: RegionIdSchema, budgetVnd: CommandMoneySchema }),
  z.strictObject({ type: z.literal('HIRE'), role: RoleSchema, count: HeadcountSchema, regionId: RegionIdSchema.optional() }),
  z.strictObject({ type: z.literal('LAYOFF'), role: RoleSchema, count: HeadcountSchema, regionId: RegionIdSchema.optional() }),
  z.strictObject({ type: z.literal('SET_WAGE'), role: RoleSchema, weeklyVnd: CommandMoneySchema, regionId: RegionIdSchema.optional() }),
  z.strictObject({ type: z.literal('SET_PRICE_INDEX'), indexBps: PriceIndexBpsSchema }),
  // Beta commands append after the legacy nine so option indexes stay stable; the engine gates them by entitlement.
  ...TechCommandSchemas, ...ChannelCommandSchemas, ...RiskCommandSchemas, ...SectorCommandSchemas, ...FinanceCommandSchemas,
  ...DmsCommandSchemas, ...HrmsCommandSchemas, ...ErpCommandSchemas,
])

export const DmsCommandSchema = z.discriminatedUnion('type', [CommandSchema.options[0], CommandSchema.options[4], ...DmsCommandSchemas])
export const HrmsCommandSchema = z.discriminatedUnion('type', [CommandSchema.options[5], CommandSchema.options[6], CommandSchema.options[7], ...HrmsCommandSchemas])
export const ErpCommandSchema = z.discriminatedUnion('type', [CommandSchema.options[2], CommandSchema.options[3], ...FinanceCommandSchemas, ...ErpCommandSchemas])
export type DmsCommand = z.infer<typeof DmsCommandSchema>
export type HrmsCommand = z.infer<typeof HrmsCommandSchema>
export type ErpCommand = z.infer<typeof ErpCommandSchema>

export const RoundSchema = z.number().int().min(1).max(52)
export const VersionSchema = QtySchema
export const DraftSchema = z.strictObject({
  round: RoundSchema,
  expectedVersion: VersionSchema,
  idempotencyKey: IdSchema,
  commands: z.array(CommandSchema).max(50),
})
export type Command = z.infer<typeof CommandSchema>
export type Draft = z.infer<typeof DraftSchema>
