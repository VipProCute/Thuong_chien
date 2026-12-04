import { afterEach, expect, it, onTestFailed } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { ApiErrorSchema, GetReportResponseSchema, GetStateResponseSchema, LedgerEntrySchema,
  PutDraftResponseSchema, ReadyResponseSchema, RoomResponseSchema } from '@tc/contracts'
import type { LedgerEntry, MatchState, OwnerMatchState, WeeklyReport } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { sqliteDb } from '../src/db.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const pick = { regionId: 'industrial', categoryId: 'C07' }
const card = { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'player_3' } as const
const cost = 8_000_000

// Select non-vacuous fixtures with the second attacker winning, using only the documented RNG streams.
function fixtureSeed(traced: boolean) {
  for (let seed = 1; seed <= 1000; seed++) {
    const order = (company: string) => engine.createRng(engine.seedFor(seed, `risk.cards.order:card_${company}_r8`, 8)).nextU32()
    const roll = (kind: string) => engine.createRng(engine.seedFor(seed, `risk.cards.${kind}:player_2:player_3:malware`, 8)).nextInt(10000)
    if (order('player_2') < order('player_1') && roll('success') < 7000 && (roll('trace') < 1000) === traced) return seed
  }
  throw new Error('ERROR no risk concurrency fixture seed=0 week=8')
}

