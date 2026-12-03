import { afterEach, beforeEach, describe, expect, it, onTestFailed } from 'vitest'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Pool } from 'pg'
import type { FastifyInstance } from 'fastify'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { ContentSchema, MatchConfigSchema, MatchStateSchema, WeeklyReportSchema } from '@tc/contracts'
import type { Command, MatchState } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { postgresDb, sqliteDb, type Db } from '../src/db.ts'
import { stateDigest, verifyRoundIntegrity } from '../src/state-digest.ts'

const now = 1_800_000_000_000
const seed = 212
const betaSlices = ['techState', 'channelsState', 'riskState', 'sectorState', 'researchState',
  'financeState', 'dmsState', 'erpState', 'hrmsState', 'marketMemory', 'scoring'] as const

function loadMatchContent(version: string) {
  const content = loadContent(version)
  // T300's authored risk terms are dormant until the scenario opts in.
  return version === 'an-phu-beta' ? ContentSchema.parse({ ...content, riskSetup: { ...content.riskSetup,
    settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false },
  } }) : content
}

type SavedRound = {
  round: number; state_hash: string; state_digest: string; resolved_state_json: string
  prepare_state_json: string; commands_json: string; report_json: string
}

for (const dialect of ['sqlite', 'postgres'] as const) {
  describe.skipIf(dialect === 'postgres' && !process.env.TC_TEST_PG_URL)(`${dialect} crash-resume`, () => {
    let db: Db
    let api: FastifyInstance | undefined
    let dir: string | undefined
    let admin: Pool | undefined
    let schema: string
    let connectionString: string
    let week: number
    let failWrite: boolean
    let stagedLedgerCount: number

    beforeEach(async () => {
      week = 0; failWrite = false; stagedLedgerCount = 0
      onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
      if (dialect === 'postgres') {
        // Use postgres.test.ts's isolated-schema fixture and the production Db adapter.
        admin = new Pool({ connectionString: process.env.TC_TEST_PG_URL })
        schema = `tc_test_${randomBytes(8).toString('hex')}`
        await admin.query(`CREATE SCHEMA ${schema}`)
        const url = new URL(process.env.TC_TEST_PG_URL!)
        url.searchParams.set('options', `${url.searchParams.get('options') ?? ''} -c search_path=${schema}`.trim())
        connectionString = url.toString()
      } else {
        dir = mkdtempSync(join(tmpdir(), 'tc-crash-resume-'))
      }
      open()
    })
    afterEach(async () => {
      try { if (api) await api.close() }
      finally {
        if (admin) {
          try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`) }
          finally { await admin.end(); admin = undefined }
        }
        if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
      }
    })

    function open() {
      db = dialect === 'postgres' ? postgresDb(connectionString) : sqliteDb(join(dir!, 'save.sqlite'))
      const faultDb: Db = { ...db, tx: work => db.tx(t => work({ ...t, async run(sql, ...args) {
        await t.run(sql, ...args)
        if (failWrite && sql.startsWith('UPDATE matches SET state_json=')) {
          failWrite = false
          stagedLedgerCount = (await t.get<{ count: number }>('SELECT COUNT(*) AS count FROM ledger_entries'))!.count
          throw new Error('injected crash after round, ledger and state writes')
        }
      } })) }
      api = buildServer({ engine: { ...engine, setupPicks: (state, config, content, pick) => {
        // The authored warehouse-hazard scenario requires industrial warehouses for every seat.
        return config.contentVersion === 'an-phu-beta'
          ? state.companies.map(company => ({ companyId: company.id, regionId: 'industrial', categoryId: 'C07' }))
          : engine.setupPicks(state, config, content, pick)
      } }, loadContent: loadMatchContent, db: faultDb, dbPath: ':memory:', now: () => now })
    }

    async function reopen() {
      await api!.close() // onClose also closes the database/pool, not just the HTTP app.
      api = undefined
      open()
      await api!.ready()
    }

    async function savedState(id: string) {
      return (await db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json
    }

    async function start(legacy = false) {
      const contentVersion = legacy ? 'an-phu-m1' : 'an-phu-beta'
      const created = await api!.inject({ method: 'POST', url: '/api/matches', payload: {
        contentVersion, weeks: legacy ? 12 : 52,
      } })
      expect(created.statusCode).toBe(200)
      const id = created.json().state.matchId as string
      const cookie = String(created.headers['set-cookie']).split(';')[0]!
      const saved = (await db.get<{ config_json: string; state_json: string }>(
        'SELECT config_json,state_json FROM matches WHERE id=?', id))!
      const config = MatchConfigSchema.parse(legacy ? {
        matchId: id, seed, contentVersion, weeks: 12, prepareSeconds: 30, mode: 'STANDARD_PVE',
        // Missing stateRules is v1; the schema deliberately has no explicit 'v1' value.
      } : { ...JSON.parse(saved.config_json), seed, startWeekOfYear: 1 })
      const content = loadMatchContent(contentVersion)
      const players = MatchStateSchema.parse(JSON.parse(saved.state_json)).companies.map(({ id, name, profile }) => ({ id, name, profile }))
      const initial = engine.createInitialState(config, content, players)
      const configJson = JSON.stringify(config)
      await db.run('UPDATE matches SET config_json=?,state_json=? WHERE id=?', configJson, JSON.stringify(initial), id)
      const started = await api!.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie },
        payload: { regionId: 'industrial', categoryId: 'C07' } })
      expect(started.statusCode).toBe(200)
      const state = MatchStateSchema.parse(JSON.parse(await savedState(id)))
      if (legacy) {
        expect(config).not.toHaveProperty('stateRules')
        for (const key of betaSlices) expect(state).not.toHaveProperty(key)
      } else {
        expect(config).toMatchObject({ weeks: 52, stateRules: 'v2' })
        for (const key of ['techState', 'channelsState', 'riskState', 'sectorState'] as const) expect(state[key]).toBeDefined()
      }
      return { id, cookie, config, configJson, content, state }
    }

    async function playWithRestarts(legacy: boolean, restartWeeks: number[]) {
      const h = await start(legacy)
      let uninterrupted = h.state
      const expectedHashes: string[] = []
      const actualHashes: string[] = []
      for (week = 1; week <= h.config.weeks; week++) {
        const commands: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: week % 2 ? 9900 : 10100 }]
        const draft = await api!.inject({ method: 'PUT', url: `/api/matches/${h.id}/rounds/${week}/draft`,
          headers: { cookie: h.cookie }, payload: { round: week, expectedVersion: uninterrupted.version,
            idempotencyKey: `draft-${week}`, commands } })
        expect(draft.statusCode).toBe(200)
        expect(draft.json().rejected).toEqual([])
        uninterrupted = { ...uninterrupted, version: uninterrupted.version + 1 }
        // Independently evolve the uninterrupted engine, never from persisted replay inputs.
        const locked = { ...uninterrupted, phase: 'LOCKED' as const, phaseDeadline: null, version: uninterrupted.version + 1 }
        const expected = engine.resolveWeek(locked,
          engine.roundCommands(uninterrupted, h.config, h.content, commands), h.config, h.content)
        const ready = await api!.inject({ method: 'POST', url: `/api/matches/${h.id}/rounds/${week}/ready`,
          headers: { cookie: h.cookie }, payload: { expectedVersion: uninterrupted.version, idempotencyKey: `ready-${week}` } })
        expect(ready.statusCode).toBe(200)
        expect(ready.json().report).not.toHaveProperty('commandsDropped')
        const saved = (await db.get<SavedRound>('SELECT * FROM round_results WHERE match_id=? AND round=?', h.id, week))!
        verifyRoundIntegrity(saved, expected)
        expect(saved.resolved_state_json).toBe(JSON.stringify(expected.state))
        expect(saved.report_json).toBe(JSON.stringify(WeeklyReportSchema.parse(expected.report)))
        expectedHashes.push(expected.stateHash)
        actualHashes.push(saved.state_hash)
        uninterrupted = { ...expected.state, phase: week === h.config.weeks ? 'FINISHED' : 'REPORT',
          phaseDeadline: null, version: locked.version + 1 }
        expect(await savedState(h.id)).toBe(JSON.stringify(uninterrupted))

        if (legacy) {
          const replay = engine.resolveWeek(JSON.parse(saved.prepare_state_json), JSON.parse(saved.commands_json), h.config, h.content)
          verifyRoundIntegrity(saved, replay)
          expect(JSON.stringify(replay.state)).toBe(saved.resolved_state_json)
          expect(JSON.stringify(WeeklyReportSchema.parse(replay.report))).toBe(saved.report_json)
          expect(await db.all('SELECT tx_id,entry_json FROM ledger_entries WHERE match_id=? AND round=? ORDER BY tx_id', h.id, week))
            .toEqual(replay.ledger.map(entry => ({ tx_id: entry.txId, entry_json: JSON.stringify(entry) }))
              .sort((a, b) => a.tx_id < b.tx_id ? -1 : a.tx_id > b.tx_id ? 1 : 0))
          for (const key of betaSlices) expect(uninterrupted).not.toHaveProperty(key)
        }
        if (restartWeeks.includes(week)) {
          await reopen()
          const loaded = await api!.inject({ method: 'GET', url: `/api/matches/${h.id}/state`, headers: { cookie: h.cookie } })
          expect(loaded.statusCode).toBe(200)
          expect(loaded.json().state).toEqual(ready.json().state)
          expect(await savedState(h.id)).toBe(JSON.stringify(uninterrupted))
          expect((await db.get<{ config_json: string }>('SELECT config_json FROM matches WHERE id=?', h.id))!.config_json).toBe(h.configJson)
          const report = await api!.inject({ method: 'GET', url: `/api/matches/${h.id}/rounds/${week}/report`, headers: { cookie: h.cookie } })
          expect(report.statusCode).toBe(200)
          expect(report.json().report).toEqual(ready.json().report)
        }
        if (week < h.config.weeks) {
          const next = await api!.inject({ method: 'POST', url: `/api/matches/${h.id}/next`, headers: { cookie: h.cookie } })
          expect(next.statusCode).toBe(200)
          uninterrupted = { ...uninterrupted, phase: 'PREPARE', round: week + 1,
            phaseDeadline: now + 30_000, version: uninterrupted.version + 1 }
        }
      }
      week = h.config.weeks
      expect(actualHashes).toEqual(expectedHashes)
      expect(actualHashes).toHaveLength(h.config.weeks)
      expect(uninterrupted).toMatchObject({ round: h.config.weeks, phase: 'FINISHED' })
      expect(stateDigest(JSON.parse(await savedState(h.id)))).toBe(stateDigest(uninterrupted))
      expect(await db.get('SELECT COUNT(*) AS count FROM round_results WHERE match_id=?', h.id)).toEqual({ count: h.config.weeks })
      expect((await api!.inject({ method: 'POST', url: `/api/matches/${h.id}/next`, headers: { cookie: h.cookie } })).statusCode).toBe(409)
    }

    it('matches uninterrupted Beta weekly/final hashes after closing app and DB at weeks 1, 26 and 51', async () => {
      await playWithRestarts(false, [1, 26, 51])
    }, 600_000)

    it('loads a v1 save missing every optional Beta field, finishes at 12 and replays byte-identically', async () => {
      await playWithRestarts(true, [6])
    }, 60_000)

    it('rolls back a partial Beta round and retries the same Ready key exactly once after restart', async () => {
      const h = await start()
      week = 1
      const draft = await api!.inject({ method: 'PUT', url: `/api/matches/${h.id}/rounds/1/draft`, headers: { cookie: h.cookie },
        payload: { round: 1, expectedVersion: h.state.version, idempotencyKey: 'crash-draft',
          commands: [{ type: 'BUY_DIRECT_ACTIVE', productId: 'misa_dms', equip: true }, { type: 'REROLL_SHOP' }] } })
      expect(draft.statusCode).toBe(200)
      expect(draft.json().rejected).toEqual([])
      const before = await db.get('SELECT * FROM matches WHERE id=?', h.id)
      const drafts = await db.all('SELECT * FROM drafts WHERE match_id=?', h.id)
      const prepare: MatchState = JSON.parse(await savedState(h.id))
      const expected = engine.resolveWeek({ ...prepare, phase: 'LOCKED', phaseDeadline: null, version: prepare.version + 1 },
        engine.roundCommands(prepare, h.config, h.content, draft.json().accepted), h.config, h.content)
      const request = { method: 'POST' as const, url: `/api/matches/${h.id}/rounds/1/ready`, headers: { cookie: h.cookie },
        payload: { expectedVersion: draft.json().version, idempotencyKey: 'crash-ready' } }
      failWrite = true
      const failed = await api!.inject(request)
      expect(failed.statusCode).toBe(500)
      expect(failed.json().error.code).toBe('RESOLVE_FAILED')
      expect(stagedLedgerCount).toBeGreaterThan(0)
      expect(await db.get('SELECT * FROM matches WHERE id=?', h.id)).toEqual(before)
      expect(await db.all('SELECT * FROM drafts WHERE match_id=?', h.id)).toEqual(drafts)
      for (const table of ['round_results', 'ledger_entries', 'round_reports', 'ready_requests']) {
        expect(await db.get(`SELECT COUNT(*) AS count FROM ${table} WHERE match_id=?`, h.id)).toEqual({ count: 0 })
      }
      await reopen()
      const retried = await api!.inject(request)
      expect(retried.statusCode).toBe(200)
      expect(retried.json().report).toEqual(expected.report)
      const saved = (await db.get<SavedRound>('SELECT * FROM round_results WHERE match_id=? AND round=1', h.id))!
      verifyRoundIntegrity(saved, expected)
      expect(saved.resolved_state_json).toBe(JSON.stringify(expected.state))
      expect(await savedState(h.id)).toBe(JSON.stringify({ ...expected.state,
        phase: 'REPORT', phaseDeadline: null, version: prepare.version + 2 }))
      const ledger = await db.all<{ tx_id: string; entry_json: string }>('SELECT tx_id,entry_json FROM ledger_entries WHERE match_id=? ORDER BY tx_id', h.id)
      expect(ledger).toHaveLength(expected.ledger.length)
      expect(new Set(ledger.map(row => row.tx_id)).size).toBe(ledger.length)
      expect(new Map(ledger.map(row => [row.tx_id, row.entry_json])))
        .toEqual(new Map(expected.ledger.map(entry => [entry.txId, JSON.stringify(entry)])))
      const committed = await savedState(h.id)
      await reopen()
      const repeated = await api!.inject(request)
      expect(repeated.statusCode).toBe(200)
      expect(repeated.json()).toEqual(retried.json())
      expect(await savedState(h.id)).toBe(committed)
      expect(await db.get('SELECT COUNT(*) AS count FROM round_results WHERE match_id=?', h.id)).toEqual({ count: 1 })
      expect(await db.all('SELECT tx_id,entry_json FROM ledger_entries WHERE match_id=? ORDER BY tx_id', h.id)).toEqual(ledger)
    }, 30_000)
  })
}
