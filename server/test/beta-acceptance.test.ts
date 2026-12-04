import { afterEach, expect, it, onTestFailed } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import {
  ApiErrorSchema, CreateMatchResponseSchema, GetReportResponseSchema, GetStateResponseSchema,
  MatchStateSchema, NextWeekResponseSchema, PutDraftResponseSchema, ReadyResponseSchema,
  RoomResponseSchema, StartMatchResponseSchema,
} from '@tc/contracts'
import type { Command, MatchState, OwnerMatchState } from '@tc/contracts'
import { buildServer, type ServerEngine } from '../src/app.ts'
import { sqliteDb } from '../src/db.ts'
import { stateDigest } from '../src/state-digest.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const seed = 329, now = 1_800_000_000_000
const pick = { regionId: 'industrial', categoryId: 'C07' }
const content = loadContent('an-phu-beta')
const sku = content.skus.find(row => row.categoryId === pick.categoryId)!
const supplier = content.suppliers.find(row => row.offers.some(offer => offer.skuId === sku.id))!
const supply = supplier.offers.find(row => row.skuId === sku.id)!
const cookieOf = (header: string | string[] | undefined) => {
  expect(header).toBeDefined()
  return (Array.isArray(header) ? header[0]! : header!).split(';')[0]!
}
function ok<T>(response: { statusCode: number; body: string; json(): unknown }, schema: { parse(value: unknown): T }): T {
  expect(response.statusCode, response.body).toBe(200)
  return schema.parse(response.json())
}

