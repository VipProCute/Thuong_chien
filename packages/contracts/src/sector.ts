import { z } from 'zod'
import { CategoryIdSchema, CompanyIdSchema, IdSchema, MatchIdSchema, RegionIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema, SignedMoneyVndSchema } from './money.ts'

const DaySchema = z.number().int().min(0).max(10_000)
const CompletedRoundSchema = z.number().int().min(0).max(52)
const HistoryRoundSchema = CompletedRoundSchema.min(1)
const SwitchKindSchema = z.enum(['NEAR', 'FAR'])
const HistoryWindowSchema = z.union([z.literal(4), z.literal(12), z.literal(52)])

export const CostsSchema = z.strictObject({
  refitVnd: MoneyVndSchema,
  storageVnd: MoneyVndSchema,
  openingStockVnd: MoneyVndSchema,
  twoWeekOperatingVnd: MoneyVndSchema,
})
export const RoundQuoteSchema = CostsSchema.extend({
  companyId: IdSchema, targetCategoryId: CategoryIdSchema, day: DaySchema,
  regionalFitBps: BpsSchema, returnRetentionBps: BpsSchema,
  paybackWeeks: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
})
export const SectorSetupSchema = z.strictObject({
  initialRecognitionBps: BpsSchema,
  quotes: z.array(RoundQuoteSchema.omit({ companyId: true, day: true }).extend({ regionId: RegionIdSchema })),
})

export const SectorProfileSchema = z.strictObject({
  categoryId: CategoryIdSchema,
  storageGroupId: IdSchema,
  outletNetworkId: IdSchema,
  primaryBuyerGroupId: IdSchema,
})
export const SectorSwitchRuleSchema = z.strictObject({
  kind: SwitchKindSchema,
  feeVnd: MoneyVndSchema,
  preparationDays: z.union([z.literal(7), z.literal(14)]),
  recognitionTransferCapBps: BpsSchema,
}).superRefine((rule, ctx) => {
  const near = rule.kind === 'NEAR'
  if (rule.preparationDays !== (near ? 7 : 14) || rule.recognitionTransferCapBps !== (near ? 5000 : 1500)) {
    ctx.addIssue({ code: 'custom', message: 'Switch timing and recognition cap must match near/far rules' })
  }
})
export const SectorContentSchema = z.strictObject({
  profiles: z.array(SectorProfileSchema).min(1).max(20),
  rules: z.array(SectorSwitchRuleSchema).length(2),
  cooldownDays: z.literal(14),
}).superRefine((content, ctx) => {
  if (new Set(content.profiles.map(profile => profile.categoryId)).size !== content.profiles.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate sector profile' })
  }
  if (new Set(content.rules.map(rule => rule.kind)).size !== 2) {
    ctx.addIssue({ code: 'custom', message: 'Exactly one near and one far rule are required' })
  }
})
export const ResearchContentSchema = z.strictObject({
  historyWeeksByStar: z.tuple([z.literal(4), z.literal(12), z.literal(52)]),
  forecastMinHistoryWeeks: z.literal(4),
})

export const SectorRecognitionSchema = z.strictObject({
  categoryId: CategoryIdSchema,
  recognitionBps: BpsSchema,
  lastActiveDay: DaySchema,
  evaluatedDay: DaySchema,
}).refine(row => row.lastActiveDay <= row.evaluatedDay, { message: 'Recognition cannot be evaluated before last activity' })
export const SectorSwitchProjectSchema = z.strictObject({
  id: IdSchema,
  fromCategoryId: CategoryIdSchema,
  toCategoryId: CategoryIdSchema,
  kind: SwitchKindSchema,
  committedDay: DaySchema,
  readyDay: DaySchema,
  chargedFeeVnd: MoneyVndSchema,
  initialRecognitionBps: BpsSchema,
}).superRefine((project, ctx) => {
  if (project.fromCategoryId === project.toCategoryId) ctx.addIssue({ code: 'custom', message: 'Switch requires a different sector' })
  if (project.readyDay !== project.committedDay + (project.kind === 'NEAR' ? 7 : 14)) {
    ctx.addIssue({ code: 'custom', message: 'Ready day must include the preparation period' })
  }
})
export const CompanySectorStateSchema = z.strictObject({
  companyId: CompanyIdSchema,
  currentCategoryId: CategoryIdSchema,
  activeProject: SectorSwitchProjectSchema.nullable(),
  lastCompletedDay: DaySchema.nullable(),
  recognition: z.array(SectorRecognitionSchema).min(1).max(20),
}).superRefine((state, ctx) => {
  const categories = new Set(state.recognition.map(row => row.categoryId))
  if (categories.size !== state.recognition.length || !categories.has(state.currentCategoryId)) {
    ctx.addIssue({ code: 'custom', message: 'Recognition must be unique and include the current sector' })
  }
  if (state.activeProject !== null) {
    if (state.activeProject.fromCategoryId !== state.currentCategoryId) {
      ctx.addIssue({ code: 'custom', message: 'Current sector remains the source until completion' })
    }
    if (state.lastCompletedDay !== null && state.activeProject.committedDay < state.lastCompletedDay + 14) {
      ctx.addIssue({ code: 'custom', message: 'Switch started during the 14-day cooldown' })
    }
  }
})
export const SectorMatchStateSchema = z.strictObject({
  matchId: MatchIdSchema,
  day: DaySchema,
  companies: z.array(CompanySectorStateSchema).min(1).max(8),
}).superRefine((state, ctx) => {
  if (new Set(state.companies.map(company => company.companyId)).size !== state.companies.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate sector-state company' })
  }
  for (const company of state.companies) {
    if ((company.activeProject?.committedDay ?? 0) > state.day || (company.lastCompletedDay ?? 0) > state.day
      || company.recognition.some(row => row.evaluatedDay > state.day)) {
      ctx.addIssue({ code: 'custom', message: 'Sector state contains future activity' })
    }
  }
})

