import { performance } from 'node:perf_hooks'
import { parseArgs } from 'node:util'
import { ApiErrorSchema, GetReportResponseSchema, GetStateResponseSchema, NextWeekResponseSchema, PutDraftResponseSchema, ReadyResponseSchema, RoomResponseSchema, StartMatchResponseSchema } from '@tc/contracts'
import type { z } from 'zod'

const { values } = parseArgs({ options: {
  base: { type: 'string', default: 'http://127.0.0.1:8787' },
  rooms: { type: 'string', default: '10' },
  players: { type: 'string', default: '4' },
  weeks: { type: 'string', default: '3' },
}, strict: true })
const base = new URL(values.base!)
const roomCount = Number(values.rooms), players = Number(values.players), weeks = Number(values.weeks)
if (!Number.isInteger(roomCount) || roomCount < 1 || roomCount > 100) throw new Error('--rooms must be an integer from 1 to 100')
if (!Number.isInteger(players) || players < 2 || players > 8) throw new Error('--players must be an integer from 2 to 8')
if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) throw new Error('--weeks must be an integer from 1 to 12')

const routeStats = new Map<string, { times: number[]; errors: Map<string, number> }>()
let serverErrors = 0, failedChecks = 0
function check(condition: boolean, message: string) {
  if (!condition) { failedChecks++; console.error(`CHECK FAILED: ${message}`) }
}
async function call<T>(route: string, path: string, schema: z.ZodType<T>, options: RequestInit = {}): Promise<{ data: T; response: Response }> {
  let stats = routeStats.get(route)
  if (!stats) { stats = { times: [], errors: new Map() }; routeStats.set(route, stats) }
  const error = (label: string) => stats.errors.set(label, (stats.errors.get(label) ?? 0) + 1)
  const started = performance.now()
  let response: Response
  try { response = await fetch(new URL(path, base), { ...options, signal: AbortSignal.timeout(60_000) }) }
  catch (cause) { stats.times.push(performance.now() - started); error('network'); throw cause }
  stats.times.push(performance.now() - started)
  if (response.status >= 500) serverErrors++
  let body: unknown
  try { body = await response.json() } catch { body = undefined }
  if (!response.ok) {
    const parsed = ApiErrorSchema.safeParse(body)
    const label = parsed.success ? `${response.status} ${parsed.data.error.code}` : `${response.status} (invalid error shape)`
    error(label); throw new Error(`${route}: HTTP ${label}`)
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) { error('schema'); throw new Error(`${route}: invalid response: ${parsed.error.message}`) }
  return { data: parsed.data, response }
}
const json = (method: 'POST' | 'PUT', body: unknown, cookie?: string): RequestInit => ({
  method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body),
})
function ownerCookie(response: Response) {
  const cookie = response.headers.getSetCookie().map(value => value.split(';', 1)[0]).find(value => value.startsWith('owner='))
  if (!cookie) throw new Error('Response did not set an owner cookie')
  return cookie
}
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
// Wait for every seat before cleaning up, even when one request fails.
async function all<T>(promises: Promise<T>[]): Promise<T[]> {
  const outcomes = await Promise.allSettled(promises)
  const failure = outcomes.find(outcome => outcome.status === 'rejected')
  if (failure?.status === 'rejected') throw failure.reason
  return outcomes.map(outcome => (outcome as PromiseFulfilledResult<T>).value)
}

