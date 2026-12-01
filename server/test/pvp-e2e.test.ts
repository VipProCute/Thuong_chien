import { afterEach, expect, it, onTestFailed } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { GetStateResponseSchema, RoomResponseSchema } from '@tc/contracts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-pvp-e2e-')); dirs.push(dir)
  const dbPath = join(dir, 'test.sqlite')
  let now = 1_800_000_000_000, seed = 0, week = 0
  const takeovers: { round: number; companyIds: string[] }[] = []
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
  const app = buildServer({ engine: { ...engine,
    createInitialState: (...args) => { seed = args[0].seed; return engine.createInitialState(...args) },
    roundCommands: (...args) => {
      takeovers.push({ round: args[0].round, companyIds: [...(args[4] ?? [])] })
      return engine.roundCommands(...args)
    },
    resolveWeek: (...args) => { week = args[0].round; return engine.resolveWeek(...args) },
  }, loadContent, dbPath, now: () => now })
  return { app, dbPath, takeovers, advance: (ms: number) => { now += ms } }
}
type Harness = ReturnType<typeof harness>
const cookieOf = (header: string | string[] | undefined) => {
  expect(header).toBeDefined()
  return (Array.isArray(header) ? header[0]! : header!).split(';')[0]!
}
function rows(h: Harness, sql: string, ...params: (string | number)[]) {
  const db = new DatabaseSync(h.dbPath)
  try { return db.prepare(sql).all(...params) as any[] } finally { db.close() }
}
function checkPrivate(body: any, companyId: string) {
  const state = body.state
  if (state) {
    expect(state.company.id).toBe(companyId)
    for (const key of ['purchaseOrders', 'gtOrders', 'receivables', 'payables']) {
      expect(state[key].every((record: any) => record.companyId === companyId), key).toBe(true)
    }
    expect(state.inventoryLots.every((lot: any) => lot.owner.kind === 'COMPANY' ? lot.owner.companyId === companyId : lot.supplierCompanyId === companyId)).toBe(true)
    if (state.ledgerBalances) expect(state.ledgerBalances.companyId).toBe(companyId)
  }
  if (body.report) expect(body.report.companyId).toBe(companyId)
}
async function setup(h: Harness, humans: number, weeks?: 12 | 26 | 52) {
  const created = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: 'an-phu-m1', displayName: 'Player 1', ...(weeks === undefined ? {} : { weeks }) } })
  expect(created.statusCode).toBe(200)
  const room = RoomResponseSchema.parse(created.json()).room, id = room.matchId
  const cookies = [cookieOf(created.headers['set-cookie'])]
  for (let i = 1; i < humans; i++) {
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: room.inviteCode, displayName: `Player ${i + 1}` } })
    expect(joined.statusCode).toBe(200)
    cookies.push(cookieOf(joined.headers['set-cookie']))
  }
  expect((await h.app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie: cookies[0]! } })).statusCode).toBe(200)
  for (let i = 0; i < humans; i++) {
    const response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie: cookies[i]! }, payload: i % 2 ? { regionId: 'residential', categoryId: 'C01' } : { regionId: 'industrial', categoryId: 'C07' } })
    expect(response.statusCode).toBe(200)
    checkPrivate(response.json(), `player_${i + 1}`)
  }
  return { id, cookies }
}
async function state(h: Harness, id: string, cookie: string, companyId: string) {
  const response = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
  expect(response.statusCode).toBe(200)
  checkPrivate(response.json(), companyId)
  return GetStateResponseSchema.parse(response.json()).state
}
async function draft(h: Harness, id: string, cookie: string, companyId: string, round: number, price: number) {
  const current = await state(h, id, cookie, companyId)
  expect(current).toMatchObject({ phase: 'PREPARE', round })
  const response = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/${round}/draft`, headers: { cookie }, payload: { round, expectedVersion: current.version, idempotencyKey: `draft-${companyId}-${round}`, commands: [{ type: 'SET_PRICE_INDEX', indexBps: price }] } })
  expect(response.statusCode).toBe(200)
  expect(response.json().accepted).toContainEqual({ type: 'SET_PRICE_INDEX', indexBps: price })
  checkPrivate(response.json(), companyId)
}
async function play(h: Harness, id: string, cookies: string[], round: number) {
  for (let i = 0; i < cookies.length; i++) await draft(h, id, cookies[i]!, `player_${i + 1}`, round, i % 2 ? 9500 : 10500)
  const versions = await Promise.all(cookies.map((cookie, i) => state(h, id, cookie, `player_${i + 1}`)))
  const ready = await Promise.all(cookies.map((cookie, i) => h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/${round}/ready`, headers: { cookie }, payload: { expectedVersion: versions[i]!.version, idempotencyKey: `ready-${i}-${round}` } })))
  for (let i = 0; i < ready.length; i++) {
    expect(ready[i]!.statusCode, `ready week=${round} player=${i + 1}`).toBe(200)
    checkPrivate(ready[i]!.json(), `player_${i + 1}`)
  }
}
async function reportsAndAck(h: Harness, id: string, cookies: string[], round: number) {
  expect(rows(h, 'SELECT * FROM round_results WHERE match_id=? AND round=?', id, round)).toHaveLength(1)
  const stored = rows(h, 'SELECT company_id, report_json FROM round_reports WHERE match_id=? AND round=?', id, round)
  expect(stored).toHaveLength(cookies.length)
  for (let i = 0; i < cookies.length; i++) {
    const companyId = `player_${i + 1}`
    const response = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/${round}/report`, headers: { cookie: cookies[i]! } })
    expect(response.statusCode).toBe(200)
    checkPrivate(response.json(), companyId)
    const own = stored.find(row => row.company_id === companyId)
    expect(own).toBeDefined()
    expect(response.json().report.clusterSku).toEqual(JSON.parse(own.report_json).clusterSku)
  }
  for (let i = 0; i < cookies.length; i++) {
    const response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/${round}/ack`, headers: { cookie: cookies[i]! }, payload: { round } })
    expect(response.statusCode).toBe(200)
    checkPrivate(response.json(), `player_${i + 1}`)
  }
}

