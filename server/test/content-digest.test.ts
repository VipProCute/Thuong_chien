import { afterEach, beforeEach, describe, expect, it, onTestFailed, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Pool } from 'pg'
import type { FastifyInstance, InjectOptions } from 'fastify'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import type { Content, OwnerMatchState } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { postgresDb, sqliteDb, type Db } from '../src/db.ts'
import { stateDigest } from '../src/state-digest.ts'

const pick = { regionId: 'industrial', categoryId: 'C07' }
const message = { error: { code: 'CONTENT_CHANGED', message: 'Nội dung trận đã thay đổi sau bản cập nhật; hãy tạo trận mới.' } }
const cookieOf = (header: unknown) => String(header).split(';')[0]!

for (const dialect of ['sqlite', 'postgres'] as const) {
  describe.skipIf(dialect === 'postgres' && !process.env.TC_TEST_PG_URL)(`${dialect} content pinning`, () => {
    let app: FastifyInstance
    let db: Db
    let dir: string
    let connectionString: string
    let schema: string
    let admin: Pool | undefined
    let content: Content
    let now: number
    let seed: number
    let week: number
    let loader: ReturnType<typeof vi.fn<(id: string) => Content>>

    function open() {
      db = dialect === 'sqlite' ? sqliteDb(join(dir, 'game.sqlite')) : postgresDb(connectionString)
      loader = vi.fn(() => content)
      app = buildServer({ db, dbPath: ':memory:', loadContent: loader, now: () => now,
        engine: { ...engine, createInitialState: (...args) => {
          seed = args[0].seed
          return engine.createInitialState(...args)
        } },
      })
    }
    async function restart() { await app.close(); open(); await app.ready() }
    async function snapshot() {
      const rows: Record<string, unknown> = {}
      for (const table of ['matches', 'rooms', 'room_seats', 'drafts', 'round_results', 'round_reports', 'ledger_entries', 'ready_requests']) {
        rows[table] = await db.all(`SELECT * FROM ${table} ORDER BY 1,2`)
      }
      return rows
    }
    async function expectChanged(options: InjectOptions) {
      const response = await app.inject(options)
      expect(response.statusCode).toBe(409)
      expect(response.json()).toEqual(message)
      expect(response.headers['cache-control']).toBe('private, no-store')
    }
    async function createPve() {
      const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: content.contentVersion } })
      expect(created.statusCode).toBe(200)
      const state: OwnerMatchState = created.json().state
      return { id: state.matchId, headers: { cookie: cookieOf(created.headers['set-cookie']) }, state }
    }
    async function startPve() {
      const match = await createPve()
      const started = await app.inject({ method: 'POST', url: `/api/matches/${match.id}/start`, headers: match.headers, payload: pick })
      expect(started.statusCode).toBe(200)
      return { ...match, state: started.json().state as OwnerMatchState }
    }

    beforeEach(async () => {
      now = 1_800_000_000_000; seed = 0; week = 1
      content = structuredClone(loadContent('an-phu-beta'))
      dir = mkdtempSync(join(tmpdir(), 'tc-content-digest-'))
      if (dialect === 'postgres') {
        admin = new Pool({ connectionString: process.env.TC_TEST_PG_URL })
        schema = `tc_content_${randomBytes(8).toString('hex')}`
        await admin.query(`CREATE SCHEMA ${schema}`)
        const url = new URL(process.env.TC_TEST_PG_URL!)
        url.searchParams.set('options', `${url.searchParams.get('options') ?? ''} -c search_path=${schema}`.trim())
        connectionString = url.toString()
      }
      open()
      onTestFailed(() => { console.error(`ERROR content-digest-${dialect} seed=${seed} week=${week}`) })
    })
    afterEach(async () => {
      vi.restoreAllMocks()
      try { await app?.close() }
      finally {
        if (admin) {
          try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`) }
          finally { await admin.end(); admin = undefined }
        }
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('ERROR pins creation and rejects changed economics on every PvE read/write without altering stored rows', async () => {
      const { id, headers, state } = await startPve()
      expect(await db.get('SELECT content_digest FROM matches WHERE id=?', id)).toEqual({ content_digest: stateDigest(content) })
      const base = `/api/matches/${id}`
      const draft = { round: 1, expectedVersion: state.version, idempotencyKey: 'draft', commands: [] }
      expect((await app.inject({ method: 'PUT', url: `${base}/rounds/1/draft`, headers, payload: draft })).statusCode).toBe(200)
      expect(loader).toHaveBeenCalledTimes(1)
      content.skus[0]!.wholesalePriceVnd += 1
      await restart()
      const before = await snapshot()
      for (const suffix of ['/state', '/content', '/rounds/1/draft/preview', '/rounds/1/report']) {
        await expectChanged({ method: 'GET', url: `${base}${suffix}`, headers })
      }
      await expectChanged({ method: 'POST', url: `${base}/start`, headers, payload: pick })
      await expectChanged({ method: 'PUT', url: `${base}/rounds/1/draft`, headers, payload: draft })
      await expectChanged({ method: 'POST', url: `${base}/rounds/1/ready`, headers, payload: { expectedVersion: state.version + 1, idempotencyKey: 'ready' } })
      await expectChanged({ method: 'POST', url: `${base}/next`, headers })
      now = state.phaseDeadline! + 1
      await expectChanged({ method: 'GET', url: `${base}/state`, headers })
      await expectChanged({ method: 'POST', url: `${base}/rounds/1/ready`, headers, payload: { expectedVersion: state.version + 1, idempotencyKey: 'late-ready' } })
      expect(await snapshot()).toEqual(before)
      expect(loader).toHaveBeenCalledTimes(1)
      const unauthorized = await app.inject({ method: 'GET', url: `${base}/state` })
      expect(unauthorized.statusCode).toBe(404)
    })

    it('ERROR resumes byte-identically with reordered content keys and resolves another round', async () => {
      const { id, headers, state } = await startPve()
      const base = `/api/matches/${id}`
      const ready = await app.inject({ method: 'POST', url: `${base}/rounds/1/ready`, headers, payload: { expectedVersion: state.version, idempotencyKey: 'ready-1' } })
      expect(ready.statusCode).toBe(200)
      const before = await snapshot()
      content = Object.fromEntries(Object.entries(content).reverse()) as Content
      await restart()
      const resumed = await app.inject({ method: 'GET', url: `${base}/state`, headers })
      expect(resumed.statusCode).toBe(200)
      expect(resumed.json().state).toEqual(ready.json().state)
      expect(await snapshot()).toEqual(before)
      const next = await app.inject({ method: 'POST', url: `${base}/next`, headers })
      expect(next.statusCode).toBe(200)
      week = 2
      const second = await app.inject({ method: 'POST', url: `${base}/rounds/2/ready`, headers, payload: { expectedVersion: next.json().state.version, idempotencyKey: 'ready-2' } })
      expect(second.statusCode).toBe(200)
      expect(second.json().state).toMatchObject({ round: 2, phase: 'REPORT' })
      expect(await db.get('SELECT COUNT(*) AS count FROM round_results WHERE match_id=?', id)).toEqual({ count: 2 })
      expect(loader).toHaveBeenCalledTimes(1)
    }, 30_000)

    it('ERROR migrates legacy rows, backfills on successful load once, and enforces the new pin', async () => {
      const { id, headers } = await createPve()
      const before = await db.get('SELECT state_json,config_json,version,updated_at FROM matches WHERE id=?', id)
      await db.exec('ALTER TABLE matches DROP COLUMN content_digest')
      await restart()
      expect(await db.get('SELECT content_digest FROM matches WHERE id=?', id)).toEqual({ content_digest: null })
      loader.mockImplementationOnce(() => { throw new Error('content unavailable') })
      expect((await app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers })).statusCode).toBe(500)
      expect(await db.get('SELECT content_digest FROM matches WHERE id=?', id)).toEqual({ content_digest: null })
      const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
      for (let i = 0; i < 2; i++) {
        expect((await app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers })).statusCode).toBe(200)
      }
      expect(await db.get('SELECT content_digest FROM matches WHERE id=?', id)).toEqual({ content_digest: stateDigest(content) })
      expect(await db.get('SELECT state_json,config_json,version,updated_at FROM matches WHERE id=?', id)).toEqual(before)
      expect(log.mock.calls).toEqual([['Legacy match content digest backfilled', { matchId: id, contentVersion: content.contentVersion }]])
      content.startingCashVnd += 1
      await restart()
      const pinned = await snapshot()
      await expectChanged({ method: 'POST', url: `/api/matches/${id}/start`, headers, payload: pick })
      expect(await snapshot()).toEqual(pinned)
    })

    it.each(['SETUP', 'PREPARE', 'REPORT'] as const)('ERROR protects PvP %s including room polling, barriers and presence', async phase => {
      const created = await app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: content.contentVersion, displayName: 'Host' } })
      expect(created.statusCode).toBe(200)
      const id: string = created.json().room.matchId
      const headers = { cookie: cookieOf(created.headers['set-cookie']) }
      const base = `/api/matches/${id}`
      expect((await app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers })).statusCode).toBe(200)
      expect(await db.get('SELECT content_digest FROM matches WHERE id=?', id)).toEqual({ content_digest: stateDigest(content) })
      let version = 0
      if (phase !== 'SETUP') {
        const started = await app.inject({ method: 'POST', url: `${base}/start`, headers, payload: pick })
        expect(started.statusCode).toBe(200)
        version = started.json().state.version
      }
      if (phase === 'REPORT') {
        const ready = await app.inject({ method: 'POST', url: `${base}/rounds/1/ready`, headers, payload: { expectedVersion: version, idempotencyKey: 'ready' } })
        expect(ready.statusCode).toBe(200)
        expect(ready.json().state.phase).toBe('REPORT')
      }
      content.startingCashVnd += 1
      now += 60_000
      await restart()
      const before = await snapshot()
      for (const url of [`/api/rooms/${id}`, `${base}/state`, `${base}/content`, `${base}/rounds/1/report`, `${base}/rounds/1/draft/preview`]) {
        await expectChanged({ method: 'GET', url, headers })
      }
      await expectChanged({ method: 'POST', url: `/api/rooms/${id}/start`, headers })
      await expectChanged({ method: 'POST', url: `${base}/start`, headers, payload: pick })
      await expectChanged({ method: 'PUT', url: `${base}/rounds/1/draft`, headers, payload: { round: 1, expectedVersion: version, idempotencyKey: 'draft', commands: [] } })
      await expectChanged({ method: 'POST', url: `${base}/rounds/1/ready`, headers, payload: { expectedVersion: version, idempotencyKey: 'ready' } })
      await expectChanged({ method: 'POST', url: `${base}/rounds/1/ack`, headers, payload: { round: 1 } })
      expect(await snapshot()).toEqual(before)
      expect(loader).toHaveBeenCalledTimes(1)
    }, 30_000)
  })
}
