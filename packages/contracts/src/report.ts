import { z } from 'zod'
import { CategoryIdSchema, ClusterIdSchema, CompanyIdSchema, IdSchema, MatchIdSchema, RegionIdSchema, SkuIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema, SignedMoneyVndSchema } from './money.ts'
import { RoundSchema } from './commands.ts'
import { PublicCompanySignalSchema } from './state.ts'

export const MarketNewsSchema = z.strictObject({
  kind: z.enum(['SEASON', 'EVENT', 'WARNING']), id: IdSchema,
  name: z.string().min(1).max(120), text: z.string().min(1).max(240),
  regionIds: z.array(RegionIdSchema), categoryIds: z.array(CategoryIdSchema), weeksLeft: QtySchema,
  /** Sign of the item's demand and budget effects (public: a player reads it in the text). */
  demandDirection: z.enum(['UP', 'DOWN', 'MIXED']).optional(),
})
export type MarketNews = z.infer<typeof MarketNewsSchema>
export const AlertKindSchema = z.enum(['STOCKOUT', 'LOW_STOCK', 'DELIVERY_LIMIT', 'RECEIVABLE_DUE', 'CASH_SHORTFALL', 'CAPACITY', 'EXPIRY', 'MARKET_EVENT'])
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
  kpi: z.strictObject({ cash: MoneyVndSchema, profitLastWeek: SignedMoneyVndSchema, marketShareBps: BpsSchema.nullable(), stockDays: z.number().int().min(0).max(999).nullable().optional() }),
  alerts: z.array(AlertSchema).max(3), clusterSku: z.array(ClusterSkuReportSchema),
  revenue: MoneyVndSchema, shelfValueSold: MoneyVndSchema,
  cashCollected: MoneyVndSchema, receivablesOpen: MoneyVndSchema, wages: MoneyVndSchema,
  competitors: z.array(PublicCompanySignalSchema).max(7),
  /** True when the week could not resolve with the player's commands and was re-run without them (server fallback E12). */
  commandsDropped: z.boolean().optional(),
  marketNews: z.array(MarketNewsSchema).default([]).optional(),
})
export type WeeklyReport = z.infer<typeof WeeklyReportSchema>
export type Alert = z.infer<typeof AlertSchema>
export type ClusterSkuReport = z.infer<typeof ClusterSkuReportSchema>