async function runRoom(roomIndex: number) {
  const created = await call('POST /api/rooms', '/api/rooms', RoomResponseSchema, json('POST', { contentVersion: 'an-phu-m1', displayName: `Load host ${roomIndex}` }))
  const id = encodeURIComponent(created.data.room.matchId), inviteCode = created.data.room.inviteCode
  if (!inviteCode) throw new Error('Host room response omitted invite code')
  const guests = await all(Array.from({ length: players - 1 }, async (_, i) => {
    const joined = await call('POST /api/rooms/join', '/api/rooms/join', RoomResponseSchema, json('POST', { inviteCode, displayName: `Load ${roomIndex}-${i + 2}` }))
    return ownerCookie(joined.response)
  }))
  const cookies = [ownerCookie(created.response), ...guests]
  await call('POST /api/rooms/:id/start', `/api/rooms/${id}/start`, RoomResponseSchema, json('POST', {}, cookies[0]))
  const state = (cookie: string) => call('GET /api/matches/:id/state', `/api/matches/${id}/state`, GetStateResponseSchema, { headers: { cookie } }).then(result => result.data.state)
  const pending = new Set<Promise<void>>()
  const timer = setInterval(() => {
    for (const [i, cookie] of cookies.entries()) {
      const request = state(cookie).then(() => {}, error => { check(false, `room ${roomIndex}, seat ${i + 1}: heartbeat ${String(error)}`) })
      pending.add(request)
      void request.finally(() => pending.delete(request))
    }
  }, 2_000)
  try {
    await all(cookies.map((cookie, i) => call('POST /api/matches/:id/start', `/api/matches/${id}/start`, StartMatchResponseSchema, json('POST', i % 2 ? { regionId: 'residential', categoryId: 'C01' } : { regionId: 'industrial', categoryId: 'C07' }, cookie))))
    const initial = await all(cookies.map(state))
    const companyIds = initial.map(s => s.company.id)
    check(new Set(companyIds).size === players, `room ${roomIndex}: company IDs are not distinct`)
    for (let round = 1; round <= weeks; round++) {
      const before = round === 1 ? initial : await all(cookies.map(state))
      for (const [i, s] of before.entries()) check(s.phase === 'PREPARE' && s.round === round && s.company.id === companyIds[i], `room ${roomIndex}, seat ${i + 1}: expected PREPARE round ${round} and own company`)
      const prices = cookies.map((_, i) => 9500 + Math.round(1000 * i / (players - 1)))
      await all(cookies.map(async (cookie, i) => {
        const command = { type: 'SET_PRICE_INDEX', indexBps: prices[i] }
        const result = await call('PUT /api/matches/:id/rounds/:n/draft', `/api/matches/${id}/rounds/${round}/draft`, PutDraftResponseSchema, json('PUT', { round, expectedVersion: before[i]!.version, idempotencyKey: `draft-${i}-${round}`, commands: [command] }, cookie))
        check(result.data.rejected.length === 0 && result.data.accepted.some(c => c.type === 'SET_PRICE_INDEX' && c.indexBps === prices[i]), `room ${roomIndex}, seat ${i + 1}, round ${round}: price draft not accepted`)
      }))
      const versions = await all(cookies.map(state))
      await all(cookies.map((cookie, i) => call('POST /api/matches/:id/rounds/:n/ready', `/api/matches/${id}/rounds/${round}/ready`, ReadyResponseSchema, json('POST', { expectedVersion: versions[i]!.version, idempotencyKey: `ready-${i}-${round}` }, cookie))))
      const deadline = performance.now() + 30_000
      let resolved = await all(cookies.map(state))
      while (resolved.some(s => s.phase === 'PREPARE' && s.round === round) && performance.now() < deadline) {
        await pause(250)
        resolved = await all(cookies.map(state))
      }
      for (const [i, s] of resolved.entries()) {
        check(s.round === round && s.phase === (round === 12 ? 'FINISHED' : 'REPORT'), `room ${roomIndex}, seat ${i + 1}: round ${round} did not resolve once`)
        check(s.company.id === companyIds[i] && s.company.policies.priceIndexBps === prices[i], `room ${roomIndex}, seat ${i + 1}, round ${round}: own price policy missing (possible NPC takeover)`)
      }
      await all(cookies.map(async (cookie, i) => {
        const result = await call('GET /api/matches/:id/rounds/:n/report', `/api/matches/${id}/rounds/${round}/report`, GetReportResponseSchema, { headers: { cookie } })
        check(result.data.report.companyId === companyIds[i], `room ${roomIndex}, seat ${i + 1}, round ${round}: report belongs to another company`)
      }))
      await all(cookies.map(cookie => call('POST /api/matches/:id/rounds/:n/ack', `/api/matches/${id}/rounds/${round}/ack`, NextWeekResponseSchema, json('POST', { round }, cookie))))
      const after = await all(cookies.map(state))
      for (const [i, s] of after.entries()) {
        check(s.round === (round === 12 ? 12 : round + 1) && s.phase === (round === 12 ? 'FINISHED' : 'PREPARE'), `room ${roomIndex}, seat ${i + 1}: round ${round} did not advance exactly once`)
        check(s.company.id === companyIds[i] && s.company.policies.priceIndexBps === prices[i], `room ${roomIndex}, seat ${i + 1}, round ${round}: next state lost own price policy`)
      }
    }
  } finally {
    clearInterval(timer)
    await Promise.allSettled([...pending])
  }
}

const started = performance.now()
const outcomes = await Promise.allSettled(Array.from({ length: roomCount }, (_, i) => runRoom(i + 1)))
console.log(`PvP rounds load test: ${roomCount} rooms, ${players} players, ${weeks} weeks, base ${base.origin}`)
console.log('Route                                      Count   p50 ms   p95 ms   max ms   Errors')
for (const [route, stats] of routeStats) {
  const sorted = [...stats.times].sort((a, b) => a - b)
  const percentile = (p: number) => sorted.length ? sorted[Math.ceil(p * sorted.length) - 1]! : 0
  const errors = [...stats.errors].map(([label, count]) => `${label}:${count}`).join(', ') || '—'
  console.log(`${route.padEnd(42)} ${String(sorted.length).padStart(5)} ${percentile(0.5).toFixed(1).padStart(8)} ${percentile(0.95).toFixed(1).padStart(8)} ${(sorted.at(-1) ?? 0).toFixed(1).padStart(8)}   ${errors}`)
}
const failedRooms = outcomes.filter(outcome => outcome.status === 'rejected').length
console.log(`Total wall time: ${(performance.now() - started).toFixed(1)} ms`)
console.log(`Rooms failed: ${failedRooms}/${roomCount}; failed checks: ${failedChecks}; HTTP 5xx responses: ${serverErrors}`)
for (const [i, outcome] of outcomes.entries()) if (outcome.status === 'rejected') console.error(`Room ${i + 1} failed: ${String(outcome.reason)}`)
if (failedRooms || failedChecks || serverErrors) process.exitCode = 1
