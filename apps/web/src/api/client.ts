import {
  ApiErrorSchema,
  ContentSchema,
  CreateMatchRequestSchema,
  CreateMatchResponseSchema,
  GetReportResponseSchema,
  GetStateResponseSchema,
  NextWeekResponseSchema,
  MatchParamsSchema,
  PutDraftRequestSchema,
  PutDraftResponseSchema,
  ReadyRequestSchema,
  ReadyResponseSchema,
  RoundParamsSchema,
  StartMatchRequestSchema,
  StartMatchResponseSchema,
} from '@tc/contracts'
import type {
  CreateMatchRequest,
  CreateMatchResponse,
  GetReportResponse,
  GetStateResponse,
  NextWeekResponse,
  PutDraftRequest,
  PutDraftResponse,
  ReadyRequest,
  ReadyResponse,
  StartMatchRequest,
  StartMatchResponse,
} from '@tc/contracts'
import { z } from 'zod'
import type { PublicContent } from '../screens/types.ts'

// ContentSchema is refined, so build the public validator from its inner shape instead of omitting the refined schema.
const { cohorts: _cohorts, ...publicContentShape } = ContentSchema.shape
const PublicContentSchema = z.strictObject(publicContentShape)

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
  try { payload = await response.json() } catch { throw new ApiError(response.status, 'INVALID_RESPONSE', 'Response was not valid JSON') }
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

export async function createMatch(body: CreateMatchRequest): Promise<CreateMatchResponse> {
  return (await request('/matches', 'POST', CreateMatchRequestSchema.parse(body), CreateMatchResponseSchema)).data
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
export async function ready(matchId: string, round: number, body: ReadyRequest): Promise<ReadyResponse> {
  const params = RoundParamsSchema.parse({ id: matchId, n: String(round) })
  return (await request(`/matches/${encodeURIComponent(params.id)}/rounds/${params.n}/ready`, 'POST', ReadyRequestSchema.parse(body), ReadyResponseSchema)).data
}
export async function nextWeek(matchId: string): Promise<NextWeekResponse> {
  const params = MatchParamsSchema.parse({ id: matchId })
  return (await request(`/matches/${encodeURIComponent(params.id)}/next`, 'POST', undefined, NextWeekResponseSchema)).data
}
export async function getReport(matchId: string, round: number): Promise<GetReportResponse> {
  const params = RoundParamsSchema.parse({ id: matchId, n: String(round) })
  return (await request(`/matches/${encodeURIComponent(params.id)}/rounds/${params.n}/report`, 'GET', undefined, GetReportResponseSchema)).data
}
