import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import type { MatchConfig, MatchState, ValidatedCommand } from '@tc/contracts'
import { isBalanced } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { verifyRoundIntegrity } from '../src/state-digest.ts'
import { sqliteDb } from '../src/db.ts'
import { expectBetaStateSaveReload } from './beta-persistence.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

function newDbPath(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix)); dirs.push(dir)
  return join(dir, 'test.sqlite')
}

async function startMatch(dbPath: string) {
  let now = 1_800_000_000_000
  const app = buildServer({ engine, loadContent, dbPath, now: () => now })
  const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1', mode: 'STANDARD_PVE' } })
  expect(created.statusCode).toBe(200)
  const cookie = String(created.headers['set-cookie']).split(';')[0]!
  const id = created.json().state.matchId as string
  const started = await app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: { regionId: 'industrial', categoryId: 'C07' } })
  expect(started.statusCode).toBe(200)
  return { app, id, cookie, state: started.json().state, advanceClock: (deadline: number) => { now = deadline + 1 } }
}

function compareLedgerDelta(before: MatchState, after: MatchState, entries: any[]) {
  const totals = new Map<string, number>()
  for (const entry of entries) for (const line of entry.lines) {
    const key = `${entry.companyId}:${line.account}`
    totals.set(key, (totals.get(key) ?? 0) + line.debit - line.credit)
  }
  const companies = new Set([...before.ledgerBalances, ...after.ledgerBalances].map(item => item.companyId))
  for (const companyId of companies) {
    const oldBalances = before.ledgerBalances.find(item => item.companyId === companyId)!.balances
    const newBalances = after.ledgerBalances.find(item => item.companyId === companyId)!.balances
    for (const account of Object.keys(newBalances) as (keyof typeof newBalances)[]) {
      expect(totals.get(`${companyId}:${account}`) ?? 0).toBe((newBalances[account] ?? 0) - (oldBalances[account] ?? 0))
    }
  }
}

function hasNpcCommand(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasNpcCommand)
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  if (typeof record.companyId === 'string' && record.companyId.startsWith('npc_') && 'command' in record) return true
  return Object.values(record).some(hasNpcCommand)
}

