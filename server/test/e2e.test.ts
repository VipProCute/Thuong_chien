import { afterEach, describe, expect, it, onTestFailed } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import type { Command } from '@tc/contracts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

describe('real M1 API flow', () => {
  it.each([12, 52] as const)('plays %i weeks and lazily finalizes an expired week exactly once', async weeks => {
    const dir = mkdtempSync(join(tmpdir(), 'tc-e2e-'))
    dirs.push(dir)
    let now = 1_800_000_000_000
    let seed = 0, week = 0
    onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
    const app = buildServer({ engine: { ...engine,
      createInitialState: (...args) => { seed = args[0].seed; return engine.createInitialState(...args) },
      resolveWeek: (...args) => { week = args[0].round; return engine.resolveWeek(...args) },
    }, loadContent, dbPath: join(dir, 'e2e.sqlite'), now: () => now })
    try {
      const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1', mode: 'STANDARD_PVE', ...(weeks === 12 ? { weeks } : {}) } })
      expect(created.statusCode).toBe(200)
      const cookie = String(created.headers['set-cookie']).split(';')[0]!
      const matchId = created.json().state.matchId as string
      const started = await app.inject({ method: 'POST', url: `/api/matches/${matchId}/start`, headers: { cookie }, payload: { regionId: 'industrial', categoryId: 'C07' } })
      expect(started.statusCode).toBe(200)
      let state = started.json().state
      expect(state.phase).toBe('PREPARE')
      expect(state.phaseDeadline).not.toBeNull()

      let prevReceivablesOpen = 0
      let totalRevenue = 0
      let totalCashCollected = 0
      for (let week = 1; week <= weeks; week++) {
        const current = await app.inject({ method: 'GET', url: `/api/matches/${matchId}/state`, headers: { cookie } })
        state = current.json().state
        expect(state.phase).toBe('PREPARE')
        expect(state.phaseDeadline).not.toBeNull()
        const weekDeadline = state.phaseDeadline
        if (week === 1) {
          const commands: Command[] = [
            { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'ind_factory_gate', skuId: 'c07_noodle_cup', maxPacksPerDay: 60 },
            { type: 'PLACE_PO', supplierId: 'sup_hung_phu', skuId: 'c07_noodle_cup', qty: 60 },
          ]
          const draft = await app.inject({ method: 'PUT', url: `/api/matches/${matchId}/rounds/${week}/draft`, headers: { cookie }, payload: { round: week, expectedVersion: state.version, idempotencyKey: `draft-${week}`, commands } })
          expect(draft.statusCode).toBe(200)
          const afterDraft = await app.inject({ method: 'GET', url: `/api/matches/${matchId}/state`, headers: { cookie } })
          expect(afterDraft.json().state).toMatchObject({ phase: 'PREPARE', phaseDeadline: weekDeadline })
        }

        if (week === 1) {
          const ready = await app.inject({ method: 'POST', url: `/api/matches/${matchId}/rounds/${week}/ready`, headers: { cookie }, payload: { expectedVersion: (await app.inject({ method: 'GET', url: `/api/matches/${matchId}/state`, headers: { cookie } })).json().state.version, idempotencyKey: `ready-${week}` } })
          expect(ready.statusCode).toBe(200)
          state = ready.json().state
        } else {
          now = state.phaseDeadline + 1
          const finalized = await app.inject({ method: 'GET', url: `/api/matches/${matchId}/state`, headers: { cookie } })
          state = finalized.json().state
          expect(state.phase).toBe(week === weeks ? 'FINISHED' : 'REPORT')
          const repeated = await app.inject({ method: 'GET', url: `/api/matches/${matchId}/state`, headers: { cookie } })
          expect(repeated.json()).toEqual(finalized.json())
        }

        const reportResponse = await app.inject({ method: 'GET', url: `/api/matches/${matchId}/rounds/${week}/report`, headers: { cookie } })
        expect(reportResponse.statusCode).toBe(200)
        const report = reportResponse.json().report
        expect(report).toMatchObject({ matchId, round: week, kpi: expect.any(Object), alerts: expect.any(Array), clusterSku: expect.any(Array), revenue: expect.any(Number), cashCollected: expect.any(Number), receivablesOpen: expect.any(Number), wages: expect.any(Number) })
        expect(report.revenue).toBeGreaterThanOrEqual(0)
        expect(report.receivablesOpen - prevReceivablesOpen + report.cashCollected).toBe(report.revenue)
        expect(report.receivablesOpen).toBe(state.ledgerBalances.balances.receivable)
        prevReceivablesOpen = report.receivablesOpen
        totalRevenue += report.revenue
        totalCashCollected += report.cashCollected
        expect(report.receivablesOpen + totalCashCollected).toBe(totalRevenue)

        if (week < weeks) {
          const next = await app.inject({ method: 'POST', url: `/api/matches/${matchId}/next`, headers: { cookie } })
          expect(next.statusCode).toBe(200)
          state = next.json().state
          expect(state.phase).toBe('PREPARE')
          expect(state.phaseDeadline).not.toBeNull()
        }
      }
      expect(state.phase).toBe('FINISHED')
    } finally { await app.close() }
  }, 60_000)
  it('applies the player draft and NPC commands in the real engine', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tc-e2e-')); dirs.push(dir)
    const dbPath = join(dir, 'cmd.sqlite')
    const app = buildServer({ engine, loadContent, dbPath, now: () => 1_800_000_000_000 })
    try {
      const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
      const cookie = String(created.headers['set-cookie']).split(';')[0]!, id = created.json().state.matchId as string
      const started = await app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: { regionId: 'industrial', categoryId: 'C07' } })
      const version = started.json().state.version as number
      const commands: Command[] = [{ type: 'PLACE_PO', supplierId: 'sup_hung_phu', skuId: 'c07_noodle_cup', qty: 60 }, { type: 'HIRE', role: 'sales', count: 3 }]
      const draft = await app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: { round: 1, expectedVersion: version, idempotencyKey: 'd', commands } })
      expect(draft.json().accepted).toHaveLength(2)
      const ready = await app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: draft.json().version, idempotencyKey: 'r' } })
      expect(ready.statusCode).toBe(200)
      const own = ready.json().state
      expect(own.company.workforce.some((g: any) => g.role === 'sales' && g.headcount === 3)).toBe(true)
      const db = new DatabaseSync(dbPath)
      // PO placed, received and invoiced in week 1. Since T115 (stateRules v2) a settled payable leaves the state, so check the ledger.
      const playerEntries = (db.prepare('SELECT entry_json FROM ledger_entries WHERE match_id=? AND company_id=?').all(id, own.company.id) as any[]).map(r => JSON.parse(r.entry_json))
      expect(playerEntries.some((e: any) => e.lines.some((l: any) => l.debit === 60 * 7200))).toBe(true)
      const full = JSON.parse((db.prepare('SELECT state_json FROM matches WHERE id=?').get(id) as any).state_json)
      const npcLedger = (db.prepare("SELECT entry_json FROM ledger_entries WHERE match_id=? AND company_id LIKE 'npc_%'").all(id) as any[]).map(r => JSON.parse(r.entry_json))
      db.close()
      // NPC commands were accepted too: some NPC hired (a new workforce group) or has a PO/invoice (seed is random, so accept any)
      const npcActed = full.companies.slice(1).some((c: any) => c.workforce.length > 3) || [...full.payables, ...full.purchaseOrders].some((x: any) => x.companyId.startsWith('npc_'))
        || npcLedger.some((e: any) => e.lines.some((l: any) => (l.account === 'inventory' || l.account === 'hiring') && l.debit > 0)) // settled rows leave the state since T115
      expect(npcActed).toBe(true)
    } finally { await app.close() }
  })
})