export const SwitchSectorCommandSchema = z.strictObject({
  type: z.literal('SWITCH_SECTOR'),
  targetCategoryId: CategoryIdSchema,
})
export const SectorCommandSchemas = [SwitchSectorCommandSchema] as const

export const SectorSwitchQuoteSchema = z.strictObject({
  fromCategoryId: CategoryIdSchema,
  toCategoryId: CategoryIdSchema,
  kind: SwitchKindSchema,
  switchFeeVnd: MoneyVndSchema,
  refitVnd: MoneyVndSchema,
  storageVnd: MoneyVndSchema,
  openingStockVnd: MoneyVndSchema,
  twoWeekOperatingVnd: MoneyVndSchema,
  twoWeekCashRequiredVnd: MoneyVndSchema,
  readyDay: DaySchema,
  blockers: z.array(z.enum(['PROJECT_IN_PROGRESS', 'COOLDOWN', 'INSUFFICIENT_CASH'])).max(3),
}).superRefine((quote, ctx) => {
  const total = BigInt(quote.switchFeeVnd) + BigInt(quote.refitVnd) + BigInt(quote.storageVnd)
    + BigInt(quote.openingStockVnd) + BigInt(quote.twoWeekOperatingVnd)
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total !== BigInt(quote.twoWeekCashRequiredVnd)) {
    ctx.addIssue({ code: 'custom', message: 'Quote total mismatch or overflow' })
  }
  if (quote.fromCategoryId === quote.toCategoryId) ctx.addIssue({ code: 'custom', message: 'Quote requires a different sector' })
  if (new Set(quote.blockers).size !== quote.blockers.length) ctx.addIssue({ code: 'custom', message: 'Duplicate quote blocker' })
})
export const SectorOwnerViewSchema = z.strictObject({
  matchId: MatchIdSchema,
  companyId: CompanyIdSchema,
  day: DaySchema,
  sector: CompanySectorStateSchema,
  quotes: z.array(SectorSwitchQuoteSchema).max(19),
}).superRefine((view, ctx) => {
  const state = SectorMatchStateSchema.safeParse({ matchId: view.matchId, day: view.day, companies: [view.sector] })
  if (!state.success || view.sector.companyId !== view.companyId) {
    ctx.addIssue({ code: 'custom', message: 'Owner sector state must be current and belong to the owner' })
  }
  if (new Set(view.quotes.map(quote => quote.toCategoryId)).size !== view.quotes.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate quote target' })
  }
  for (const quote of view.quotes) {
    if (quote.fromCategoryId !== view.sector.currentCategoryId
      || quote.readyDay !== view.day + (quote.kind === 'NEAR' ? 7 : 14)
      || (view.sector.activeProject !== null && !quote.blockers.includes('PROJECT_IN_PROGRESS'))
      || (view.sector.lastCompletedDay !== null && view.day < view.sector.lastCompletedDay + 14 && !quote.blockers.includes('COOLDOWN'))) {
      ctx.addIssue({ code: 'custom', message: 'Quote must reflect current source, timing and switch restrictions' })
    }
  }
})