function harness(seed: number) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-pvp-risk-')); dirs.push(dir)
  const dbPath = join(dir, 'game.sqlite'), db = sqliteDb(dbPath)
  let now = 1_800_000_000_000, week = 0
  const resolved: number[] = []
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
  const content = structuredClone(loadContent('an-phu-beta'))
  // Beta defaults keep risks off; enable only the mechanic under test, without changing its economics.
  content.riskSetup!.settings = { disruptionEnabled: true, cyberEnabled: false, hazardsEnabled: false, peace: false }
  const app = buildServer({ db, dbPath, now: () => now, loadContent: () => content, engine: { ...engine,
    createInitialState: (...args) => {
      args[0].seed = seed
      args[0].startWeekOfYear = content.scenarioStarts![0]!
      return engine.createInitialState(...args)
    },
    resolveWeek: (...args) => { week = args[0].round; resolved.push(week); return engine.resolveWeek(...args) },
  } })
  return { app, db, resolved, advance: (ms: number) => { now += ms } }
}
type Harness = ReturnType<typeof harness>
type Room = { id: string; cookies: string[] }
const companyId = (index: number) => `player_${index + 1}`
const cookieOf = (header: string | string[] | undefined) => {
  expect(header).toBeDefined()
  return (Array.isArray(header) ? header[0]! : header!).split(';')[0]!
}
async function snapshot(h: Harness, id: string): Promise<MatchState> {
  return JSON.parse((await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json)
}
async function ledger(h: Harness, id: string, round = 8): Promise<LedgerEntry[]> {
  const rows = await h.db.all<{ entry_json: string }>('SELECT entry_json FROM ledger_entries WHERE match_id=? AND round=? ORDER BY tx_id', id, round)
  return rows.map(row => LedgerEntrySchema.parse(JSON.parse(row.entry_json)))
}
function privateState(raw: unknown, index: number, saved: MatchState): OwnerMatchState {
  const owner = GetStateResponseSchema.parse(raw).state, ownId = companyId(index)
  expect(owner.company).toEqual(saved.companies.find(row => row.id === ownId))
  expect(owner.ledgerBalances).toEqual(saved.ledgerBalances.find(row => row.companyId === ownId))
  expect(owner.competitors).toEqual(saved.publicSignals.filter(row => row.companyId !== ownId))
  for (const key of ['purchaseOrders', 'gtOrders', 'receivables', 'payables'] as const) {
    expect(owner[key]).toEqual(saved[key].filter(row => row.companyId === ownId))
  }
  expect(owner.inventoryLots).toEqual(saved.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY'
    ? lot.owner.companyId === ownId : lot.supplierCompanyId === ownId))
  expect(owner.risk!.outgoingCards).toEqual(saved.riskState!.cardResolutions.filter(row => row.attackerCompanyId === ownId))
  expect(owner.risk!.traceNotices).toEqual(saved.riskState!.cardResolutions.filter(row => row.traced)
    .map(row => ({ round: row.round, attackerCompanyId: row.attackerCompanyId, cardId: row.cardId })))
  const text = JSON.stringify(raw)
  for (const rival of saved.companies.filter(row => row.id !== ownId)) {
    const tech = saved.techState!.companies.find(row => row.companyId === rival.id)!
    for (const offer of tech.shop.offers) expect(text).not.toContain(offer.offerId)
    for (const play of saved.riskState!.cardResolutions.filter(row => row.attackerCompanyId === rival.id && !row.traced)) {
      expect(text).not.toContain(play.id)
    }
    expect(text).not.toContain(`draft-${rival.id}-`)
  }
  return owner
}
async function state(h: Harness, r: Room, index: number) {
  const response = await h.app.inject({ method: 'GET', url: `/api/matches/${r.id}/state`, headers: { cookie: r.cookies[index]! } })
  expect(response.statusCode, response.body).toBe(200)
  return privateState(response.json(), index, await snapshot(h, r.id))
}
function submit(h: Harness, r: Room, index: number, version: number, key = `draft-${companyId(index)}-8`) {
  return h.app.inject({ method: 'PUT', url: `/api/matches/${r.id}/rounds/8/draft`, headers: { cookie: r.cookies[index]! },
    payload: { round: 8, expectedVersion: version, idempotencyKey: key, commands: [card] } })
}
function ready(h: Harness, r: Room, index: number, version: number, round = 8) {
  return h.app.inject({ method: 'POST', url: `/api/matches/${r.id}/rounds/${round}/ready`, headers: { cookie: r.cookies[index]! },
    payload: { expectedVersion: version, idempotencyKey: `ready-${companyId(index)}-${round}` } })
}
async function finish(h: Harness, r: Room, version: number, round: number) {
  const responses = await Promise.all(r.cookies.map((_, index) => ready(h, r, index, version, round)))
  for (const response of responses) {
    expect(response.statusCode, response.body).toBe(200)
    ReadyResponseSchema.parse(response.json())
  }
  expect((await snapshot(h, r.id)).phase).toBe('REPORT')
  expect(h.resolved).toEqual(Array.from({ length: round }, (_, index) => index + 1))
}
async function ack(h: Harness, r: Room, round: number) {
  for (const response of await Promise.all(r.cookies.map(cookie => h.app.inject({ method: 'POST',
    url: `/api/matches/${r.id}/rounds/${round}/ack`, headers: { cookie }, payload: { round } })))) {
    expect(response.statusCode, response.body).toBe(200)
    GetStateResponseSchema.parse(response.json())
  }
  expect(await snapshot(h, r.id)).toMatchObject({ phase: 'PREPARE', round: round + 1 })
}
async function weekEight(h: Harness): Promise<Room> {
  const created = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: 'an-phu-beta', displayName: 'Human 1', weeks: 52 } })
  expect(created.statusCode, created.body).toBe(200)
  const room = RoomResponseSchema.parse(created.json()).room
  const r = { id: room.matchId, cookies: [cookieOf(created.headers['set-cookie'])] }
  for (let i = 1; i < 8; i++) {
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: room.inviteCode, displayName: `Human ${i + 1}` } })
    expect(joined.statusCode, joined.body).toBe(200)
    r.cookies.push(cookieOf(joined.headers['set-cookie']))
  }
  expect(new Set(r.cookies).size).toBe(8)
  expect((await h.app.inject({ method: 'POST', url: `/api/rooms/${r.id}/start`, headers: { cookie: r.cookies[0]! } })).statusCode).toBe(200)
  for (const cookie of r.cookies) {
    const started = await h.app.inject({ method: 'POST', url: `/api/matches/${r.id}/start`, headers: { cookie }, payload: pick })
    expect(started.statusCode, started.body).toBe(200)
  }
  for (let round = 1; round < 8; round++) {
    await finish(h, r, (await snapshot(h, r.id)).version, round)
    await ack(h, r, round)
  }
  const saved = await snapshot(h, r.id)
  expect(saved.companies.every(row => row.profile === 'PLAYER')).toBe(true)
  expect(saved.riskState!.cardResolutions).toEqual([])
  expect(saved).toMatchObject({ round: 8, phase: 'PREPARE' })
  return r
}
function checkAccounting(before: MatchState, after: MatchState, entries: LedgerEntry[]) {
  const resolutions = after.riskState!.cardResolutions.filter(row => row.round === 8)
  expect(new Set(resolutions.map(row => row.id)).size).toBe(resolutions.length)
  for (const play of resolutions) {
    expect(play.chargedVnd).toBe(cost)
    const refunded = play.outcome === 'REFUNDED'
    expect(play.refundedVnd).toBe(refunded ? cost : 0)
    const debits = entries.filter(row => row.companyId === play.attackerCompanyId && row.cause === 'risk.card.cost')
    // Excess reservations are released before debit, not paid back via a second cash posting.
    expect(debits).toHaveLength(refunded ? 0 : 1)
    expect(debits.flatMap(row => row.lines).filter(row => row.account === 'cash')
      .reduce((sum, row) => sum + row.credit - row.debit, 0)).toBe(play.chargedVnd - play.refundedVnd)
    const fines = entries.filter(row => row.companyId === play.attackerCompanyId && row.cause === 'risk.card.trace')
    expect(fines).toHaveLength(play.traced ? 1 : 0)
    expect(fines.flatMap(row => row.lines).filter(row => row.account === 'logistics')
      .reduce((sum, row) => sum + row.debit, 0)).toBe(play.traced ? 3 * cost : 0)
    expect(entries.filter(row => row.companyId === play.attackerCompanyId && row.cause.startsWith('risk.card.'))
      .flatMap(row => row.lines).filter(row => row.account === 'cash')
      .reduce((sum, row) => sum + row.credit - row.debit, 0)).toBe(cost - play.refundedVnd + (play.traced ? 3 * cost : 0))
  }
  expect(entries.filter(row => row.cause === 'risk.card.cost')).toHaveLength(resolutions.filter(row => row.outcome !== 'REFUNDED').length)
  for (const company of before.companies) {
    const cashDelta = entries.filter(row => row.companyId === company.id).flatMap(row => row.lines)
      .filter(row => row.account === 'cash').reduce((sum, row) => sum + BigInt(row.debit) - BigInt(row.credit), 0n)
    const closing = after.companies.find(row => row.id === company.id)!.cash
    expect(BigInt(closing) - BigInt(company.cash)).toBe(cashDelta)
    expect(after.ledgerBalances.find(row => row.companyId === company.id)!.balances.cash).toBe(closing)
  }
}
async function reports(h: Harness, r: Room, saved: MatchState) {
  const all: WeeklyReport[] = []
  const traced = saved.riskState!.cardResolutions.filter(row => row.traced)
  for (let index = 0; index < r.cookies.length; index++) {
    await state(h, r, index)
    const response = await h.app.inject({ method: 'GET', url: `/api/matches/${r.id}/rounds/8/report`, headers: { cookie: r.cookies[index]! } })
    expect(response.statusCode, response.body).toBe(200)
    const report = GetReportResponseSchema.parse(response.json()).report
    expect(report.companyId).toBe(companyId(index))
    expect(report.kpi.cash).toBe(saved.companies[index]!.cash)
    expect(report.competitors).toEqual(saved.publicSignals.filter(row => row.companyId !== companyId(index)))
    expect(report.commandsDropped).not.toBe(true)
    const notices = report.marketNews!.filter(row => row.id.startsWith('risk_trace_'))
    expect(notices).toHaveLength(traced.length)
    for (const play of saved.riskState!.cardResolutions) {
      const name = saved.companies.find(row => row.id === play.attackerCompanyId)!.name
      expect(notices.some(row => row.text.includes(name))).toBe(play.traced)
    }
    for (const rival of saved.techState!.companies.filter(row => row.companyId !== companyId(index))) {
      for (const offer of rival.shop.offers) expect(response.body).not.toContain(offer.offerId)
    }
    all.push(report)
  }
  return all
}

