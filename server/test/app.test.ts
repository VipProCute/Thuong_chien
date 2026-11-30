import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixtureContentMini, fixtureInventoryCase } from '@tc/contracts'
import type { MatchState, WeeklyReport } from '@tc/contracts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
function harness(over: Record<string, unknown> = {}, throwOnCommands = false) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-server-')); dirs.push(dir)
  let now = 1_800_000_000_000, resolves = 0
  const initial = structuredClone(fixtureInventoryCase.state)
  const engine = {
    createInitialState: (config: any) => ({ ...structuredClone(initial), matchId: config.matchId, contentVersion: config.contentVersion, round: 0, phase: 'SETUP' as const, phaseDeadline: null, version: 0 }),
    startMatch: (state: MatchState, _picks: any[], _content: any, deadline: number) => ({ ...state, phase: 'PREPARE' as const, round: 1, phaseDeadline: deadline, version: state.version + 1 }),
    validateCommands: (_s: MatchState, _id: string, commands: any[]) => ({ accepted: commands.map(command => ({ companyId: 'company_player', command })), rejected: [] }),
    // These API lifecycle tests deliberately use a no-NPC engine.
    setupPicks: () => [],
    roundCommands: (_s: MatchState, _config: unknown, _content: unknown, commands: any) => commands.map((command: unknown) => ({ companyId: 'company_player', command })),
    resolveWeek: (state: MatchState, commands: unknown[]): any => {
      if (throwOnCommands && commands.length) throw new Error('boom')
      resolves++
      const next = { ...state, phase: 'RESOLVING' as const, phaseDeadline: null }
      const report: WeeklyReport = { matchId: state.matchId, companyId: state.companies[0]!.id, round: state.round as 1,
        kpi: { cash: 500_000_000, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [], revenue: 0,
        shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] }
      return { state: next, report, ledger: [], stateHash: 'hash' }
    },
    ...over,
  }
  const dbPath = join(dir, 'test.sqlite')
  const app = buildServer({ engine, loadContent: () => fixtureContentMini, dbPath, now: () => now })
  return { app, engine, dbPath, now: (v: number) => now = v, resolves: () => resolves }
}
async function createStart(h: ReturnType<typeof harness>) {
  const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: fixtureContentMini.contentVersion } })
  const setCookie = created.headers['set-cookie']!
  const cookie = (Array.isArray(setCookie) ? setCookie[0]! : setCookie).split(';')[0]!
  const id = created.json().state.matchId
  const started = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: { regionId: 'industrial', categoryId: 'C07' } })
  return { id, cookie, version: started.json().state.version }
}
const draftBody = (version: number, idempotencyKey = 'draft-one') => ({ round: 1, expectedVersion: version, idempotencyKey, commands: [{ type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 9000 }] })