export const ResearchSectorSalesSchema = z.strictObject({
  categoryId: CategoryIdSchema,
  packsSold: QtySchema,
  revenueVnd: MoneyVndSchema,
  contributionVnd: SignedMoneyVndSchema,
})
export const ResearchHistoryRowSchema = z.strictObject({
  companyId: CompanyIdSchema,
  round: HistoryRoundSchema,
  sectors: z.array(ResearchSectorSalesSchema).max(20),
  cashVnd: MoneyVndSchema,
  inventoryCostVnd: MoneyVndSchema,
  receivablesVnd: MoneyVndSchema,
  payablesVnd: MoneyVndSchema,
  wagesVnd: MoneyVndSchema,
  profitVnd: SignedMoneyVndSchema,
}).superRefine((row, ctx) => {
  if (new Set(row.sectors.map(sector => sector.categoryId)).size !== row.sectors.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate research sector' })
  }
  for (const field of ['packsSold', 'revenueVnd', 'contributionVnd'] as const) {
    const total = row.sectors.reduce((sum, sector) => sum + BigInt(sector[field]), 0n)
    if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) {
      ctx.addIssue({ code: 'custom', message: `Research ${field} total overflow` })
    }
  }
})
export const CompanyResearchStateSchema = z.strictObject({
  companyId: CompanyIdSchema,
  throughRound: CompletedRoundSchema,
  history: z.array(ResearchHistoryRowSchema).max(52),
  latestFreeRow: ResearchHistoryRowSchema.optional(),
}).superRefine((state, ctx) => {
  if (state.latestFreeRow && (state.latestFreeRow.companyId !== state.companyId || state.latestFreeRow.round !== state.throughRound)) {
    ctx.addIssue({ code: 'custom', message: 'Free row must be owned and from the latest resolved round', path: ['latestFreeRow'] })
  }
  for (let i = 0; i < state.history.length; i++) {
    const row = state.history[i]
    if (row.companyId !== state.companyId || row.round > state.throughRound
      || (i > 0 && row.round <= state.history[i - 1].round)) {
      ctx.addIssue({ code: 'custom', message: 'History must be owned, increasing, unique and already resolved', path: ['history', i] })
    }
  }
})
export const ResearchMatchStateSchema = z.strictObject({
  matchId: MatchIdSchema,
  throughRound: CompletedRoundSchema,
  companies: z.array(CompanyResearchStateSchema).min(1).max(8),
}).superRefine((state, ctx) => {
  if (new Set(state.companies.map(company => company.companyId)).size !== state.companies.length
    || state.companies.some(company => company.throughRound !== state.throughRound)) {
    ctx.addIssue({ code: 'custom', message: 'Research companies must be unique and use the resolved match round' })
  }
})
export const ResearchOwnerViewSchema = z.strictObject({
  matchId: MatchIdSchema,
  companyId: CompanyIdSchema,
  throughRound: CompletedRoundSchema,
  /** 1 = the free previous-week view without DWH (decisions.md). */
  windowWeeks: z.union([z.literal(0), z.literal(1), HistoryWindowSchema]),
  history: z.array(ResearchHistoryRowSchema).max(52),
}).superRefine((view, ctx) => {
  const history = CompanyResearchStateSchema.safeParse({ companyId: view.companyId, throughRound: view.throughRound, history: view.history })
  if (!history.success || view.history.length > view.windowWeeks
    || view.history.some(row => row.round <= view.throughRound - view.windowWeeks)) {
    ctx.addIssue({ code: 'custom', message: 'Owner history exceeds the active DWH window or contains foreign/future rows' })
  }
})

export type SectorProfile = z.infer<typeof SectorProfileSchema>
export type SectorSwitchRule = z.infer<typeof SectorSwitchRuleSchema>
export type SectorContent = z.infer<typeof SectorContentSchema>
export type ResearchContent = z.infer<typeof ResearchContentSchema>
export type SectorRecognition = z.infer<typeof SectorRecognitionSchema>
export type SectorSwitchProject = z.infer<typeof SectorSwitchProjectSchema>
export type CompanySectorState = z.infer<typeof CompanySectorStateSchema>
export type SectorMatchState = z.infer<typeof SectorMatchStateSchema>
export type SwitchSectorCommand = z.infer<typeof SwitchSectorCommandSchema>
export type SectorSwitchQuote = z.infer<typeof SectorSwitchQuoteSchema>
export type SectorOwnerView = z.infer<typeof SectorOwnerViewSchema>
export type ResearchSectorSales = z.infer<typeof ResearchSectorSalesSchema>
export type ResearchHistoryRow = z.infer<typeof ResearchHistoryRowSchema>
export type CompanyResearchState = z.infer<typeof CompanyResearchStateSchema>
export type ResearchMatchState = z.infer<typeof ResearchMatchStateSchema>
export type ResearchOwnerView = z.infer<typeof ResearchOwnerViewSchema>
