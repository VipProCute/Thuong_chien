import { z } from 'zod'
import { ClusterIdSchema, CompanyIdSchema, MatchIdSchema, SkuIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema, SignedMoneyVndSchema } from './money.ts'
import { RoundSchema } from './commands.ts'
import { PublicCompanySignalSchema } from './state.ts'

export const AlertKindSchema = z.enum(['STOCKOUT', 'LOW_STOCK', 'DELIVERY_LIMIT', 'RECEIVABLE_DUE', 'CASH_SHORTFALL', 'CAPACITY', 'EXPIRY'])
export const AlertSchema = z.strictObject({
  clusterId: ClusterIdSchema, skuId: SkuIdSchema, kind: AlertKindSchema, message: z.string().min(1).max(240),
})
export const ClusterSkuReportSchema = z.strictObject({
  clusterId: ClusterIdSchema, skuId: SkuIdSchema,
  delivered: QtySchema, shelfSold: QtySchema, warehouseStock: QtySchema, shelfStock: QtySchema,
  stockoutDays: z.number().int().min(0).max(7),
  /** Share of this cluster × SKU's consumer demand that any seller (incl. local supply) served; null = no demand. */
  demandServedBps: BpsSchema.nullable().optional(),
})
export const WeeklyReportSchema = z.strictObject({
  matchId: MatchIdSchema, companyId: CompanyIdSchema, round: RoundSchema,
  kpi: z.strictObject({ cash: MoneyVndSchema, profitLastWeek: SignedMoneyVndSchema, marketShareBps: BpsSchema.nullable() }),
  alerts: z.array(AlertSchema).max(3), clusterSku: z.array(ClusterSkuReportSchema),
  revenue: MoneyVndSchema, shelfValueSold: MoneyVndSchema,
  cashCollected: MoneyVndSchema, receivablesOpen: MoneyVndSchema, wages: MoneyVndSchema,
  competitors: z.array(PublicCompanySignalSchema).max(3),
  /** True when the week could not resolve with the player's commands and was re-run without them (server fallback E12). */
  commandsDropped: z.boolean().optional(),
})
export type WeeklyReport = z.infer<typeof WeeklyReportSchema>
export type Alert = z.infer<typeof AlertSchema>
export type ClusterSkuReport = z.infer<typeof ClusterSkuReportSchema>
