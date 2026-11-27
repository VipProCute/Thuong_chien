import { afterEach, describe, expect, it } from 'vitest'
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
  it('plays twelve weeks and lazily finalizes an expired week exactly once', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tc-e2e-'))
    dirs.push(dir)
    let now = 1_800_000_000_000
    const app = buildServer({ engine, loadContent, dbPath: join(dir, 'e2e.sqlite'), now: () => now })
    try {
      const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1', mode: 'STANDARD_PVE' } })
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
      for (let week = 1; week <= 12; week++) {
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
          expect(state.phase).toBe(week === 12 ? 'FINISHED' : 'REPORT')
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

        if (week < 12) {
          const next = await app.inject({ method: 'POST', url: `/api/matches/${matchId}/next`, headers: { cookie } })
          expect(next.statusCode).toBe(200)
          state = next.json().state
          expect(state.phase).toBe('PREPARE')
          expect(state.phaseDeadline).not.toBeNull()
        }
      }
      expect(state.phase).toBe('FINISHED')
    } finally { await app.close() }
  })
})