function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-beta-acceptance-')); dirs.push(dir)
  const dbPath = join(dir, 'save.sqlite')
  let week = 0, starts = 0
  const resolved: number[] = []
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
  const realEngine: ServerEngine = { ...engine,
    createInitialState: (config, data, players) => {
      config.seed = seed
      config.startWeekOfYear = data.scenarioStarts![0]!
      return engine.createInitialState(config, data, players)
    },
    setupPicks: (state, config, data, requested) => {
      const picks = engine.setupPicks(state, config, data, requested)
      // Constrain NPC placement only: exercise shared-sector competition without changing Beta economics.
      return config.mode === 'PVP' ? picks.map(row => state.companies.find(c => c.id === row.companyId)!.profile === 'PLAYER'
        ? row : { ...row, ...pick }) : picks
    },
    startMatch: (...args) => { starts++; return engine.startMatch(...args) },
    resolveWeek: (...args) => { resolved.push(args[0].round); return engine.resolveWeek(...args) },
  }
  const open = () => {
    const db = sqliteDb(dbPath)
    return { db, app: buildServer({ engine: realEngine, loadContent, db, dbPath, now: () => now }) }
  }
  const h = { ...open(), resolved, starts: () => starts, week: (value: number) => { week = value },
    restart: async () => { await h.app.close(); Object.assign(h, open()) },
  }
  return h
}
type Harness = ReturnType<typeof harness>
type Match = { id: string; cookies: string[]; pvp: boolean }
async function snapshot(h: Harness, id: string): Promise<MatchState> {
  const row = (await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!
  return MatchStateSchema.parse(JSON.parse(row.state_json))
}
async function read(h: Harness, m: Match, index: number) {
  return ok(await h.app.inject({ method: 'GET', url: `/api/matches/${m.id}/state`,
    headers: { cookie: m.cookies[index]! } }), GetStateResponseSchema).state
}
async function confirm(h: Harness, m: Match, index: number) {
  return ok(await h.app.inject({ method: 'POST', url: `/api/matches/${m.id}/start`,
    headers: { cookie: m.cookies[index]! }, payload: pick }), StartMatchResponseSchema).state
}
async function create(h: Harness, pvp: boolean): Promise<Match> {
  h.week(0)
  if (!pvp) {
    const response = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-beta', weeks: 52 } })
    const body = ok(response, CreateMatchResponseSchema)
    expect(body.state).toMatchObject({ phase: 'SETUP', round: 0, contentVersion: 'an-phu-beta', weeks: 52 })
    const m = { id: body.state.matchId, cookies: [cookieOf(response.headers['set-cookie'])], pvp }
    const rejected = await h.app.inject({ method: 'POST', url: `/api/matches/${m.id}/start`,
      headers: { cookie: m.cookies[0]! }, payload: { regionId: 'industrial', categoryId: 'C14' } })
    expect(rejected.statusCode).toBe(400)
    expect(ApiErrorSchema.parse(rejected.json()).error.code).toBe('INVALID_START')
    expect(await read(h, m, 0)).toEqual(body.state)
    expect(await confirm(h, m, 0)).toMatchObject({ phase: 'PREPARE', round: 1, company: pick })
    return m
  }
  const response = await h.app.inject({ method: 'POST', url: '/api/rooms',
    payload: { contentVersion: 'an-phu-beta', weeks: 52, displayName: 'Human 1' } })
  const room = ok(response, RoomResponseSchema).room
  const m = { id: room.matchId, cookies: [cookieOf(response.headers['set-cookie'])], pvp }
  for (let index = 1; index < 3; index++) {
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join',
      payload: { inviteCode: room.inviteCode, displayName: `Human ${index + 1}` } })
    expect(ok(joined, RoomResponseSchema).room.seats).toHaveLength(index + 1)
    m.cookies.push(cookieOf(joined.headers['set-cookie']))
  }
  expect(new Set(m.cookies).size).toBe(3)
  expect(ok(await h.app.inject({ method: 'POST', url: `/api/rooms/${m.id}/start`,
    headers: { cookie: m.cookies[0]! } }), RoomResponseSchema).room.status).toBe('SETUP')
  for (let confirmed = 0; confirmed < 2; confirmed++) {
    expect(await confirm(h, m, confirmed)).toMatchObject({ phase: 'SETUP', room: { yourPick: pick } })
    for (let index = 0; index < 3; index++) {
      const owner = await read(h, m, index)
      expect(owner.phase).toBe('SETUP')
      expect(owner.room?.yourPick).toEqual(index <= confirmed ? pick : undefined)
      expect(owner.competitors.every(row => row.regionId === null && row.categoryId === null)).toBe(true)
      const view = ok(await h.app.inject({ method: 'GET', url: `/api/rooms/${m.id}`,
        headers: { cookie: m.cookies[index]! } }), RoomResponseSchema).room
      expect(view.yourPick).toEqual(owner.room?.yourPick)
      expect(view.seats.every(row => Object.keys(row).sort().join(',') === 'connected,name,ready,you')).toBe(true)
    }
    expect(h.starts()).toBe(0)
  }
  await Promise.all([confirm(h, m, 2), confirm(h, m, 2), read(h, m, 0), read(h, m, 1)])
  const saved = await snapshot(h, m.id)
  expect(saved).toMatchObject({ phase: 'PREPARE', round: 1 })
  expect(saved.companies).toHaveLength(8)
  expect(saved.companies.filter(row => row.profile === 'PLAYER')).toHaveLength(3)
  expect(saved.companies.every(row => row.regionId === pick.regionId && row.categoryId === pick.categoryId)).toBe(true)
  expect(h.starts()).toBe(1)
  return m
}

