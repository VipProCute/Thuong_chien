import { z } from 'zod'
import { CategoryIdSchema, ClusterIdSchema, CompanyIdSchema, IdSchema, MatchIdSchema, RegionIdSchema, SkuIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema, SignedMoneyVndSchema } from './money.ts'
import { RoundSchema } from './commands.ts'
import { ChannelKindSchema } from './channels.ts'
import { CompanyScoringMetricsSchema, PublicCompanySignalSchema } from './state.ts'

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
const ScoreBpsSchema = z.number().int().min(0).max(20_000)
export const ScorePartsSchema = z.strictObject({
  equity: ScoreBpsSchema, profit: ScoreBpsSchema, marketShare: ScoreBpsSchema, resilience: ScoreBpsSchema,
})
export const ScoreV2PartsSchema = z.strictObject({
  profitVsPar: ScoreBpsSchema, seatShare: ScoreBpsSchema, capital: ScoreBpsSchema, resilience: ScoreBpsSchema,
})
export const RankedCompanyV2Schema = z.strictObject({
  tier: z.enum(['S', 'A', 'B', 'C', 'D']), parProfitVnd: SignedMoneyVndSchema,
  profitVsParBps: ScoreBpsSchema, seatShareBps: ScoreBpsSchema, evaVnd: SignedMoneyVndSchema,
  componentsBps: ScoreV2PartsSchema, weightedPartsBps: ScoreV2PartsSchema,
})
export const TieBreakReasonSchema = z.enum(['INSOLVENCY', 'EQUITY', 'CASH_COVERAGE', 'COMPANY_ID'])
export const RankedCompanySchema = z.strictObject({
  rank: z.number().int().min(1).max(8), companyId: CompanyIdSchema, insolvent: z.boolean(),
  equityVnd: SignedMoneyVndSchema, technologyLiquidationVnd: MoneyVndSchema, cumulativeProfitVnd: SignedMoneyVndSchema,
  lastFourWeekShareBps: BpsSchema, mandatoryOpex4WeeksVnd: MoneyVndSchema,
  operatingCashFlow4WeeksVnd: SignedMoneyVndSchema, debtServiceDue4WeeksVnd: MoneyVndSchema,
  cashCoverageBps: ScoreBpsSchema, debtServiceBps: ScoreBpsSchema,
  componentsBps: ScorePartsSchema, weightedPartsBps: ScorePartsSchema, scoreBps: ScoreBpsSchema,
  /** Why this row outranks the next when score alone does not decide; last row = null. */
  tieBreakReason: TieBreakReasonSchema.nullable(),
  v2: RankedCompanyV2Schema.optional(),
}).refine(row => row.scoreBps === Object.values(row.v2?.weightedPartsBps ?? row.weightedPartsBps).reduce((sum, value) => sum + value, 0),
  { message: 'Score must equal weighted parts' })
export const FinalRankedResultSchema = z.strictObject({
  round: RoundSchema, rankings: z.array(RankedCompanySchema).min(1).max(8),
}).superRefine((result, ctx) => {
  if (new Set(result.rankings.map(row => row.companyId)).size !== result.rankings.length
    || result.rankings.some((row, i) => row.rank !== i + 1)
    || result.rankings[result.rankings.length - 1]?.tieBreakReason !== null) {
    ctx.addIssue({ code: 'custom', message: 'Rankings must have unique companies, consecutive ranks and no final tie-break' })
  }
})
export type ScoreParts = z.infer<typeof ScorePartsSchema>
export type ScoreV2Parts = z.infer<typeof ScoreV2PartsSchema>
export type RankedCompanyV2 = z.infer<typeof RankedCompanyV2Schema>
export type TieBreakReason = z.infer<typeof TieBreakReasonSchema>
export type RankedCompany = z.infer<typeof RankedCompanySchema>
export type FinalRankedResult = z.infer<typeof FinalRankedResultSchema>
export const WeeklyReportSchema = z.strictObject({
  matchId: MatchIdSchema, companyId: CompanyIdSchema, round: RoundSchema,
  kpi: z.strictObject({ cash: MoneyVndSchema, profitLastWeek: SignedMoneyVndSchema, marketShareBps: BpsSchema.nullable(), stockDays: z.number().int().min(0).max(999).nullable().optional() }),
  alerts: z.array(AlertSchema).max(3), clusterSku: z.array(ClusterSkuReportSchema),
  revenue: MoneyVndSchema, shelfValueSold: MoneyVndSchema,
  channelRevenue: z.array(z.strictObject({ channel: ChannelKindSchema, revenueVnd: MoneyVndSchema, packs: QtySchema })).optional(),
  /** Owner-only union of days any offered own shelf exhausted; identical to companyHistory.stockoutDays, not market unmet days. */
  ownStockoutDays: z.number().int().min(0).max(7).optional(),
  /** Owner GT only, after day-1 deliveries and before/after day-1 sales; absent outside Beta week 1. */
  openingGtDay1: z.strictObject({
    deliveredPacks: QtySchema, shelfBeforeSalesPacks: QtySchema, shelfAfterSalesPacks: QtySchema, demandFulfilledPacks: QtySchema,
    /** Market LOST totals in the owner's offered GT cluster/SKU scopes, never supplier-attributed lost sales. */
    marketLostDemand: z.array(z.strictObject({ clusterId: ClusterIdSchema, skuId: SkuIdSchema, lostPacks: QtySchema })),
  }).optional(),
  cashCollected: MoneyVndSchema, receivablesOpen: MoneyVndSchema, wages: MoneyVndSchema,
  competitors: z.array(PublicCompanySignalSchema).max(7),
  /** True when the week could not resolve with the player's commands and was re-run without them (server fallback E12). */
  commandsDropped: z.boolean().optional(),
  marketNews: z.array(MarketNewsSchema).default([]).optional(),
  /** Own financial metrics only; denominator includes every channel and local supply once. */
  scoring: CompanyScoringMetricsSchema.extend({ totalMarketSellOutVnd: MoneyVndSchema }).optional(),
  finalResult: FinalRankedResultSchema.optional(),
}).superRefine((report, ctx) => {
  const opening = report.openingGtDay1
  if (opening && (report.round !== 1 || opening.deliveredPacks > opening.shelfBeforeSalesPacks
    || BigInt(opening.shelfBeforeSalesPacks) !== BigInt(opening.shelfAfterSalesPacks) + BigInt(opening.demandFulfilledPacks))) {
    ctx.addIssue({ code: 'custom', message: 'Opening GT snapshot requires week 1 and conserved own shelf packs' })
  }
  if (report.scoring && (report.scoring.netProfitVnd !== report.kpi.profitLastWeek || report.shelfValueSold > report.scoring.totalMarketSellOutVnd)) {
    ctx.addIssue({ code: 'custom', message: 'Scoring metrics must agree with report profit and sell-out' })
  }
  if (report.finalResult && (report.finalResult.round !== report.round || !report.finalResult.rankings.some(row => row.companyId === report.companyId))) {
    ctx.addIssue({ code: 'custom', message: 'Final result must match report round and include its owner' })
  }
})
export type WeeklyReport = z.infer<typeof WeeklyReportSchema>
export type Alert = z.infer<typeof AlertSchema>
export type ClusterSkuReport = z.infer<typeof ClusterSkuReportSchema>
