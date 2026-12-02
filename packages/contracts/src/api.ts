import { z } from 'zod'
import { CategoryIdSchema, IdSchema, MatchIdSchema, RegionIdSchema } from './ids.ts'
import { CommandSchema, DraftSchema, RoundSchema, VersionSchema } from './commands.ts'
import { ContentSchema, ContentVersionSchema, WeekOfYearSchema } from './content.ts'
import { CompanySchema, EpochMsSchema, GtOrderSchema, InventoryLotSchema, LedgerBalancesSchema, MatchStateSchema, MatchWeeksSchema, PayableSchema, PublicCompanySignalSchema, PurchaseOrderSchema, ReceivableSchema } from './state.ts'
import { FinalRankedResultSchema, MarketNewsSchema, WeeklyReportSchema } from './report.ts'
import { TechOwnerProjectionSchema } from './tech.ts'
import { OwnerChannelStateSchema } from './channels.ts'
import { RiskOwnerProjectionSchema } from './risk.ts'
import { ResearchOwnerViewSchema, SectorOwnerViewSchema } from './sector.ts'
import { CompanyFinanceStateSchema } from './finance.ts'
import { DmsStateSchema, ErpStateSchema, HrmsStateSchema } from './operations.ts'

export const EmailSchema = z.string().trim().toLowerCase().max(254).email()
export const AuthRequestSchema = z.strictObject({ email: EmailSchema })
export const AuthConfirmRequestSchema = z.strictObject({ token: z.string().length(43).regex(/^[A-Za-z0-9_-]{43}$/) })
export const AccountViewSchema = z.strictObject({ email: EmailSchema })
export const MeResponseSchema = z.strictObject({ account: AccountViewSchema })
export const LoginResultSchema = z.enum(['ok', 'expired', 'used', 'invalid'])
export type AuthRequest = z.infer<typeof AuthRequestSchema>
export type AccountView = z.infer<typeof AccountViewSchema>
export type MeResponse = z.infer<typeof MeResponseSchema>
export type LoginResult = z.infer<typeof LoginResultSchema>

export const InviteCodeSchema = z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/)
export const DisplayNameSchema = z.string().trim().min(1).max(40)
export const RoomStatusSchema = z.enum(['LOBBY', 'SETUP', 'ACTIVE', 'FINISHED'])
export const MyMatchSchema = z.strictObject({
  matchId: MatchIdSchema, mode: z.enum(['STANDARD_PVE', 'PVP']), phase: MatchStateSchema.shape.phase,
  round: MatchStateSchema.shape.round, roomStatus: RoomStatusSchema.optional(), updatedAt: EpochMsSchema,
})
export const MyMatchesResponseSchema = z.strictObject({ matches: z.array(MyMatchSchema).max(20) })
export type MyMatch = z.infer<typeof MyMatchSchema>
export type MyMatchesResponse = z.infer<typeof MyMatchesResponseSchema>
export const RoomSeatViewSchema = z.strictObject({ name: DisplayNameSchema, ready: z.boolean(), connected: z.boolean(), you: z.boolean() })
export const RoomViewSchema = z.strictObject({
  matchId: MatchIdSchema, status: RoomStatusSchema, isHost: z.boolean(), seats: z.array(RoomSeatViewSchema).min(1).max(8),
  inviteCode: InviteCodeSchema.optional(), reportDeadline: EpochMsSchema.optional(),
  yourPick: z.strictObject({ regionId: RegionIdSchema, categoryId: CategoryIdSchema }).optional(),
  weeks: MatchWeeksSchema.optional(),
}).superRefine((room, ctx) => {
  if (room.seats.filter(seat => seat.you).length !== 1) ctx.addIssue({ code: 'custom', message: 'Exactly one seat must be yours', path: ['seats'] })
  if (room.inviteCode !== undefined && !room.isHost) ctx.addIssue({ code: 'custom', message: 'Only the host may see the invite code', path: ['inviteCode'] })
})
export const CreateRoomRequestSchema = z.strictObject({ contentVersion: ContentVersionSchema, displayName: DisplayNameSchema, weeks: MatchWeeksSchema.optional() })
export const JoinRoomRequestSchema = z.strictObject({ inviteCode: InviteCodeSchema, displayName: DisplayNameSchema })
export const RoomResponseSchema = z.strictObject({ room: RoomViewSchema })
export const ReportAckRequestSchema = z.strictObject({ round: RoundSchema })
export type InviteCode = z.infer<typeof InviteCodeSchema>
export type DisplayName = z.infer<typeof DisplayNameSchema>
export type RoomStatus = z.infer<typeof RoomStatusSchema>
export type RoomSeatView = z.infer<typeof RoomSeatViewSchema>
export type RoomView = z.infer<typeof RoomViewSchema>
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>
export type JoinRoomRequest = z.infer<typeof JoinRoomRequestSchema>
export type RoomResponse = z.infer<typeof RoomResponseSchema>
export type ReportAckRequest = z.infer<typeof ReportAckRequestSchema>