function privateState(owner: OwnerMatchState, saved: MatchState, raw: unknown = { state: owner }, preview = false) {
  const ownId = owner.company.id
  if (!preview) expect(owner.company).toEqual(saved.companies.find(row => row.id === ownId))
  expect(owner.ledgerBalances).toEqual(saved.ledgerBalances.find(row => row.companyId === ownId))
  expect(owner.competitors).toEqual(saved.publicSignals.filter(row => row.companyId !== ownId))
  for (const key of ['purchaseOrders', 'gtOrders', 'receivables', 'payables'] as const) {
    expect(owner[key]).toEqual(saved[key].filter(row => row.companyId === ownId))
  }
  expect(owner.inventoryLots).toEqual(saved.inventoryLots.filter(row => row.owner.kind === 'COMPANY'
    ? row.owner.companyId === ownId : row.supplierCompanyId === ownId))
  if (!preview) expect(owner.tech!.company).toEqual(saved.techState!.companies.find(row => row.companyId === ownId))
  for (const key of ['dms', 'erp'] as const) {
    expect(owner[key]).toEqual(saved[`${key}State`]?.companies.find(row => row.companyId === ownId))
  }
  const text = JSON.stringify(raw)
  const { competitors: _signals, room: _room, marketNews: _news, ...privateRows } = owner
  const privateText = JSON.stringify(privateRows)
  for (const rival of saved.companies.filter(row => row.id !== ownId)) {
    expect(privateText).not.toContain(JSON.stringify(rival.id))
    if (![owner.company.cash, owner.ledgerBalances.balances.cash].includes(rival.cash)) {
      expect(text).not.toContain(`"cash":${rival.cash}`)
    }
    for (const lot of saved.inventoryLots.filter(row => row.owner.kind === 'COMPANY'
      ? row.owner.companyId === rival.id : row.supplierCompanyId === rival.id)) expect(text).not.toContain(JSON.stringify(lot.id))
    for (const offer of saved.techState!.companies.find(row => row.companyId === rival.id)!.shop.offers) {
      expect(text).not.toContain(JSON.stringify(offer.offerId))
    }
    expect(text).not.toContain(`draft-${rival.id}-`)
  }
}
function commands(index: number, week: number): Command[] {
  return [
    { type: 'PLACE_PO', supplierId: supplier.id, skuId: sku.id, qty: supply.moq * (index + 1) },
    { type: 'SET_PRICE_INDEX', indexBps: 9600 + index * 400 + week },
    ...(week === 1 ? [{ type: 'BUY_DIRECT_ACTIVE' as const, productId: ['misa_dms', 'viettel_dms', 'vnpt_dms'][index]!, equip: true }] : []),
    ...(week === 2 ? [{ type: 'SET_SALES_ASSIGNMENT' as const, assignments: [{ regionId: pick.regionId, headcount: index % 2 + 1 }] }] : []),
  ]
}
async function draft(h: Harness, m: Match, index: number, week: number) {
  const owner = await read(h, m, index), ownCommands = commands(index, week)
  const response = ok(await h.app.inject({ method: 'PUT', url: `/api/matches/${m.id}/rounds/${week}/draft`,
    headers: { cookie: m.cookies[index]! }, payload: { round: week, expectedVersion: owner.version,
      idempotencyKey: `draft-${owner.company.id}-${week}`, commands: ownCommands } }), PutDraftResponseSchema)
  expect(response.accepted).toEqual(ownCommands)
  expect(response.rejected).toEqual([])
  expect(response.draft.commands).toEqual(ownCommands)
  return response
}
async function ready(h: Harness, m: Match, index: number, week: number, version: number) {
  return ok(await h.app.inject({ method: 'POST', url: `/api/matches/${m.id}/rounds/${week}/ready`,
    headers: { cookie: m.cookies[index]! }, payload: { expectedVersion: version,
      idempotencyKey: `ready-${index}-${week}` } }), ReadyResponseSchema)
}

