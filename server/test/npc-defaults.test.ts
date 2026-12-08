import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadContent } from '@tc/content'
import type { MatchConfig, MatchState } from '@tc/contracts'
import * as engine from '@tc/sim-core'
import { buildServer } from '../src/app.ts'
import { sqliteDb, type Db } from '../src/db.ts'

const apps = new Set<ReturnType<typeof buildServer>>()
const dirs: string[] = []
afterEach(async () => {
  for (const app of apps) await app.close()
  apps.clear()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-npc-defaults-')); dirs.push(dir)
  const dbPath = join(dir, 'match.sqlite'), db = sqliteDb(dbPath)
  const spies = { ...engine, setupPicks: vi.fn(engine.setupPicks), roundCommands: vi.fn(engine.roundCommands), resolveWeek: vi.fn(engine.resolveWeek) }
  const open = (db: Db) => {
    const app = buildServer({ engine: spies, loadContent, dbPath, db, now: () => 1_800_000_000_000 })
    apps.add(app)
    return app
  }
  return { app: open(db), db, dbPath, open, spies }
}

it.each([
  ['an-phu-beta', 52, 'utility-v3'],
  ['an-phu-beta', 12, 'utility-v3'],
  ['an-phu-m1', 12, 'utility-v2'],
] as const)('ERROR npc-default %s weeks=%i: stores %s for PvE and PvP', async (contentVersion, weeks, npcModel) => {
  const h = harness()
  for (const mode of ['STANDARD_PVE', 'PVP'] as const) {
    const created = await h.app.inject({ method: 'POST', url: mode === 'PVP' ? '/api/rooms' : '/api/matches',
      payload: { contentVersion, weeks, ...(mode === 'PVP' ? { displayName: 'Host' } : {}) } })
    expect(created.statusCode, 'ERROR npc-default-create').toBe(200)
    const cookie = String(created.headers['set-cookie']).split(';')[0]!
    const id: string = mode === 'PVP' ? created.json().room.matchId : created.json().state.matchId
    if (mode === 'PVP') {
      const started = await h.app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie } })
      expect(started.statusCode, 'ERROR npc-default-room-start').toBe(200)
    }
    const row = await h.db.get<{ config_json: string }>('SELECT config_json FROM matches WHERE id=?', id)
    expect(JSON.parse(row!.config_json), 'ERROR npc-default-config').toMatchObject({ contentVersion, weeks, mode, npcModel })
  }
})

it('ERROR npc-saved-v2 seed=365 week=1: restart and replay retain the stored Beta model', async () => {
  const h = harness(), content = loadContent('an-phu-beta')
  const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: content.contentVersion } })
  expect(created.statusCode, 'ERROR npc-saved-v2-create seed=365 week=0').toBe(200)
  const cookie = String(created.headers['set-cookie']).split(';')[0]!, id: string = created.json().state.matchId
  const row = await h.db.get<{ config_json: string }>('SELECT config_json FROM matches WHERE id=?', id)
  const config: MatchConfig = { ...JSON.parse(row!.config_json), seed: 365, npcModel: 'utility-v2' }
  const configJson = JSON.stringify(config)
  await h.db.run('UPDATE matches SET config_json=? WHERE id=?', configJson, id)
  await h.app.close()
  apps.delete(h.app)

  const db = sqliteDb(h.dbPath), app = h.open(db)
  const started = await app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie },
    payload: { regionId: 'industrial', categoryId: 'C07' } })
  const error = 'ERROR npc-saved-v2 seed=365 week=1'
  expect(started.statusCode, error).toBe(200)
  expect(h.spies.setupPicks.mock.calls.at(-1)![1], error).toEqual(config)
  const saved = await db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id)
  const prepare: MatchState = JSON.parse(saved!.state_json)
  const commands = engine.roundCommands(prepare, config, content, [])
  const replay = engine.resolveWeek({ ...prepare, phase: 'LOCKED', phaseDeadline: null, version: prepare.version + 1 }, commands, config, content)
  const ready = await app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie },
    payload: { expectedVersion: started.json().state.version, idempotencyKey: 'saved-v2-ready' } })
  expect(ready.statusCode, error).toBe(200)
  expect(h.spies.roundCommands.mock.calls.at(-1)![1], error).toEqual(config)
  expect(h.spies.resolveWeek.mock.calls.at(-1)![2], error).toEqual(config)
  expect(h.spies.resolveWeek.mock.results.at(-1)!.value.stateHash, error).toBe(replay.stateHash)
  expect(ready.json().report, error).toEqual(replay.report)
  expect((await db.get<{ config_json: string }>('SELECT config_json FROM matches WHERE id=?', id))!.config_json, error).toBe(configJson)
})