it.each([false, true])('A02 concurrent HTTP cards refund once, preserve privacy and reverse identically (traced=%s)', async traced => {
  const seed = fixtureSeed(traced), outcomes: unknown[] = []
  for (const order of [[0, 1], [1, 0]]) {
    const h = harness(seed)
    try {
      const r = await weekEight(h), before = await snapshot(h, r.id), version = before.version
      const responses = await Promise.all([...order, ...order].map(index => submit(h, r, index, version)))
      for (const response of responses) {
        expect(response.statusCode, response.body).toBe(200)
        expect(PutDraftResponseSchema.parse(response.json())).toMatchObject({ accepted: [card], rejected: [], draft: { commands: [card] } })
      }
      expect(responses[0]!.json()).toEqual(responses[2]!.json())
      expect(responses[1]!.json()).toEqual(responses[3]!.json())
      expect(await h.db.all('SELECT company_id FROM drafts WHERE match_id=? AND round=8', r.id)).toHaveLength(2)
      for (let index = 0; index < 8; index++) {
        const preview = await h.app.inject({ method: 'GET', url: `/api/matches/${r.id}/rounds/8/draft/preview`, headers: { cookie: r.cookies[index]! } })
        expect(preview.statusCode, preview.body).toBe(200)
        privateState(preview.json(), index, before)
      }
      expect(await snapshot(h, r.id)).toEqual(before)
      expect(await ledger(h, r.id)).toEqual([])
      await finish(h, r, version, 8)
      const saved = await snapshot(h, r.id), entries = await ledger(h, r.id)
      expect(saved.riskState!.cardResolutions).toEqual([
        expect.objectContaining({ attackerCompanyId: 'player_2', targetCompanyId: 'player_3', outcome: 'SUCCEEDED', traced }),
        expect.objectContaining({ attackerCompanyId: 'player_1', targetCompanyId: 'player_3', outcome: 'REFUNDED', traced: false }),
      ])
      const incidents = saved.riskState!.companies.find(row => row.companyId === 'player_3')!.incidents.filter(row => row.source.kind === 'CARD')
      expect(incidents).toHaveLength(1)
      expect(incidents[0]!.lostVolumePacks).toBeGreaterThan(0)
      checkAccounting(before, saved, entries)
      const allReports = await reports(h, r, saved)
      for (const [index, response] of (await Promise.all(r.cookies.flatMap((_, index) => [ready(h, r, index, version), ready(h, r, index, version)]))).entries()) {
        expect(response.statusCode, response.body).toBe(200)
        const ownerIndex = Math.floor(index / 2), body = ReadyResponseSchema.parse(response.json())
        privateState({ state: body.state }, ownerIndex, saved)
        expect(body.report).toEqual(allReports[ownerIndex])
      }
      for (const response of await Promise.all(order.map(index => submit(h, r, index, version)))) {
        expect(response.statusCode).toBe(409)
        expect(ApiErrorSchema.parse(response.json()).error.code).toBe('ALREADY_READY')
      }
      expect(await snapshot(h, r.id)).toEqual(saved)
      expect(await ledger(h, r.id)).toEqual(entries)
      expect(await h.db.all('SELECT round FROM round_results WHERE match_id=? AND round=8', r.id)).toHaveLength(1)
      expect(await h.db.all('SELECT company_id FROM round_reports WHERE match_id=? AND round=8', r.id)).toHaveLength(8)
      // Match ids are generated by the HTTP API; every other resolved byte must agree.
      outcomes.push(JSON.parse(JSON.stringify({ saved, entries, allReports }).replaceAll(r.id, 'same-match')))
    } finally { await h.app.close() }
  }
  expect(outcomes[1]).toEqual(outcomes[0])
}, 120_000)