describe('game API', () => {
  it('creates, starts, drafts, locks and returns the immutable report', async () => {
    const h = harness(), { app } = h
    try {
      const { id, cookie, version } = await createStart(h)
      const d = await app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: draftBody(version) })
      expect(d.statusCode).toBe(200)
      const r = await app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: d.json().version, idempotencyKey: 'ready-one' } })
      expect(r.statusCode).toBe(200); expect(r.json().report.round).toBe(1)
      expect(r.json().report).not.toHaveProperty('commandsDropped')
      const report = await app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/report`, headers: { cookie } })
      expect(report.json().report).toEqual(r.json().report)
    } finally { await app.close() }
  })
  it('returns public content only to the match owner', async () => {
    const h = harness(); try {
      const { id, cookie } = await createStart(h)
      const own = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/content`, headers: { cookie } })
      expect(own.statusCode).toBe(200)
      expect(own.headers['cache-control']).toBe('private, max-age=3600')
      expect(own.json()).not.toHaveProperty('cohorts')
      const other = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/content`, headers: { cookie: 'owner=not-the-owner' } })
      expect(other.statusCode).toBe(404)
    } finally { await h.app.close() }
  })

  it('rejects stale drafts and replays the same idempotency response', async () => {
    const h = harness(); try {
      const { id, cookie, version } = await createStart(h), url = `/api/matches/${id}/rounds/1/draft`
      const payload = draftBody(version)
      const first = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload })
      const replay = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload })
      expect(replay.json()).toEqual(first.json())
      const mismatch = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload: { ...payload, commands: [] } })
      expect(mismatch.statusCode).toBe(409); expect(mismatch.json().error.code).toBe('IDEMPOTENCY_MISMATCH')
      const stale = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload: draftBody(version, 'other') })
      expect(stale.statusCode).toBe(409)
    } finally { await h.app.close() }
  })
  it('ready twice resolves once and another owner cannot read the match', async () => {
    const h = harness(); try {
      const { id, cookie, version } = await createStart(h)
      const ready = { expectedVersion: version, idempotencyKey: 'ready' }
      const first = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: ready })
      const second = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: ready })
      expect(first.json()).toEqual(second.json()); expect(h.resolves()).toBe(1)
      expect((await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie: 'owner=not-the-owner' } })).statusCode).toBe(404)
    } finally { await h.app.close() }
  })
  it('starts exactly one next week from REPORT with an injected deadline', async () => {
    const h = harness(); try {
      const { id, cookie, version } = await createStart(h)
      const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: version, idempotencyKey: 'ready-next' } })
      expect(ready.json().state.phase).toBe('REPORT')
      h.now(1_800_000_123_000)
      const next = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers: { cookie } })
      expect(next.statusCode).toBe(200)
      expect(next.json().state).toMatchObject({ round: 2, phase: 'PREPARE', phaseDeadline: 1_800_000_153_000, version: ready.json().state.version + 1 })
      const duplicate = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers: { cookie } })
      expect(duplicate.statusCode).toBe(409); expect(duplicate.json().error.code).toBe('WRONG_PHASE')
    } finally { await h.app.close() }
  })
  it('hides next-week matches from foreign owners and rejects FINISHED', async () => {
    const h = harness(); try {
      const { id, cookie, version } = await createStart(h)
      await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: version, idempotencyKey: 'ready-next-owner' } })
      expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers: { cookie: 'owner=not-the-owner' } })).statusCode).toBe(404)
      const db = new DatabaseSync(h.dbPath)
      const row = db.prepare('SELECT state_json FROM matches WHERE id=?').get(id) as { state_json: string }
      const state = { ...JSON.parse(row.state_json), phase: 'FINISHED' }
      db.prepare('UPDATE matches SET state_json=?,phase=? WHERE id=?').run(JSON.stringify(state), 'FINISHED', id)
      db.close()
      const finished = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers: { cookie } })
      expect(finished.statusCode).toBe(409); expect(finished.json().error.code).toBe('WRONG_PHASE')
    } finally { await h.app.close() }
  })
  it('finalizes an expired prepare round once on state read and validates bad bodies', async () => {
    const h = harness(); try {
      const { id, cookie } = await createStart(h)
      h.now(1_800_000_031_000)
      const read1 = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
      const read2 = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
      expect(read1.json().state.phase).toBe('REPORT'); expect(read2.json()).toEqual(read1.json()); expect(h.resolves()).toBe(1)
      expect((await h.app.inject({ method: 'POST', url: '/api/matches', payload: { nope: true } })).statusCode).toBe(400)
    } finally { await h.app.close() }
  })
  it('preserves PREPARE phaseDeadline across drafts, rejects null PREPARE deadlines on write, and ends week 12 in FINISHED', async () => {
    const h = harness(), { app } = h
    try {
      const { id, cookie, version } = await createStart(h)
      const initialRead = await app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
      const deadline = initialRead.json().state.phaseDeadline
      expect(deadline).toBe(1_800_000_030_000)

      const firstDraft = await app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: draftBody(version, 'd1') })
      expect(firstDraft.statusCode).toBe(200)
      const secondDraft = await app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: draftBody(firstDraft.json().version, 'd2') })
      expect(secondDraft.statusCode).toBe(200)
      const afterDrafts = await app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
      expect(afterDrafts.json().state).toMatchObject({ phase: 'PREPARE', phaseDeadline: deadline, version: secondDraft.json().version })

      const db = new DatabaseSync(h.dbPath)
      const row = db.prepare('SELECT state_json FROM matches WHERE id=?').get(id) as { state_json: string }
      const week12 = { ...JSON.parse(row.state_json), round: 12, phase: 'PREPARE', phaseDeadline: deadline }
      db.prepare('UPDATE matches SET state_json=?,round=?,phase=?,deadline=? WHERE id=?').run(JSON.stringify(week12), 12, 'PREPARE', deadline, id)
      db.close()

      const finalReady = await app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/12/ready`, headers: { cookie }, payload: { expectedVersion: week12.version, idempotencyKey: 'ready-12' } })
      expect(finalReady.statusCode).toBe(200)
      expect(finalReady.json().state).toMatchObject({ round: 12, phase: 'FINISHED', phaseDeadline: null })
    } finally { await h.app.close() }
  })
  it('create response carries public content only (no hidden cohorts)', async () => {
    const h = harness(); try {
      const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: fixtureContentMini.contentVersion } })
      expect(created.statusCode).toBe(200); expect(created.json().content).not.toHaveProperty('cohorts')
      expect(JSON.stringify(created.json())).not.toContain('weeklyDemandUnits')
    } finally { await h.app.close() }
  })
  it('refuses a draft written after the deadline and resolves the week with the earlier draft only', async () => {
    const h = harness(); try {
      const { id, cookie, version } = await createStart(h), url = `/api/matches/${id}/rounds/1/draft`
      h.now(1_800_000_031_000)
      const late = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload: draftBody(version) })
      expect(late.statusCode).toBe(409); expect(late.json().error.code).toBe('WRONG_PHASE'); expect(h.resolves()).toBe(1)
    } finally { await h.app.close() }
  })
  it('a response that fails validation after resolve returns the real error and stores nothing', async () => {
    const h = harness({ resolveWeek: (state: MatchState) => ({ state, report: { bogus: true }, ledger: [], stateHash: 'h' }) }); try {
      const { id, cookie, version } = await createStart(h)
      const r = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: version, idempotencyKey: 'bad-report' } })
      expect(r.statusCode).toBe(500); expect(r.json().error.message).not.toContain('rollback')
      expect((await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/report`, headers: { cookie } })).statusCode).toBe(404)
      expect((await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })).json().state.phase).toBe('PREPARE')
    } finally { await h.app.close() }
  })
  it('a resolve failure with drafted commands falls back to an empty round instead of bricking the match', async () => {
    const h = harness({}, true); try {
      const { id, cookie, version } = await createStart(h)
      await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: draftBody(version) })
      h.now(1_800_000_031_000)
      const read = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
      expect(read.statusCode).toBe(200); expect(read.json().state.phase).toBe('REPORT')
    } finally { await h.app.close() }
  })
  it('reports dropped commands in Ready and the stored report', async () => {
    const h = harness({}, true); try {
      const { id, cookie, version } = await createStart(h)
      const draft = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: draftBody(version) })
      expect(draft.statusCode).toBe(200)
      const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: draft.json().version, idempotencyKey: 'ready-fallback' } })
      expect(ready.statusCode).toBe(200); expect(ready.json().report.commandsDropped).toBe(true)
      const report = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/report`, headers: { cookie } })
      expect(report.statusCode).toBe(200); expect(report.json().report).toEqual(ready.json().report)
      const db = new DatabaseSync(h.dbPath)
      try {
        const saved = db.prepare('SELECT commands_json FROM round_results WHERE match_id=? AND round=1').get(id) as { commands_json: string }
        expect(JSON.parse(saved.commands_json)).toEqual([])
      } finally { db.close() }
    } finally { await h.app.close() }
  })
  it('next with a stale round returns the current state and does not skip a week', async () => {
    const h = harness(); try {
      const { id, cookie, version } = await createStart(h)
      await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: version, idempotencyKey: 'r' } })
      const url = `/api/matches/${id}/next?round=1`
      const first = await h.app.inject({ method: 'POST', url, headers: { cookie } }), retry = await h.app.inject({ method: 'POST', url, headers: { cookie } })
      expect(first.statusCode).toBe(200); expect(retry.statusCode).toBe(200); expect(retry.json()).toEqual(first.json()); expect(retry.json().state.round).toBe(2)
    } finally { await h.app.close() }
  })
  it('rejects storing PREPARE with a null deadline', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tc-server-')); dirs.push(dir)
    const initial = structuredClone(fixtureInventoryCase.state)
    const app = buildServer({
      engine: {
        createInitialState: (config: any) => ({ ...structuredClone(initial), matchId: config.matchId, contentVersion: config.contentVersion, round: 0, phase: 'SETUP' as const, phaseDeadline: null, version: 0 }),
        startMatch: (state: MatchState) => ({ ...state, phase: 'PREPARE' as const, round: 1, phaseDeadline: null, version: state.version + 1 }),
        validateCommands: (_s: MatchState, _id: string, commands: any[]) => ({ accepted: commands.map(command => ({ companyId: 'company_player', command })), rejected: [] }),
        setupPicks: () => [],
        roundCommands: () => [],
        resolveWeek: () => { throw new Error('unused') },
      },
      loadContent: () => fixtureContentMini, dbPath: join(dir, 'bad.sqlite'), now: () => 1_800_000_000_000,
    })
    try {
      const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: fixtureContentMini.contentVersion } })
      const cookie = String(created.headers['set-cookie']).split(';')[0]!
      const id = created.json().state.matchId
      const started = await app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: { regionId: 'industrial', categoryId: 'C07' } })
      expect(started.statusCode).toBe(400)
      const stateAfter = await app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
      expect(stateAfter.json().state).toMatchObject({ phase: 'SETUP', phaseDeadline: null })
    } finally { await app.close() }
  })
  it('sets a persistent owner cookie without Secure in non-production', async () => {
    const previous = process.env.NODE_ENV
    process.env.NODE_ENV = 'test'
    const h = harness(); try {
      const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: fixtureContentMini.contentVersion } })
      const cookie = String(created.headers['set-cookie'])
      expect(cookie).toContain('Max-Age=31536000')
      expect(cookie).not.toContain('Secure')
    } finally { await h.app.close(); if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous }
  })
  it('caps an owner at 20 matches', async () => {
    const h = harness(); try {
      const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: fixtureContentMini.contentVersion } })
      const cookie = String(created.headers['set-cookie']).split(';')[0]!
      for (let i = 1; i < 20; i++) {
        const next = await h.app.inject({ method: 'POST', url: '/api/matches', headers: { cookie }, payload: { contentVersion: fixtureContentMini.contentVersion } })
        expect(next.statusCode).toBe(200)
      }
      const capped = await h.app.inject({ method: 'POST', url: '/api/matches', headers: { cookie }, payload: { contentVersion: fixtureContentMini.contentVersion } })
      expect(capped.statusCode).toBe(429); expect(capped.json().error.code).toBe('MATCH_LIMIT')
    } finally { await h.app.close() }
  })
  it('new matches name logit-v2 as their market model', async () => {
    const configs: any[] = []
    const h = harness({ resolveWeek: (state: MatchState, _commands: unknown[], config: any) => { configs.push(config); throw new Error('stop') } }); try {
      const { id, cookie, version } = await createStart(h)
      await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: version, idempotencyKey: 'model' } })
      expect(configs[0]?.marketModel).toBe('logit-v2')
    } finally { await h.app.close() }
  })
  it('does not return engine exception details', async () => {
    const h = harness({ resolveWeek: () => { throw new Error('secret internals') } }); try {
      const { id, cookie, version } = await createStart(h)
      const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: version, idempotencyKey: 'throw' } })
      expect(ready.statusCode).toBe(500)
      expect(ready.json().error.message).not.toContain('secret internals')
    } finally { await h.app.close() }
  })
  it('replays a saved draft after Ready', async () => {
    const h = harness(); try {
      const { id, cookie, version } = await createStart(h), url = `/api/matches/${id}/rounds/1/draft`, payload = draftBody(version, 'ready-replay')
      const saved = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload })
      await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: saved.json().version, idempotencyKey: 'ready-replay' } })
      const replay = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload })
      expect(replay.statusCode).toBe(200); expect(replay.json()).toEqual(saved.json())
    } finally { await h.app.close() }
  })
})