async function play(pvp: boolean, restart: boolean) {
  const h = harness()
  try {
    const m = await create(h, pvp)
    const roundDigests: string[] = [], reports: unknown[] = []
    const normalize = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll(m.id, 'same-match')) as unknown
    for (let week = 1; week <= 3; week++) {
      h.week(week)
      for (let index = 0; index < m.cookies.length; index++) await draft(h, m, index, week)
      const before = await snapshot(h, m.id)
      for (let index = 0; index < m.cookies.length; index++) {
        const preview = ok(await h.app.inject({ method: 'GET', url: `/api/matches/${m.id}/rounds/${week}/draft/preview`,
          headers: { cookie: m.cookies[index]! } }), GetStateResponseSchema).state
        privateState(preview, before, { state: preview }, true)
        if (week === 1) expect(preview.tech!.company.products).toMatchObject([{ productId: ['misa_dms', 'viettel_dms', 'vnpt_dms'][index] }])
        const owner = await read(h, m, index)
        privateState(owner, before)
        expect(await read(h, m, index)).toEqual(owner)
      }
      // Persist both unready drafts and one human's Ready commitment in the middle of PREPARE.
      if (pvp) expect((await ready(h, m, 0, week, before.version)).report).toBeNull()
      if (restart && week === 2) {
        const owners = await Promise.all(m.cookies.map((_, index) => read(h, m, index)))
        const stored = await h.db.get('SELECT * FROM matches WHERE id=?', m.id)
        const drafts = await h.db.all('SELECT * FROM drafts WHERE match_id=? ORDER BY round,company_id', m.id)
        const seats = await h.db.all('SELECT * FROM room_seats WHERE match_id=? ORDER BY company_id', m.id)
        await h.restart()
        expect(await h.db.get('SELECT * FROM matches WHERE id=?', m.id)).toEqual(stored)
        expect(await h.db.all('SELECT * FROM drafts WHERE match_id=? ORDER BY round,company_id', m.id)).toEqual(drafts)
        expect(await h.db.all('SELECT * FROM room_seats WHERE match_id=? ORDER BY company_id', m.id)).toEqual(seats)
        expect(stateDigest(await snapshot(h, m.id))).toBe(stateDigest(before))
        for (let index = 0; index < m.cookies.length; index++) expect(await read(h, m, index)).toEqual(owners[index])
      }
      const responses = await Promise.all(m.cookies.flatMap((_, index) => [
        ready(h, m, index, week, before.version), ready(h, m, index, week, before.version),
      ]).concat(m.cookies.map((_, index) => read(h, m, index).then(state => ({ state, report: null })))))
      const after = await snapshot(h, m.id)
      expect(after).toMatchObject({ phase: 'REPORT', round: week })
      expect(h.resolved).toEqual(Array.from({ length: week }, (_, i) => i + 1))
      for (const response of responses) privateState(response.state, response.state.phase === 'REPORT' ? after : before, response)
      const storedRound = (await h.db.get<{ state_digest: string; resolved_state_json: string }>(
        'SELECT state_digest,resolved_state_json FROM round_results WHERE match_id=? AND round=?', m.id, week))!
      const resolved = MatchStateSchema.parse(JSON.parse(storedRound.resolved_state_json))
      expect(storedRound.state_digest).toBe(stateDigest(resolved))
      roundDigests.push(stateDigest(normalize(resolved)))
      for (let index = 0; index < m.cookies.length; index++) {
        const owner = await read(h, m, index)
        privateState(owner, after)
        expect(owner.company.policies.priceIndexBps).toBe(9600 + index * 400 + week)
        expect(owner.tech!.company.products).toHaveLength(1)
        const inputs = (await h.db.get<{ commands_json: string }>(
          'SELECT commands_json FROM round_results WHERE match_id=? AND round=?', m.id, week))!
        expect(JSON.parse(inputs.commands_json)).toContainEqual({ companyId: owner.company.id,
          command: commands(index, week)[0] })
        const reportBody = ok(await h.app.inject({ method: 'GET', url: `/api/matches/${m.id}/rounds/${week}/report`,
          headers: { cookie: m.cookies[index]! } }), GetReportResponseSchema)
        expect(reportBody.report.companyId).toBe(owner.company.id)
        expect(reportBody.report.commandsDropped).not.toBe(true)
        expect(reportBody.report.competitors).toEqual(owner.competitors)
        const retry = await ready(h, m, index, week, before.version)
        privateState(retry.state, after, retry)
        expect(retry.report).toEqual(reportBody.report)
        reports.push(reportBody.report)
        expect(await read(h, m, index)).toEqual(owner)
      }
      expect(await h.db.get('SELECT COUNT(*) AS count FROM round_results WHERE match_id=?', m.id)).toEqual({ count: week })
      if (pvp) expect(await h.db.get('SELECT COUNT(*) AS count FROM round_reports WHERE match_id=?', m.id)).toEqual({ count: week * 3 })
      for (const cookie of m.cookies) {
        ok(await h.app.inject({ method: 'POST', url: pvp ? `/api/matches/${m.id}/rounds/${week}/ack` : `/api/matches/${m.id}/next?round=${week}`,
          headers: { cookie }, ...(pvp ? { payload: { round: week } } : {}) }), NextWeekResponseSchema)
      }
      expect(await snapshot(h, m.id)).toMatchObject({ phase: 'PREPARE', round: week + 1 })
    }
    expect(h.starts()).toBe(1)
    const final = await snapshot(h, m.id)
    for (let index = 0; index < m.cookies.length; index++) privateState(await read(h, m, index), final)
    const ledger = await h.db.all('SELECT tx_id,entry_json FROM ledger_entries WHERE match_id=? ORDER BY tx_id', m.id)
    return { finalDigest: stateDigest(normalize(final)), roundDigests, reports: normalize(reports), ledger: normalize(ledger) }
  } finally { await h.app.close() }
}

