import { performance } from 'node:perf_hooks'
import { parseArgs } from 'node:util'
import { ApiErrorSchema, GetStateResponseSchema, RoomResponseSchema } from '@tc/contracts'
import type { z } from 'zod'

const { values } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://127.0.0.1:8787' },
    rooms: { type: 'string', default: '10' },
    players: { type: 'string', default: '8' },
  },
  strict: true,
})

const base = new URL(values.base!)
const roomCount = Number(values.rooms)
const players = Number(values.players)
if (!Number.isInteger(roomCount) || roomCount < 1 || roomCount > 100) throw new Error('--rooms must be an integer from 1 to 100')
if (!Number.isInteger(players) || players < 2 || players > 8) throw new Error('--players must be an integer from 2 to 8')

const contentVersion = 'an-phu-m1'
const routeStats = new Map<string, { times: number[]; errors: Map<string, number> }>()
let serverErrors = 0
let failedChecks = 0
const failures: string[] = []
const statFor = (route: string) => {
  let stats = routeStats.get(route)
  if (!stats) { stats = { times: [], errors: new Map() }; routeStats.set(route, stats) }
  return stats
}
const recordError = (route: string, error: string) => {
  const errors = statFor(route).errors
  errors.set(error, (errors.get(error) ?? 0) + 1)
}
const check = (condition: boolean, message: string) => {
  if (condition) return
  failedChecks++
  failures.push(message)
  console.error(`CHECK FAILED: ${message}`)
}

type CallResult<T> = { data: T; response: Response; body: unknown }
async function call<T>(route: string, path: string, schema: z.ZodType<T>, options: RequestInit = {}, expectedError?: { status: number; code: string }): Promise<CallResult<T> | { response: Response; errorCode?: string }> {
  const stats = statFor(route)
  const started = performance.now()
  let response: Response
  try {
    response = await fetch(new URL(path, base), options)
  } catch (error) {
    stats.times.push(performance.now() - started)
    recordError(route, 'network')
    throw error
  }
  stats.times.push(performance.now() - started)
  if (response.status >= 500) serverErrors++
  let body: unknown
  try { body = await response.json() } catch { body = undefined }
  if (!response.ok) {
    const parsedError = ApiErrorSchema.safeParse(body)
    const code = parsedError.success ? parsedError.data.error.code : undefined
    if (expectedError && response.status === expectedError.status && code === expectedError.code) return { response, errorCode: code }
    const label = `${response.status}${code ? ` ${code}` : ''}`
    recordError(route, parsedError.success ? label : `${response.status} (invalid error shape)`)
    throw new Error(`${route} returned HTTP ${label || response.status}`)
  }
  if (expectedError) {
    recordError(route, `expected HTTP ${expectedError.status} ${expectedError.code}`)
    throw new Error(`${route} unexpectedly succeeded; expected HTTP ${expectedError.status} ${expectedError.code}`)
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    recordError(route, 'schema')
    throw new Error(`${route} returned an invalid response shape: ${parsed.error.message}`)
  }
  return { data: parsed.data, response, body }
}

