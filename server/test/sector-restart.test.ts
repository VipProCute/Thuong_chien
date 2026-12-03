import { expect, it, onTestFailed } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { MatchConfigSchema, MatchStateSchema, WeeklyReportSchema } from '@tc/contracts'
import type { Command, LedgerEntry, MatchState } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { sqliteDb } from '../src/db.ts'
import { verifyRoundIntegrity } from '../src/state-digest.ts'

const now = 1_800_000_000_000
const seed = 259

type SavedRound = {
  state_hash: string; state_digest: string; resolved_state_json: string; report_json: string
}

it('preserves a committed Beta sector switch across preparing and ready-week app/DB restarts', async () => {
  let week = 0
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
  const dir = mkdtempSync(join(tmpdir(), 'tc-sector-restart-'))
  const dbPath = join(dir, 'save.sqlite')
  let db = sqliteDb(dbPath)
  let api = buildServer({ engine, loadContent, db, dbPath, now: () => now })
  try {
    const content = loadContent('an-phu-beta')
    const created = await api.inject({ method: 'POST', url: '/api/matches', payload: {
      contentVersion: content.contentVersion, weeks: 52,
    } })
    expect(created.statusCode).toBe(200)
    const id = created.json().state.matchId as string
    const cookie = String(created.headers['set-cookie']).split(';')[0]!
    const headers = { cookie }
    const savedState = async () => (await db.get<{ state_json: string }>(
      'SELECT state_json FROM matches WHERE id=?', id))!.state_json
    const ledgerRows = () => db.all<{ tx_id: string; entry_json: string }>(
      'SELECT tx_id,entry_json FROM ledger_entries WHERE match_id=? ORDER BY tx_id', id)
    const saved = (await db.get<{ config_json: string }>('SELECT config_json FROM matches WHERE id=?', id))!
    const config = MatchConfigSchema.parse({ ...JSON.parse(saved.config_json), seed, startWeekOfYear: 1 })
    const initial = MatchStateSchema.parse(JSON.parse(await savedState()))
    const players = initial.companies.map(({ id, name, profile }) => ({ id, name, profile }))
    const configJson = JSON.stringify(config)
    await db.run('UPDATE matches SET config_json=?,state_json=? WHERE id=?',
      configJson, JSON.stringify(engine.createInitialState(config, content, players)), id)
    const started = await api.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers,
      payload: { regionId: 'industrial', categoryId: 'C07' } })
    expect(started.statusCode).toBe(200)
    let uninterrupted = MatchStateSchema.parse(JSON.parse(await savedState()))
    const companyId = uninterrupted.companies[0]!.id
    const sectorOf = (state: MatchState) => state.sectorState!.companies.find(row => row.companyId === companyId)!
    expect(sectorOf(uninterrupted)).toMatchObject({ currentCategoryId: 'C07', activeProject: null })

    const oldLot = uninterrupted.inventoryLots.find(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === companyId)!
    const oldSupplier = content.suppliers.find(row => row.offers.some(offer => offer.skuId === oldLot.skuId))!
    const oldDebtVnd = oldLot.qty * oldLot.unitCostVnd + oldLot.costRemainderVnd
    expect(oldDebtVnd).toBeGreaterThan(0)
    // Synthetic already-received stock debt survives the ready week and settles in the following week.
    uninterrupted.payables.push({ id: 'pre-switch-payable', companyId, supplierId: oldSupplier.id,
      purchaseOrderId: 'pre-switch-received-po', amountVnd: oldDebtVnd, outstandingVnd: oldDebtVnd, dueDay: 18 })
    const balances = uninterrupted.ledgerBalances.find(row => row.companyId === companyId)!.balances
    balances.payable -= oldDebtVnd
    balances.equity += oldDebtVnd
    uninterrupted = MatchStateSchema.parse(uninterrupted)
    await db.run('UPDATE matches SET state_json=? WHERE id=?', JSON.stringify(uninterrupted), id)

    const sku = content.skus.find(row => row.categoryId === 'C01')!
    const supplier = content.suppliers.find(row => row.offers.some(offer => offer.skuId === sku.id))!
    const offer = supplier.offers.find(row => row.skuId === sku.id)!
    const commands: Command[] = [{ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' },
      { type: 'PLACE_PO', supplierId: supplier.id, skuId: sku.id, qty: offer.moq }]
    const expectedHashes: string[] = [], actualHashes: string[] = []
    const expectedLedger: LedgerEntry[] = []
    const feeVnd = content.sector!.rules.find(row => row.kind === 'NEAR')!.feeVnd

    for (week = 1; week <= 3; week++) {
      const draftCommands = week === 1 ? commands : []
      if (week === 1) {
        const draft = await api.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/${week}/draft`, headers,
          payload: { round: week, expectedVersion: uninterrupted.version, idempotencyKey: 'sector-draft', commands } })
        expect(draft.statusCode).toBe(200)
        expect(draft.json().rejected).toEqual([])
        expect(draft.json().accepted).toEqual(commands)
        uninterrupted = { ...uninterrupted, version: uninterrupted.version + 1 }
      }
      // Evolve independently, never using the server's saved replay inputs or resolved state.
      const locked = { ...uninterrupted, phase: 'LOCKED' as const, phaseDeadline: null, version: uninterrupted.version + 1 }
      const expected = engine.resolveWeek(locked,
        engine.roundCommands(uninterrupted, config, content, draftCommands), config, content)
      const request = { method: 'POST' as const, url: `/api/matches/${id}/rounds/${week}/ready`, headers,
        payload: { expectedVersion: uninterrupted.version, idempotencyKey: `sector-ready-${week}` } }
      const ready = await api.inject(request)
      expect(ready.statusCode).toBe(200)
      expect(ready.json().report).not.toHaveProperty('commandsDropped')
      const round = (await db.get<SavedRound>('SELECT * FROM round_results WHERE match_id=? AND round=?', id, week))!
      verifyRoundIntegrity(round, expected)
      expect(round.resolved_state_json).toBe(JSON.stringify(expected.state))
      expect(round.report_json).toBe(JSON.stringify(WeeklyReportSchema.parse(expected.report)))
      expectedHashes.push(expected.stateHash)
      actualHashes.push(round.state_hash)
      expectedLedger.push(...expected.ledger)
      uninterrupted = { ...expected.state, phase: 'REPORT', phaseDeadline: null, version: locked.version + 1 }
      expect(await savedState()).toBe(JSON.stringify(uninterrupted))

      const actual = MatchStateSchema.parse(JSON.parse(await savedState()))
      const sector = sectorOf(actual)
      if (week === 1) {
        expect(actual.sectorState!.day).toBeLessThan(8)
        expect(sector).toMatchObject({ currentCategoryId: 'C07', activeProject: {
          fromCategoryId: 'C07', toCategoryId: 'C01', kind: 'NEAR', committedDay: 1, readyDay: 8, chargedFeeVnd: feeVnd,
        } })
      } else {
        expect(sector).toMatchObject({ currentCategoryId: 'C01', activeProject: null, lastCompletedDay: 8 })
        expect(actual.companies[0]!.categoryId).toBe('C01')
      }
      expect(actual.payables.filter(row => row.id === 'pre-switch-payable'))
        .toHaveLength(week < 3 ? 1 : 0)
      const ownBalances = actual.ledgerBalances.find(row => row.companyId === companyId)!.balances
      expect(ownBalances.payable).toBe(0 - actual.payables.filter(row => row.companyId === companyId)
        .reduce((sum, row) => sum + row.outstandingVnd, 0))
      expect(ownBalances.inventory).toBe(actual.inventoryLots
        .filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === companyId)
        .reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd + lot.costRemainderVnd, 0))
      for (const rows of [actual.inventoryLots, actual.purchaseOrders, actual.payables, actual.receivables]) {
        expect(new Set(rows.map(row => row.id)).size).toBe(rows.length)
      }
      const ledger = await ledgerRows()
      expect(new Set(ledger.map(row => row.tx_id)).size).toBe(ledger.length)
      expect(new Map(ledger.map(row => [row.tx_id, row.entry_json])))
        .toEqual(new Map(expectedLedger.map(entry => [entry.txId, JSON.stringify(entry)])))
      const fees = ledger.map(row => JSON.parse(row.entry_json) as LedgerEntry)
        .filter(entry => entry.companyId === companyId && entry.cause === 'sector.switch')
      expect(fees).toHaveLength(1)
      expect(fees[0]!.lines.filter(line => line.account === 'cash').reduce((sum, line) => sum + line.credit, 0)).toBe(feeVnd)

      if (week <= 2) {
        await api.close() // onClose closes the SQLite connection too.
        db = sqliteDb(dbPath)
        api = buildServer({ engine, loadContent, db, dbPath, now: () => now })
        const loaded = await api.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers })
        expect(loaded.statusCode).toBe(200)
        expect(loaded.json().state).toEqual(ready.json().state)
        expect((await db.get<{ config_json: string }>('SELECT config_json FROM matches WHERE id=?', id))!.config_json).toBe(configJson)
        const repeated = await api.inject(request)
        expect(repeated.statusCode).toBe(200)
        expect(repeated.json()).toEqual(ready.json())
        expect(await savedState()).toBe(JSON.stringify(uninterrupted))
        expect(await ledgerRows()).toEqual(ledger)
        expect(await db.get('SELECT COUNT(*) AS count FROM round_results WHERE match_id=?', id)).toEqual({ count: week })
      }
      if (week < 3) {
        const next = await api.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers })
        expect(next.statusCode).toBe(200)
        uninterrupted = { ...uninterrupted, phase: 'PREPARE', round: week + 1,
          phaseDeadline: now + 30_000, version: uninterrupted.version + 1 }
      }
    }
    expect(actualHashes).toEqual(expectedHashes)
    expect(actualHashes).toHaveLength(3)
    expect(await db.get('SELECT COUNT(*) AS count FROM round_results WHERE match_id=?', id)).toEqual({ count: 3 })
  } finally {
    try { await api.close() }
    finally { rmSync(dir, { recursive: true, force: true }) }
  }
}, 60_000)