it.each([false, true])('M00 Beta HTTP three-week acceptance and mid-week restart parity (PvP=%s)', async pvp => {
  const uninterrupted = await play(pvp, false)
  const restarted = await play(pvp, true)
  expect(restarted).toEqual(uninterrupted)
}, 110_000)

it('M00 Beta populated private canaries never cross human owner state, preview or Ready', async () => {
  const h = harness()
  try {
    const m = await create(h, true)
    h.week(1)
    const saved = await snapshot(h, m.id)
    saved.dmsState = { companies: saved.companies.map(({ id }, index) => ({ companyId: id,
      salesAssignments: [], expansions: [], discounts: [{ outletId: `private-outlet-${id}`, skuId: sku.id, discountBps: 101 + index }],
    })).sort((a, b) => a.companyId.localeCompare(b.companyId)) }
    saved.erpState = { companies: saved.companies.map(({ id }, index) => ({ companyId: id,
      budget: { companyId: id, departments: [{ departmentId: `private-erp-${id}`, limitVnd: 9_876_501 + index, reservedVnd: 0 }] },
    })).sort((a, b) => a.companyId.localeCompare(b.companyId)) }
    for (const [index, company] of saved.companies.entries()) {
      company.cash = 432_109_801 + index
      const tech = saved.techState!.companies.find(row => row.companyId === company.id)!
      const product = content.tech!.products.filter(row => row.enabled && !['dms', 'erp', 'hrms'].includes(row.familyId)
        && !tech.shop.offers.some(offer => offer.status !== 'EMPTY' && offer.productId === row.id))[index]!
      tech.products = [{ productId: product.id, familyId: product.familyId, vendorId: product.vendorId,
        stars: 1, purchasePaymentsVnd: [1_234_501 + index], equipped: false, lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }]
    }
    // Projection-only canaries are never resolved: arbitrary private ids/amounts must not escape through another seat.
    await h.db.run('UPDATE matches SET state_json=? WHERE id=?', JSON.stringify(MatchStateSchema.parse(saved)), m.id)
    for (let index = 0; index < 3; index++) {
      const ownId = `player_${index + 1}`
      const commands: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: 9601 + index * 400 }]
      const body = ok(await h.app.inject({ method: 'PUT', url: `/api/matches/${m.id}/rounds/1/draft`,
        headers: { cookie: m.cookies[index]! }, payload: { round: 1, expectedVersion: saved.version,
          idempotencyKey: `draft-${ownId}-canary`, commands } }), PutDraftResponseSchema)
      expect(body.accepted).toEqual(commands)
      expect(body.rejected).toEqual([])
    }
    for (let index = 0; index < 3; index++) {
      const owner = await read(h, m, index)
      const preview = ok(await h.app.inject({ method: 'GET', url: `/api/matches/${m.id}/rounds/1/draft/preview`,
        headers: { cookie: m.cookies[index]! } }), GetStateResponseSchema).state
      for (const view of [owner, preview]) {
        privateState(view, saved)
        const text = JSON.stringify(view)
        for (const rival of saved.companies.filter(row => row.id !== view.company.id)) {
          expect(text).not.toContain(`private-outlet-${rival.id}`)
          expect(text).not.toContain(`private-erp-${rival.id}`)
          expect(text).not.toContain(String(saved.erpState!.companies.find(row => row.companyId === rival.id)!.budget!.departments[0]!.limitVnd))
          expect(text).not.toContain(JSON.stringify(saved.techState!.companies.find(row => row.companyId === rival.id)!.products[0]))
        }
      }
      if (index < 2) {
        const waiting = await ready(h, m, index, 1, saved.version)
        expect(waiting.report).toBeNull()
        privateState(waiting.state, saved, waiting)
      }
    }
    expect(h.resolved).toEqual([])
  } finally { await h.app.close() }
})
