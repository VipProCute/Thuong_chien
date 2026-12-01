import {
  ApiErrorSchema,
  AuthRequestSchema,
  LoginResultSchema,
  MeResponseSchema,
  CreateMatchRequestSchema,
  CreateMatchResponseSchema,
  CreateRoomRequestSchema,
  JoinRoomRequestSchema,
  RoomResponseSchema,
  GetReportResponseSchema,
  GetStateResponseSchema,
  PhaseSchema,
  NextWeekQuerySchema,
  NextWeekResponseSchema,
  MatchParamsSchema,
  PublicContentSchema,
  PlanRequestSchema,
  PlanResultSchema,
  PutDraftRequestSchema,
  PutDraftResponseSchema,
  ReadyRequestSchema,
  ReadyResponseSchema,
  ReportAckRequestSchema,
  RoundParamsSchema,
  StartMatchRequestSchema,
  StartMatchResponseSchema,
} from '@tc/contracts'
import type {
  CreateMatchRequest,
  CreateMatchResponse,
  CreateRoomRequest,
  JoinRoomRequest,
  LoginResult,
  MeResponse,
  RoomResponse,
  GetReportResponse,
  GetStateResponse,
  NextWeekResponse,
  PlanRequest,
  PlanResult,
  PutDraftRequest,
  PutDraftResponse,
  ReadyRequest,
  ReadyResponse,
  StartMatchRequest,
  StartMatchResponse,
} from '@tc/contracts'
import { z } from 'zod'
import { MyMatchesResponseSchema } from '@tc/contracts'
import type { PublicContent } from '../screens/types.ts'

export type MyMatch = import('@tc/contracts').MyMatch

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
    this.name = 'ApiError'
  }
}

async function request<T>(path: string, method: string, body: unknown, schema: z.ZodType<T>): Promise<{ data: T; serverTime: number | null }> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  let payload: unknown
  try { payload = await response.json() } catch { throw new ApiError(response.status, 'INVALID_RESPONSE', 'Không kết nối được máy chủ. Kiểm tra máy chủ đã chạy rồi thử lại.') }
  if (!response.ok) {
    const parsedError = ApiErrorSchema.safeParse(payload)
    if (parsedError.success) throw new ApiError(response.status, parsedError.data.error.code, parsedError.data.error.message)
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Response did not match the API error schema')
  }
  const parsed = schema.safeParse(payload)
  if (!parsed.success) throw new ApiError(response.status, 'INVALID_RESPONSE', `Response did not match the API schema: ${parsed.error.message}`)
  const headerDate = response.headers.get('date')
  const serverTime = headerDate ? Date.parse(headerDate) : null
  return { data: parsed.data, serverTime: Number.isFinite(serverTime) ? serverTime : null }
}

async function requestNoContent(path: string, method: string, body?: unknown): Promise<void> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    let payload: unknown
    try { payload = await response.json() } catch { throw new ApiError(response.status, 'INVALID_RESPONSE', 'Không kết nối được máy chủ. Kiểm tra máy chủ đã chạy rồi thử lại.') }
    const parsedError = ApiErrorSchema.safeParse(payload)
    if (parsedError.success) throw new ApiError(response.status, parsedError.data.error.code, parsedError.data.error.message)
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Response did not match the API error schema')
  }
  if (response.status !== 204) throw new ApiError(response.status, 'INVALID_RESPONSE', 'Response did not match the API schema: expected 204')
}

export async function requestLogin(email: string): Promise<void> {
  const body = AuthRequestSchema.parse({ email })
  return requestNoContent('/auth/request', 'POST', body)
}
export async function inspectLogin(token: string): Promise<{ email: string }> {
  return (await request(`/auth/confirm?token=${encodeURIComponent(token)}`, 'GET', undefined, z.strictObject({ email: z.string().min(1).max(254) }))).data
}
export async function confirmLogin(token: string): Promise<void> {
  return requestNoContent('/auth/confirm', 'POST', { token })
}
export async function getMyMatches(): Promise<MyMatch[]> {
  return (await request('/my/matches', 'GET', undefined, MyMatchesResponseSchema)).data.matches
}
export async function getMe(): Promise<MeResponse | null> {
  try {
    return (await request('/auth/me', 'GET', undefined, MeResponseSchema)).data
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && error.code === 'NOT_SIGNED_IN') return null
    throw error
  }
}
export async function logout(): Promise<void> {
  return requestNoContent('/auth/logout', 'POST')
}
export function readLoginResult(search: string): LoginResult | null {
  const value = new URLSearchParams(search).get('login')
  const result = LoginResultSchema.safeParse(value)
  return result.success ? result.data : null
}