const json = (body: unknown, cookie?: string): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
})
const ownerCookie = (response: Response, route: string) => {
  const cookie = response.headers.getSetCookie().map(value => value.split(';', 1)[0]).find(value => value.startsWith('owner='))
  if (!cookie) throw new Error(`${route} did not set an owner cookie`)
  return cookie
}
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function runRoom(roomIndex: number): Promise<void> {
  const created = await call('POST /api/rooms', '/api/rooms', RoomResponseSchema, json({ contentVersion, displayName: `Load host ${roomIndex}` }))
  if (!('data' in created)) throw new Error('Room creation failed')
  const hostCookie = ownerCookie(created.response, 'POST /api/rooms')
  const roomId = (created.data as { room: { matchId: string } }).room.matchId
  const inviteCode = (created.data as { room: { inviteCode?: string } }).room.inviteCode
  if (!inviteCode) throw new Error('Host room response omitted invite code')

  const guests = await Promise.all(Array.from({ length: players - 1 }, async (_, index) => {
    const joined = await call('POST /api/rooms/join', '/api/rooms/join', RoomResponseSchema, json({ inviteCode, displayName: `Load ${roomIndex}-${index + 2}` }))
    if (!('data' in joined)) throw new Error('Guest join failed')
    const room = (joined.data as { room: { seats: { you: boolean }[]; inviteCode?: string } }).room
    check(room.inviteCode === undefined, `room ${roomIndex}: guest ${index + 2} sees invite code`)
    check(room.seats.filter(seat => seat.you).length === 1, `room ${roomIndex}: guest ${index + 2} does not have exactly one you seat`)
    return { cookie: ownerCookie(joined.response, 'POST /api/rooms/join'), room }
  }))
  const members = [{ cookie: hostCookie }, ...guests.map(guest => ({ cookie: guest.cookie }))]

  for (let poll = 0; poll < 5; poll++) {
    if (poll > 0) await pause(2_000)
    const polled = await Promise.all(members.map(async (member, index) => {
      const result = await call('GET /api/rooms/:id', `/api/rooms/${encodeURIComponent(roomId)}`, RoomResponseSchema, { headers: { cookie: member.cookie } })
      if (!('data' in result)) throw new Error('Room poll failed')
      const room = (result.data as { room: { seats: { you: boolean }[]; inviteCode?: string } }).room
      check(room.inviteCode === undefined || index === 0, `room ${roomIndex}: member ${index + 1} sees host invite code`)
      check(room.seats.filter(seat => seat.you).length === 1, `room ${roomIndex}: member ${index + 1} poll ${poll + 1} has incorrect you seat count`)
      return room
    }))
    const youSeatIndexes = polled.map(room => room.seats.findIndex(seat => seat.you))
    check(youSeatIndexes.every(index => index >= 0) && new Set(youSeatIndexes).size === members.length, `room ${roomIndex}: members do not have distinct you seats on poll ${poll + 1}`)
    if (poll === 4) {
      const first = polled[0]!
      check(first.seats.length === players, `room ${roomIndex}: expected ${players} seats, got ${first.seats.length}`)
      for (let index = 0; index < polled.length; index++) {
        check(polled[index]!.seats.length === players, `room ${roomIndex}: member ${index + 1} sees ${polled[index]!.seats.length} seats, expected ${players}`)
      }
    }
  }

  if (players === 8) {
    const fullJoin = await call('POST /api/rooms/join', '/api/rooms/join', RoomResponseSchema, json({ inviteCode, displayName: `Load extra ${roomIndex}` }), { status: 409, code: 'ROOM_FULL' })
    check(!('data' in fullJoin) && fullJoin.errorCode === 'ROOM_FULL', `room ${roomIndex}: ninth join did not return 409 ROOM_FULL`)
  }

  const started = await call('POST /api/rooms/:id/start', `/api/rooms/${encodeURIComponent(roomId)}/start`, RoomResponseSchema, json({}, hostCookie))
  if (!('data' in started)) throw new Error('Room start failed')
  const states = await Promise.all(members.map(member => call('GET /api/matches/:id/state', `/api/matches/${encodeURIComponent(roomId)}/state`, GetStateResponseSchema, { headers: { cookie: member.cookie } })))
  const companyIds = states.map(state => 'data' in state ? state.data.state.company.id : '')
  check(companyIds.every(Boolean) && new Set(companyIds).size === players, `room ${roomIndex}: member company IDs are not all distinct`)
}

const wallStarted = performance.now()
const outcomes = await Promise.allSettled(Array.from({ length: roomCount }, (_, index) => runRoom(index + 1)))
const wallMs = performance.now() - wallStarted
const failedRooms = outcomes.filter(outcome => outcome.status === 'rejected')

console.log(`PvP lobby load test: ${roomCount} rooms, ${players} players per room, base ${base.origin}`)
console.log('Route                                      Count   p50 ms   p95 ms   max ms   Errors')
for (const [route, stats] of routeStats) {
  const sorted = [...stats.times].sort((a, b) => a - b)
  const percentile = (p: number) => sorted.length ? sorted[Math.ceil(p * sorted.length) - 1]! : 0
  const errors = [...stats.errors].map(([status, count]) => `${status}:${count}`).join(', ') || '—'
  console.log(`${route.padEnd(42)} ${String(sorted.length).padStart(5)} ${percentile(0.5).toFixed(1).padStart(8)} ${percentile(0.95).toFixed(1).padStart(8)} ${(sorted.at(-1) ?? 0).toFixed(1).padStart(8)}   ${errors}`)
}
console.log(`Total wall time: ${wallMs.toFixed(1)} ms`)
console.log(`Rooms failed: ${failedRooms.length}/${roomCount}; failed checks: ${failedChecks}; HTTP 5xx responses: ${serverErrors}`)
for (let index = 0; index < outcomes.length; index++) {
  const outcome = outcomes[index]!
  if (outcome.status === 'rejected') {
    failures.push(`room ${index + 1}: ${String(outcome.reason)}`)
    console.error(`Room ${index + 1} failed: ${String(outcome.reason)}`)
  }
}
if (failedRooms.length > 0 || failedChecks > 0 || serverErrors > 0) process.exitCode = 1