// This is an owner projection, never the engine's all-company snapshot or secret MatchConfig.
export const OwnerMatchStateSchema = z.strictObject({
  matchId: MatchStateSchema.shape.matchId, contentVersion: MatchStateSchema.shape.contentVersion,
  round: MatchStateSchema.shape.round, phase: MatchStateSchema.shape.phase,
  phaseDeadline: MatchStateSchema.shape.phaseDeadline, version: MatchStateSchema.shape.version,
  company: CompanySchema, competitors: z.array(PublicCompanySignalSchema).max(7),
  room: RoomViewSchema.optional(),
  inventoryLots: z.array(InventoryLotSchema), purchaseOrders: z.array(PurchaseOrderSchema),
  gtOrders: z.array(GtOrderSchema), receivables: z.array(ReceivableSchema), payables: z.array(PayableSchema),
  ledgerBalances: LedgerBalancesSchema,
  marketNews: z.array(MarketNewsSchema).max(8).optional(),
  /** Week of the year of round 1 (public calendar; seasons are public content). */
  startWeekOfYear: WeekOfYearSchema.optional(),
  /** Public duration; absent in legacy owner responses. */
  weeks: MatchWeeksSchema.optional(),
  finalResult: FinalRankedResultSchema.optional(),
  /** Beta owner DTOs only (never the engine's match-wide slices); absent = system off or legacy response. */
  tech: TechOwnerProjectionSchema.optional(), channels: OwnerChannelStateSchema.optional(), risk: RiskOwnerProjectionSchema.optional(),
  sector: SectorOwnerViewSchema.optional(), research: ResearchOwnerViewSchema.optional(), finance: CompanyFinanceStateSchema.optional(),
  /** Own advanced-operations rows (0.11.2); absent = no advanced state yet or legacy response. */
  dms: DmsStateSchema.optional(), erp: ErpStateSchema.optional(), hrms: HrmsStateSchema.optional(),
}).superRefine((state, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  const companyId = state.company.id
  for (const key of ['purchaseOrders', 'gtOrders', 'receivables', 'payables'] as const) {
    if (state[key].some(row => row.companyId !== companyId)) fail('Foreign company private records')
  }
  if (state.ledgerBalances.companyId !== companyId) fail('Foreign company balances')
  for (const owner of [state.tech?.company, state.channels, state.risk, state.sector, state.research, state.finance, state.dms, state.erp, state.hrms]) {
    if (owner && owner.companyId !== companyId) fail('Foreign company Beta state')
  }
  if ((state.sector && state.sector.matchId !== state.matchId) || (state.research && state.research.matchId !== state.matchId)) fail('Beta view belongs to another match')
  if (state.risk && state.weeks !== undefined && state.risk.matchWeeks !== state.weeks) fail('Risk view duration disagrees with the match')
  for (const lot of state.inventoryLots) {
    const own = lot.owner.kind === 'COMPANY' ? lot.owner.companyId === companyId : lot.supplierCompanyId === companyId
    if (!own) fail('Foreign company inventory')
  }
  if (state.competitors.some(signal => signal.companyId === companyId)) fail('Owner cannot be a competitor')
  if (state.weeks !== undefined && state.round > state.weeks) fail('Round exceeds match duration')
  if (state.finalResult && (state.phase !== 'FINISHED' || state.finalResult.round !== state.round
    || (state.weeks !== undefined && state.round !== state.weeks)
    || !state.finalResult.rankings.some(row => row.companyId === companyId))) fail('Final result requires the finished owner round')
  if ((state.phase === 'SETUP') !== (state.round === 0)) fail('Only SETUP uses round zero')
  if ((state.phase === 'PREPARE') !== (state.phaseDeadline !== null)) fail('Only PREPARE has a server deadline')
})
export type OwnerMatchState = z.infer<typeof OwnerMatchStateSchema>
export const MatchParamsSchema = z.strictObject({ id: MatchIdSchema })
export const RoundParamsSchema = z.strictObject({ id: MatchIdSchema, n: z.string().regex(/^(?:[1-9]|[1-4][0-9]|5[0-2])$/).transform(Number).pipe(RoundSchema) })
export const CreateMatchRequestSchema = z.strictObject({ contentVersion: ContentVersionSchema, mode: z.literal('STANDARD_PVE').default('STANDARD_PVE'), weeks: MatchWeeksSchema.optional() })
// Strict: a response that leaks hidden demand, market params or event definitions fails to parse (no oracle).
const { cohorts: _hiddenDemand, market: _hiddenMarket, events: _hiddenEvents, eventRules: _hiddenEventRules, onlineReach: _hiddenReach, ...publicContentShape } = ContentSchema.shape
export const PublicContentSchema = z.strictObject(publicContentShape)
export const CreateMatchResponseSchema = z.strictObject({ state: OwnerMatchStateSchema, content: PublicContentSchema })
// round = the report round the client is leaving; a retry after the match already moved on is a no-op.
export const NextWeekQuerySchema = z.strictObject({ round: RoundParamsSchema.shape.n.optional() })
export const StartMatchRequestSchema = z.strictObject({ regionId: RegionIdSchema, categoryId: CategoryIdSchema })
export const StartMatchResponseSchema = z.strictObject({ state: OwnerMatchStateSchema })
export const GetStateRequestSchema = MatchParamsSchema
export const GetStateResponseSchema = z.strictObject({ state: OwnerMatchStateSchema })
export const PutDraftRequestSchema = DraftSchema
export const RejectedCommandSchema = z.strictObject({ command: CommandSchema, reason: z.string().min(1).max(240) })
export const PutDraftResponseSchema = z.strictObject({
  draft: DraftSchema, version: VersionSchema,
  accepted: z.array(CommandSchema).max(50), rejected: z.array(RejectedCommandSchema).max(50),
})
export const ReadyRequestSchema = z.strictObject({ expectedVersion: VersionSchema, idempotencyKey: IdSchema })
export const ReadyResponseSchema = z.strictObject({ state: OwnerMatchStateSchema, report: WeeklyReportSchema.nullable() })
export const NextWeekResponseSchema = z.strictObject({ state: OwnerMatchStateSchema })
export const GetReportRequestSchema = RoundParamsSchema
export const GetReportResponseSchema = z.strictObject({ report: WeeklyReportSchema })
export const ApiErrorSchema = z.strictObject({ error: z.strictObject({ code: IdSchema, message: z.string().min(1).max(500) }) })
export type ApiError = z.infer<typeof ApiErrorSchema>
export type CreateMatchRequest = z.infer<typeof CreateMatchRequestSchema>
export type CreateMatchResponse = z.infer<typeof CreateMatchResponseSchema>
export type StartMatchRequest = z.infer<typeof StartMatchRequestSchema>
export type StartMatchResponse = z.infer<typeof StartMatchResponseSchema>
export type GetStateResponse = z.infer<typeof GetStateResponseSchema>
export type PutDraftRequest = z.infer<typeof PutDraftRequestSchema>
export type PutDraftResponse = z.infer<typeof PutDraftResponseSchema>
export type ReadyRequest = z.infer<typeof ReadyRequestSchema>
export type ReadyResponse = z.infer<typeof ReadyResponseSchema>
export type NextWeekResponse = z.infer<typeof NextWeekResponseSchema>
export type GetReportResponse = z.infer<typeof GetReportResponseSchema>

export const M1ApiSchemas = {
  createMatch: { method: 'POST', path: '/api/matches', request: CreateMatchRequestSchema, response: CreateMatchResponseSchema },
  startMatch: { method: 'POST', path: '/api/matches/:id/start', params: MatchParamsSchema, request: StartMatchRequestSchema, response: StartMatchResponseSchema },
  getState: { method: 'GET', path: '/api/matches/:id/state', params: MatchParamsSchema, response: GetStateResponseSchema },
  putDraft: { method: 'PUT', path: '/api/matches/:id/rounds/:n/draft', params: RoundParamsSchema, request: PutDraftRequestSchema, response: PutDraftResponseSchema },
  ready: { method: 'POST', path: '/api/matches/:id/rounds/:n/ready', params: RoundParamsSchema, request: ReadyRequestSchema, response: ReadyResponseSchema },
  nextWeek: { method: 'POST', path: '/api/matches/:id/next', params: MatchParamsSchema, query: NextWeekQuerySchema, response: NextWeekResponseSchema },
  getReport: { method: 'GET', path: '/api/matches/:id/rounds/:n/report', params: RoundParamsSchema, response: GetReportResponseSchema },
} as const