export async function createMatch(body: CreateMatchRequest): Promise<CreateMatchResponse> {
  return (await request('/matches', 'POST', CreateMatchRequestSchema.parse(body), CreateMatchResponseSchema)).data
}
export async function createRoom(body: CreateRoomRequest): Promise<RoomResponse> {
  return (await request('/rooms', 'POST', CreateRoomRequestSchema.parse(body), RoomResponseSchema)).data
}
export async function joinRoom(body: JoinRoomRequest): Promise<RoomResponse> {
  const normalized = JoinRoomRequestSchema.parse({ ...body, inviteCode: body.inviteCode.trim().toUpperCase() })
  return (await request('/rooms/join', 'POST', normalized, RoomResponseSchema)).data
}
export async function getRoom(roomId: string): Promise<RoomResponse> {
  const params = MatchParamsSchema.parse({ id: roomId })
  return (await request(`/rooms/${encodeURIComponent(params.id)}`, 'GET', undefined, RoomResponseSchema)).data
}
export async function startRoom(roomId: string): Promise<RoomResponse> {
  const params = MatchParamsSchema.parse({ id: roomId })
  return (await request(`/rooms/${encodeURIComponent(params.id)}/start`, 'POST', undefined, RoomResponseSchema)).data
}
/** Dev-only plan simulator; 404 when the server runs without TC_DEV_TOOLS=1, 429 PLAN_BUSY while another run is going. */
export async function runPlan(body: PlanRequest): Promise<PlanResult> {
  return (await request('/dev/plan', 'POST', PlanRequestSchema.parse(body), PlanResultSchema)).data
}
export async function startMatch(matchId: string, body: StartMatchRequest): Promise<StartMatchResponse> {
  const params = MatchParamsSchema.parse({ id: matchId })
  return (await request(`/matches/${encodeURIComponent(params.id)}/start`, 'POST', StartMatchRequestSchema.parse(body), StartMatchResponseSchema)).data
}
export async function getContent(matchId: string): Promise<PublicContent> {
  const params = MatchParamsSchema.parse({ id: matchId })
  return (await request(`/matches/${encodeURIComponent(params.id)}/content`, 'GET', undefined, PublicContentSchema)).data
}
export async function getState(matchId: string): Promise<GetStateResponse> {
  return (await getStateWithServerTime(matchId)).data
}
export async function getStateWithServerTime(matchId: string): Promise<{ data: GetStateResponse; serverTime: number | null }> {
  const params = MatchParamsSchema.parse({ id: matchId })
  return request(`/matches/${encodeURIComponent(params.id)}/state`, 'GET', undefined, GetStateResponseSchema)
}
export async function putDraft(matchId: string, round: number, body: PutDraftRequest): Promise<PutDraftResponse> {
  const params = RoundParamsSchema.parse({ id: matchId, n: String(round) })
  return (await request(`/matches/${encodeURIComponent(params.id)}/rounds/${params.n}/draft`, 'PUT', PutDraftRequestSchema.parse(body), PutDraftResponseSchema)).data
}
export async function getDraftPreview(matchId: string, round: number): Promise<GetStateResponse> {
  const params = RoundParamsSchema.parse({ id: matchId, n: String(round) })
  return (await request(`/matches/${encodeURIComponent(params.id)}/rounds/${params.n}/draft/preview`, 'GET', undefined, GetStateResponseSchema)).data
}
export async function ready(matchId: string, round: number, body: ReadyRequest): Promise<ReadyResponse> {
  const params = RoundParamsSchema.parse({ id: matchId, n: String(round) })
  return (await request(`/matches/${encodeURIComponent(params.id)}/rounds/${params.n}/ready`, 'POST', ReadyRequestSchema.parse(body), ReadyResponseSchema)).data
}
export async function ackReport(matchId: string, round: number): Promise<NextWeekResponse> {
  const params = RoundParamsSchema.parse({ id: matchId, n: String(round) })
  return (await request(`/matches/${encodeURIComponent(params.id)}/rounds/${params.n}/ack`, 'POST', ReportAckRequestSchema.parse({ round }), NextWeekResponseSchema)).data
}
export async function nextWeek(matchId: string, round: number): Promise<NextWeekResponse> {
  const params = MatchParamsSchema.parse({ id: matchId })
  const query = NextWeekQuerySchema.parse({ round: String(round) })
  return (await request(`/matches/${encodeURIComponent(params.id)}/next?round=${query.round}`, 'POST', undefined, NextWeekResponseSchema)).data
}
export async function getReport(matchId: string, round: number): Promise<GetReportResponse> {
  const params = RoundParamsSchema.parse({ id: matchId, n: String(round) })
  return (await request(`/matches/${encodeURIComponent(params.id)}/rounds/${params.n}/report`, 'GET', undefined, GetReportResponseSchema)).data
}
