import { performance } from 'node:perf_hooks'
import { parseArgs } from 'node:util'
import {
  ApiErrorSchema,
  CreateMatchResponseSchema,
  GetStateResponseSchema,
  NextWeekResponseSchema,
  PutDraftResponseSchema,
  ReadyResponseSchema,
  StartMatchResponseSchema,
} from '@tc/contracts'
import type { z } from 'zod'

const { values } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://127.0.0.1:8787' },
    players: { type: 'string', default: '20' },
    weeks: { type: 'string', default: '3' },
  },
  strict: true,
})

const base = new URL(values.base!)
const players = Number(values.players)
const weeks = Number(values.weeks)
if (!Number.isInteger(players) || players < 1 || players > 1000) throw new Error('--players must be an integer from 1 to 1000')
if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) throw new Error('--weeks must be an integer from 1 to 12')

const contentVersion = 'an-phu-m1'
const routeStats = new Map<string, { times: number[]; errors: Map<string, number> }>()
let serverErrors = 0
const statFor = (route: string) => {
  let stats = routeStats.get(route)
  if (!stats) { stats = { times: [], errors: new Map() }; routeStats.set(route, stats) }
  return stats
}

async function call<T>(route: string, path: string, schema: z.ZodType<T>, options: RequestInit = {}): Promise<{ data: T; response: Response }> {
  const stats = statFor(route)
  const started = performance.now()
  let response: Response
  try {
    response = await fetch(new URL(path, base), options)
  } catch (error) {
    stats.times.push(performance.now() - started)
    stats.errors.set('network', (stats.errors.get('network') ?? 0) + 1)
    throw error
  }
  stats.times.push(performance.now() - started)
  if (response.status >= 500) serverErrors++
  let body: unknown
  try { body = await response.json() } catch { body = undefined }
  if (!response.ok) {
    const parsedError = ApiErrorSchema.safeParse(body)
    const status = String(response.status)
    stats.errors.set(status, (stats.errors.get(status) ?? 0) + 1)
    if (!parsedError.success) stats.errors.set(`${status} (invalid error shape)`, (stats.errors.get(`${status} (invalid error shape)`) ?? 0) + 1)
    throw new Error(`${route} returned HTTP ${status}${parsedError.success ? ` ${parsedError.data.error.code}` : ' with an invalid error shape'}`)
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    stats.errors.set('schema', (stats.errors.get('schema') ?? 0) + 1)
    throw new Error(`${route} returned an invalid response shape: ${parsed.error.message}`)
  }
  return { data: parsed.data, response }
}

const json = (body: unknown, cookie?: string): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
})
const idempotencyKey = (prefix: string, player: number, week: number) => `${prefix}-${player}-${week}`

async function runPlayer(player: number): Promise<void> {
  const created = await call('POST /api/matches', '/api/matches', CreateMatchResponseSchema, json({ contentVersion }))
  const setCookies = created.response.headers.getSetCookie()
  const ownerCookie = setCookies.map(value => value.split(';', 1)[0]).find(value => value.startsWith('owner='))
  if (!ownerCookie) throw new Error('POST /api/matches did not set the owner cookie')
  const matchId = created.data.state.matchId
  const matchPath = `/api/matches/${encodeURIComponent(matchId)}`
  await call('POST /api/matches/:id/start', `${matchPath}/start`, StartMatchResponseSchema, json({ regionId: 'industrial', categoryId: 'C07' }, ownerCookie))

  for (let week = 1; week <= weeks; week++) {
    const state = await call('GET /api/matches/:id/state', `${matchPath}/state`, GetStateResponseSchema, { headers: { cookie: ownerCookie } })
    const draft = await call('PUT /api/matches/:id/rounds/:n/draft', `${matchPath}/rounds/${week}/draft`, PutDraftResponseSchema, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: ownerCookie },
      body: JSON.stringify({ round: week, expectedVersion: state.data.state.version, idempotencyKey: idempotencyKey('draft', player, week), commands: [] }),
    })
    await call('POST /api/matches/:id/rounds/:n/ready', `${matchPath}/rounds/${week}/ready`, ReadyResponseSchema, json({
      expectedVersion: draft.data.version,
      idempotencyKey: idempotencyKey('ready', player, week),
    }, ownerCookie))
    await call('POST /api/matches/:id/next', `${matchPath}/next?round=${week}`, NextWeekResponseSchema, json({}, ownerCookie))
  }
}

const wallStarted = performance.now()
const outcomes = await Promise.allSettled(Array.from({ length: players }, (_, index) => runPlayer(index + 1)))
const wallMs = performance.now() - wallStarted
const failedPlayers = outcomes.filter(outcome => outcome.status === 'rejected')

console.log(`PvE load test: ${players} players, ${weeks} weeks, base ${base.origin}`)
console.log('Route                                      Count   p50 ms   p95 ms   max ms   Errors')
for (const [route, stats] of routeStats) {
  const sorted = [...stats.times].sort((a, b) => a - b)
  const percentile = (p: number) => sorted.length ? sorted[Math.ceil(p * sorted.length) - 1]! : 0
  const errors = [...stats.errors].map(([status, count]) => `${status}:${count}`).join(', ') || '—'
  console.log(`${route.padEnd(42)} ${String(sorted.length).padStart(5)} ${percentile(0.5).toFixed(1).padStart(8)} ${percentile(0.95).toFixed(1).padStart(8)} ${(sorted.at(-1) ?? 0).toFixed(1).padStart(8)}   ${errors}`)
}
console.log(`Total wall time: ${wallMs.toFixed(1)} ms`)
console.log(`Players failed: ${failedPlayers.length}/${players}; HTTP 5xx responses: ${serverErrors}`)
for (const outcome of failedPlayers) if (outcome.status === 'rejected') console.error(`Player failed: ${String(outcome.reason)}`)
if (serverErrors > 0) process.exitCode = 1
