// Tester plan simulator (dev tool): a business plan in, many seeded headless matches out.
// Coordinator-owned seam shared by the harness (runPlan), the dev server route and the web tester panel.
import { z } from 'zod'
import { CategoryIdSchema, CompanyIdSchema, IdSchema, RegionIdSchema } from './ids.ts'
import { ContentVersionSchema, WeekOfYearSchema } from './content.ts'
import { EventsModeSchema } from './state.ts'

export const PlanRequestSchema = z.strictObject({
  contentVersion: ContentVersionSchema,
  regionId: RegionIdSchema,
  categoryId: CategoryIdSchema,
  /** Generic price index, same bounds as SET_PRICE_INDEX. */
  priceIndexBps: z.number().int().min(9500).max(11000).default(10000),
  /** Player orders every SKU of its category up to this many days of cover each week. 0 = never orders. */
  coverDays: z.number().int().min(0).max(28).default(10),
  /** Delivery limit per cluster × SKU per day; null = take what outlets request. */
  deliveryLimitPerDay: z.number().int().min(0).max(1_000_000).nullable().default(null),
  /** Extra headcount hired in week 1. */
  hire: z.strictObject({
    sales: z.number().int().min(0).max(20).default(0),
    warehouse: z.number().int().min(0).max(20).default(0),
    admin: z.number().int().min(0).max(20).default(0),
  }).default({ sales: 0, warehouse: 0, admin: 0 }),
  firstSeed: z.number().int().min(0).max(0xffff_ffff).default(1),
  /** Server route caps this lower to bound CPU time. */
  seeds: z.number().int().min(1).max(1000).default(50),
  weeks: z.number().int().min(1).max(52).default(12),
  events: EventsModeSchema.default('off').optional(),
  startWeekOfYear: WeekOfYearSchema.optional(),
  /** Dev/tester override; the plan runner validates that the event exists in its content. */
  forceEventId: IdSchema.optional(),
})
export type PlanRequest = z.infer<typeof PlanRequestSchema>

/** p10 / median / p90 across seeds, integers (VND, bps or counts). */
export const PlanStatSchema = z.strictObject({ p10: z.number().int(), median: z.number().int(), p90: z.number().int() })
export type PlanStat = z.infer<typeof PlanStatSchema>

export const PlanWeekSchema = z.strictObject({
  week: z.number().int().min(1).max(52),
  profit: PlanStatSchema, cash: PlanStatSchema, revenue: PlanStatSchema,
  shareBps: PlanStatSchema, alerts: PlanStatSchema, stockoutDays: PlanStatSchema,
  /** Median share of each NPC (public signal), keyed by company id. */
  npcShareBps: z.record(CompanyIdSchema, z.number().int()),
})
export type PlanWeek = z.infer<typeof PlanWeekSchema>

export const PlanResultSchema = z.strictObject({
  request: PlanRequestSchema,
  weeks: z.array(PlanWeekSchema),
  summary: z.strictObject({
    totalProfit: PlanStatSchema,
    finalCash: PlanStatSchema,
    /** Seeds that ended any week with cash 0 and unpaid wages. */
    cashCrisisSeeds: z.number().int().min(0),
    invariantViolations: z.number().int().min(0),
    bestSeed: z.number().int(), worstSeed: z.number().int(),
  }),
  elapsedMs: z.number().int().min(0),
})
export type PlanResult = z.infer<typeof PlanResultSchema>