it.each(['draft-ready', 'ready-draft', 'draft-deadline', 'deadline-draft'] as const)(
  'A02 HTTP submit versus %s is applied once or clearly rejected, never carried forward', async race => {
    const h = harness(fixtureSeed(false))
    try {
      const r = await weekEight(h), version = (await snapshot(h, r.id)).version
      // Keep all humans connected at the boundary so NPC takeover cannot mask a lost card.
      h.advance(21_000)
      for (let index = 0; index < 8; index++) await state(h, r, index)
      for (let index = 1; index < 8; index++) {
        const response = await ready(h, r, index, version)
        expect(response.statusCode, response.body).toBe(200)
        expect(ReadyResponseSchema.parse(response.json()).report).toBeNull()
      }
      h.advance(race.includes('deadline') ? 9_000 : 8_999)
      const before = await snapshot(h, r.id)
      const lock = () => race.includes('deadline')
        ? h.app.inject({ method: 'GET', url: `/api/matches/${r.id}/state`, headers: { cookie: r.cookies[7]! } })
        : ready(h, r, 0, version)
      const draftFirst = race.startsWith('draft')
      const responses = await Promise.all(draftFirst ? [submit(h, r, 0, version), lock()] : [lock(), submit(h, r, 0, version)])
      const submitted = responses[draftFirst ? 0 : 1]!, locked = responses[draftFirst ? 1 : 0]!
      expect(locked.statusCode, locked.body).toBe(200)
      const accepted = race === 'draft-ready'
      expect(submitted.statusCode, submitted.body).toBe(accepted ? 200 : 409)
      if (accepted) expect(PutDraftResponseSchema.parse(submitted.json())).toMatchObject({ accepted: [card], rejected: [] })
      else expect(ApiErrorSchema.parse(submitted.json()).error).toMatchObject({
        code: race.includes('deadline') ? 'WRONG_PHASE' : 'ALREADY_READY', message: expect.any(String),
      })
      const saved = await snapshot(h, r.id), entries = await ledger(h, r.id)
      expect(saved.phase).toBe('REPORT')
      expect(saved.riskState!.cardResolutions).toHaveLength(accepted ? 1 : 0)
      expect(entries.filter(row => row.cause === 'risk.card.cost')).toHaveLength(accepted ? 1 : 0)
      if (accepted) expect(saved.riskState!.cardResolutions[0]).toMatchObject({ attackerCompanyId: 'player_1', round: 8, refundedVnd: 0 })
      checkAccounting(before, saved, entries)
      const body = race.includes('deadline') ? locked.json() : { state: ReadyResponseSchema.parse(locked.json()).state }
      privateState(body, race.includes('deadline') ? 7 : 0, saved)
      await reports(h, r, saved)
      expect(h.resolved).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
      await ack(h, r, 8)
      const next = await snapshot(h, r.id)
      const retry = await ready(h, r, 0, version)
      expect(retry.statusCode, retry.body).toBe(200)
      expect(ReadyResponseSchema.parse(retry.json()).report?.companyId).toBe('player_1')
      const duplicate = await submit(h, r, 0, version)
      expect(duplicate.statusCode).toBe(accepted ? 200 : 409)
      if (accepted) expect(duplicate.json()).toEqual(submitted.json())
      else expect(ApiErrorSchema.parse(duplicate.json()).error.code).toBe('WRONG_PHASE')
      const late = await submit(h, r, 0, version, 'new-late-card')
      expect(late.statusCode).toBe(409)
      expect(ApiErrorSchema.parse(late.json()).error.code).toBe('WRONG_PHASE')
      expect(await snapshot(h, r.id)).toEqual(next)
      expect(await ledger(h, r.id)).toEqual(entries)
      await finish(h, r, next.version, 9)
      expect((await snapshot(h, r.id)).riskState!.cardResolutions).toEqual(saved.riskState!.cardResolutions)
      expect((await ledger(h, r.id, 9)).filter(row => row.cause === 'risk.card.cost')).toEqual([])
      expect(await h.db.all('SELECT round FROM round_results WHERE match_id=? AND round=8', r.id)).toHaveLength(1)
    } finally { await h.app.close() }
  }, 120_000)