describe('round persistence', () => {
  it('ERROR preserves nonempty Beta slices byte-identically across a mid-season SQLite restart', async () => {
    const dbPath = newDbPath('tc-beta-persistence-')
    let db = sqliteDb(dbPath)
    let api = buildServer({ engine, loadContent, db, dbPath, now: () => 1_800_000_000_000 })
    try {
      await expectBetaStateSaveReload(api, db, async () => {
        await api.close()
        db = sqliteDb(dbPath)
        api = buildServer({ engine, loadContent, db, dbPath, now: () => 1_800_000_000_000 })
        return { api, db }
      })
    } finally { await api.close() }
  })

  it('persists balanced ledger deltas and replay inputs for two weeks without exposing them', async () => {
    const dbPath = newDbPath('tc-persistence-')
    const h = await startMatch(dbPath)
    const db = new DatabaseSync(dbPath)
    try {
      const config = JSON.parse((db.prepare('SELECT config_json FROM matches WHERE id=?').get(h.id) as any).config_json) as MatchConfig
      let current = h.state as MatchState
      for (let week = 1; week <= 2; week++) {
        const before = JSON.parse((db.prepare('SELECT state_json FROM matches WHERE id=?').get(h.id) as any).state_json) as MatchState
        if (week === 1) {
          const draft = await h.app.inject({ method: 'PUT', url: `/api/matches/${h.id}/rounds/1/draft`, headers: { cookie: h.cookie }, payload: {
            round: 1, expectedVersion: current.version, idempotencyKey: 'persist-week-1',
            commands: [{ type: 'PLACE_PO', supplierId: 'sup_hung_phu', skuId: 'c07_noodle_cup', qty: 60 }],
          } })
          expect(draft.statusCode).toBe(200)
          current = (await h.app.inject({ method: 'GET', url: `/api/matches/${h.id}/state`, headers: { cookie: h.cookie } })).json().state
        }
        const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${h.id}/rounds/${week}/ready`, headers: { cookie: h.cookie }, payload: { expectedVersion: current.version, idempotencyKey: `persist-ready-${week}` } })
        expect(ready.statusCode).toBe(200)
        const reportResponse = await h.app.inject({ method: 'GET', url: `/api/matches/${h.id}/rounds/${week}/report`, headers: { cookie: h.cookie } })
        expect(reportResponse.statusCode).toBe(200)
        for (const body of [ready.json(), reportResponse.json()]) {
          expect(JSON.stringify(body)).not.toContain('commands_json')
          expect(hasNpcCommand(body)).toBe(false)
        }

        const result = db.prepare('SELECT state_hash,state_digest,commands_json,prepare_state_json FROM round_results WHERE match_id=? AND round=?').get(h.id, week) as any
        const storedCommands = JSON.parse(result.commands_json) as ValidatedCommand[]
        const prepareState = JSON.parse(result.prepare_state_json) as MatchState
        const replay = engine.resolveWeek(prepareState, storedCommands, config, loadContent('an-phu-m1'))
        expect(result.state_digest).toMatch(/^sha256:[a-f0-9]{64}$/)
        verifyRoundIntegrity(result, replay)
        const ledgerRows = db.prepare('SELECT entry_json FROM ledger_entries WHERE match_id=? AND round=?').all(h.id, week) as { entry_json: string }[]
        const entries = ledgerRows.map(row => JSON.parse(row.entry_json))
        expect(entries.every(isBalanced)).toBe(true)
        if (week === 1) compareLedgerDelta(before, JSON.parse((db.prepare('SELECT state_json FROM matches WHERE id=?').get(h.id) as any).state_json), entries)
        current = ready.json().state
        if (week === 1) {
          const next = await h.app.inject({ method: 'POST', url: `/api/matches/${h.id}/next`, headers: { cookie: h.cookie } })
          expect(next.statusCode).toBe(200)
          current = next.json().state
        }
      }
    } finally { db.close(); await h.app.close() }
  })

  it('verifies persisted state on report reads while keeping legacy rows readable', async () => {
    const dbPath = newDbPath('tc-state-digest-')
    const h = await startMatch(dbPath)
    const db = new DatabaseSync(dbPath)
    try {
      const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${h.id}/rounds/1/ready`, headers: { cookie: h.cookie }, payload: { expectedVersion: h.state.version, idempotencyKey: 'digest-ready' } })
      expect(ready.statusCode).toBe(200)
      db.prepare('UPDATE round_results SET resolved_state_json=? WHERE match_id=? AND round=1').run('{}', h.id)
      const tampered = await h.app.inject({ method: 'GET', url: `/api/matches/${h.id}/rounds/1/report`, headers: { cookie: h.cookie } })
      expect(tampered.statusCode).toBe(500)
      expect(tampered.json().error.code).toBe('REPORT_INTEGRITY')

      db.prepare('UPDATE round_results SET state_digest=NULL WHERE match_id=? AND round=1').run(h.id)
      const legacy = await h.app.inject({ method: 'GET', url: `/api/matches/${h.id}/rounds/1/report`, headers: { cookie: h.cookie } })
      expect(legacy.statusCode).toBe(200)
    } finally { db.close(); await h.app.close() }
  })

  it('opens and plays a week from a database with the previous schema', async () => {
    const dbPath = newDbPath('tc-old-schema-')
    const oldDb = new DatabaseSync(dbPath)
    oldDb.exec(`CREATE TABLE matches(id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, config_json TEXT NOT NULL, state_json TEXT NOT NULL, version INTEGER NOT NULL, phase TEXT NOT NULL, round INTEGER NOT NULL, deadline INTEGER);
      CREATE TABLE drafts(match_id TEXT NOT NULL, round INTEGER NOT NULL, company_id TEXT NOT NULL, draft_json TEXT NOT NULL, idempotency_key TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(match_id,round,company_id));
      CREATE TABLE round_results(match_id TEXT NOT NULL, round INTEGER NOT NULL, report_json TEXT NOT NULL, state_hash TEXT NOT NULL, UNIQUE(match_id,round));`)
    oldDb.close()
    const h = await startMatch(dbPath)
    try {
      const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${h.id}/rounds/1/ready`, headers: { cookie: h.cookie }, payload: { expectedVersion: h.state.version, idempotencyKey: 'old-schema-ready' } })
      expect(ready.statusCode).toBe(200)
      const db = new DatabaseSync(dbPath)
      try {
        const migrated = db.prepare('SELECT commands_json,prepare_state_json FROM round_results WHERE match_id=? AND round=1').get(h.id) as any
        expect(JSON.parse(migrated.commands_json)).toEqual(expect.any(Array))
        expect(JSON.parse(migrated.prepare_state_json).phase).toBe('LOCKED')
      } finally { db.close() }
    } finally { await h.app.close() }
  })
})