it('plays twelve simultaneous-ready rounds with private reports and deterministic replay', async () => {
  const h = harness()
  try {
    const { id, cookies } = await setup(h, 2, 12)
    for (let round = 1; round <= 12; round++) {
      await play(h, id, cookies, round)
      await reportsAndAck(h, id, cookies, round)
    }
    for (let i = 0; i < cookies.length; i++) expect(await state(h, id, cookies[i]!, `player_${i + 1}`)).toMatchObject({ phase: 'FINISHED', room: { status: 'FINISHED' } })
    const config = JSON.parse(rows(h, 'SELECT config_json FROM matches WHERE id=?', id)[0]!.config_json)
    const saved = rows(h, 'SELECT round, state_hash, prepare_state_json, commands_json FROM round_results WHERE match_id=? ORDER BY round', id)
    expect(saved).toHaveLength(12)
    for (const result of saved) expect(engine.resolveWeek(JSON.parse(result.prepare_state_json), JSON.parse(result.commands_json), config, loadContent('an-phu-m1')).stateHash, `replay week=${result.round}`).toBe(result.state_hash)
  } finally { await h.app.close() }
}, 60_000)

it('finishes a default 52-week room with deadline NPC takeover and no week 53', async () => {
  const h = harness()
  try {
    const { id, cookies } = await setup(h, 2), cookie = cookies[0]!
    const config = JSON.parse(rows(h, 'SELECT config_json FROM matches WHERE id=?', id)[0]!.config_json)
    expect(config).toMatchObject({ weeks: 52, stateRules: 'v2' })
    for (let round = 1; round <= 52; round++) {
      const current = await state(h, id, cookie, 'player_1')
      expect(current).toMatchObject({ round, phase: 'PREPARE', weeks: 52, room: { weeks: 52 } })
      if (round >= 51) await state(h, id, cookies[1]!, 'player_2')
      const payload = { expectedVersion: current.version, idempotencyKey: `host-${round}` }
      const waiting = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/${round}/ready`, headers: { cookie }, payload })
      expect(waiting.statusCode).toBe(200)
      if (waiting.json().state.phase === 'PREPARE') h.advance(30_000)
      const resolved = await state(h, id, cookie, 'player_1')
      expect(resolved).toMatchObject({ round, phase: round === 52 ? 'FINISHED' : 'REPORT' })
      const retry = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/${round}/ready`, headers: { cookie }, payload })
      expect(retry.statusCode).toBe(200)
      expect(retry.json().report.companyId).toBe('player_1')
      expect(rows(h, 'SELECT * FROM round_results WHERE match_id=? AND round=?', id, round)).toHaveLength(1)
      if (round < 52) {
        const ack = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/${round}/ack`, headers: { cookie }, payload: { round } })
        expect(ack.statusCode).toBe(200)
        expect(ack.json().state).toMatchObject({ round: round + 1, phase: 'PREPARE' })
      }
    }
    expect(h.takeovers).toHaveLength(52)
    expect(h.takeovers.every(row => row.companyIds.includes('player_2'))).toBe(true)
    const before = rows(h, 'SELECT * FROM round_results WHERE match_id=? AND round=52', id)
    const reports = await Promise.all(cookies.map(cookie => h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/52/report`, headers: { cookie } })))
    for (let i = 0; i < cookies.length; i++) {
      expect(reports[i]!.statusCode).toBe(200)
      expect(reports[i]!.json().report.companyId).toBe(`player_${i + 1}`)
      const ack = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/52/ack`, headers: { cookie: cookies[i]! }, payload: { round: 52 } })
      expect(ack.json().state).toMatchObject({ round: 52, phase: 'FINISHED', room: { status: 'FINISHED' } })
    }
    h.advance(1_000_000)
    expect(await state(h, id, cookie, 'player_1')).toMatchObject({ round: 52, phase: 'FINISHED' })
    expect((await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/53/report`, headers: { cookie } })).statusCode).toBe(400)
    expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/53/ack`, headers: { cookie }, payload: { round: 53 } })).statusCode).toBe(400)
    expect(rows(h, 'SELECT * FROM round_results WHERE match_id=? AND round=52', id)).toEqual(before)
    expect(rows(h, 'SELECT * FROM round_results WHERE match_id=?', id)).toHaveLength(52)
    expect(rows(h, 'SELECT * FROM round_reports WHERE match_id=?', id)).toHaveLength(104)
    expect(h.takeovers).toHaveLength(52)
  } finally { await h.app.close() }
}, 60_000)

it('takes over an offline seat in week 3 and accepts its commands after reconnect', async () => {
  const h = harness()
  try {
    const { id, cookies } = await setup(h, 2)
    for (let round = 1; round <= 2; round++) { await play(h, id, cookies, round); await reportsAndAck(h, id, cookies, round) }
    await draft(h, id, cookies[0]!, 'player_1', 3, 10500)
    h.advance(30_001)
    expect(await state(h, id, cookies[0]!, 'player_1')).toMatchObject({ phase: 'REPORT', round: 3 })
    expect(rows(h, 'SELECT * FROM ledger_entries WHERE match_id=? AND round=? AND company_id=?', id, 3, 'player_2').length).toBeGreaterThan(0)
    const ack = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/3/ack`, headers: { cookie: cookies[0]! }, payload: { round: 3 } })
    expect(ack.statusCode).toBe(200)
    expect(ack.json().state).toMatchObject({ phase: 'PREPARE', round: 4 })
    await play(h, id, cookies, 4)
    await reportsAndAck(h, id, cookies, 4)
    expect((await state(h, id, cookies[1]!, 'player_2')).company.policies.priceIndexBps).toBe(9500)
  } finally { await h.app.close() }
}, 60_000)

it('plays two weeks with eight humans and seven competitors each', async () => {
  const h = harness()
  try {
    const { id, cookies } = await setup(h, 8)
    for (let round = 1; round <= 2; round++) {
      // Public signals exist only after a week resolves (PROGRESS known limit), so check from week 2.
      if (round > 1) for (let i = 0; i < cookies.length; i++) expect((await state(h, id, cookies[i]!, `player_${i + 1}`)).competitors).toHaveLength(7)
      await play(h, id, cookies, round)
      await reportsAndAck(h, id, cookies, round)
    }
  } finally { await h.app.close() }
}, 60_000)

it('plays three weeks with one human and seven NPCs', async () => {
  const h = harness()
  try {
    const { id, cookies } = await setup(h, 1)
    for (let round = 1; round <= 3; round++) { await play(h, id, cookies, round); await reportsAndAck(h, id, cookies, round) }
    expect(await state(h, id, cookies[0]!, 'player_1')).toMatchObject({ phase: 'PREPARE', round: 4 })
  } finally { await h.app.close() }
}, 60_000)
