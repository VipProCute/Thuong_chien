import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import type { MatchConfig, MatchState } from '@tc/contracts'
import { matchConfig, playerCommands, runMatch } from '../../packages/test-harness/src/match.ts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const content = loadContent('an-phu-m1')
const playerPick = { regionId: 'industrial', categoryId: 'C07' }
const seed = 27

function dbPath() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-round-')); dirs.push(dir)
  return join(dir, 'test.sqlite')
}

describe('shared server orchestration', () => {
  it('ERROR npc-setup seed=27 week=0: NPCs choose their own seats and start exposes only the owner projection', async () => {
    const path = dbPath()
    const app = buildServer({ engine, loadContent, dbPath: path, now: () => 0 })
    const db = new DatabaseSync(path)
    try {
      const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: content.contentVersion } })
      expect(created.statusCode).toBe(200)
      const cookie = String(created.headers['set-cookie']).split(';')[0]!
      const id = created.json().state.matchId as string
      const row = db.prepare('SELECT config_json,state_json FROM matches WHERE id=?').get(id) as { config_json: string; state_json: string }
      const config: MatchConfig = { ...JSON.parse(row.config_json), seed }
      const initial = JSON.parse(row.state_json) as MatchState
      db.prepare('UPDATE matches SET config_json=? WHERE id=?').run(JSON.stringify(config), id)
      const started = await app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: playerPick })
      expect(started.statusCode).toBe(200)
      const full = JSON.parse((db.prepare('SELECT state_json FROM matches WHERE id=?').get(id) as { state_json: string }).state_json) as MatchState
      expect(full.companies[0]).toMatchObject(playerPick)
      // NPC seats come from the shared setupPicks (T87: they see earlier picks and spread over seats).
      const picks = engine.setupPicks(initial, config, content, playerPick)
      for (const npc of full.companies.slice(1)) { const { companyId: _id, ...seat } = picks.find(pick => pick.companyId === npc.id)!; expect(npc).toMatchObject(seat) }
      expect(full.companies.slice(1).some(npc => npc.regionId !== playerPick.regionId || npc.categoryId !== playerPick.categoryId)).toBe(true)
      const owner = started.json().state
      expect(owner.company).toEqual(full.companies[0])
      expect(owner).not.toHaveProperty('companies')
      expect(owner).not.toHaveProperty('recentSales')
      expect(owner).not.toHaveProperty('commands')
      expect(owner.inventoryLots.every((lot: any) => lot.owner.companyId === owner.company.id)).toBe(true)
      for (const npc of full.companies.slice(1)) {
        expect(JSON.stringify(owner)).not.toContain(npc.name)
        expect(owner.inventoryLots.some((lot: any) => lot.owner.companyId === npc.id)).toBe(false)
      }
    } finally { db.close(); await app.close() }
  })

  for (const npc of [undefined, 'utility-v1']) {
    it(`ERROR server-harness-parity seed=27 week=3: identical hashes and persisted commands (${npc ?? 'default'})`, async () => {
      const policy: typeof playerCommands = (state, data, previous) => [
        { type: 'SET_PRICE_INDEX', indexBps: 9800 + state.round * 100 }, ...playerCommands(state, data, previous),
      ]
      const match = runMatch({ seed, weeks: 3, content, player: { ...playerPick, policy }, ...(npc === undefined ? {} : { npc }) })
      const config = matchConfig(seed, content, undefined, npc)
      const path = dbPath()
      const app = buildServer({ engine, loadContent, dbPath: path, now: () => 0 })
      const db = new DatabaseSync(path)
      try {
        const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: content.contentVersion } })
        expect(created.statusCode).toBe(200)
        const cookie = String(created.headers['set-cookie']).split(';')[0]!
        const seats = match.states[0]!.companies.map(({ id, name, profile }) => ({ id, name, profile }))
        const initial = engine.createInitialState(config, content, seats)
        // Hashes include identities: give both fixtures the same match and company IDs/names.
        db.prepare('UPDATE matches SET id=?,config_json=?,state_json=? WHERE id=?').run(config.matchId, JSON.stringify(config), JSON.stringify(initial), created.json().state.matchId)
        const base = `/api/matches/${config.matchId}`
        const started = await app.inject({ method: 'POST', url: `${base}/start`, headers: { cookie }, payload: playerPick })
        expect(started.statusCode).toBe(200)
        let version = started.json().state.version as number
        for (let week = 1; week <= 3; week++) {
          const label = `ERROR server-harness-parity seed=${seed} week=${week}`
          const beforeDraft = JSON.parse((db.prepare('SELECT state_json FROM matches WHERE id=?').get(config.matchId) as { state_json: string }).state_json) as MatchState
          const commands = policy(beforeDraft, content, match.reports[week - 2])
          const draft = await app.inject({ method: 'PUT', url: `${base}/rounds/${week}/draft`, headers: { cookie }, payload: {
            round: week, expectedVersion: version, idempotencyKey: `draft-${week}`, commands,
          } })
          expect(draft.statusCode, label).toBe(200)
          const prepare = JSON.parse((db.prepare('SELECT state_json FROM matches WHERE id=?').get(config.matchId) as { state_json: string }).state_json) as MatchState
          // Draft/next/lock revisions are server-only; align the pre-lock revision, never economic state.
          prepare.version = match.states[week - 1]!.version - 1
          db.prepare('UPDATE matches SET state_json=?,version=? WHERE id=?').run(JSON.stringify(prepare), prepare.version, config.matchId)
          const ready = await app.inject({ method: 'POST', url: `${base}/rounds/${week}/ready`, headers: { cookie }, payload: { expectedVersion: prepare.version, idempotencyKey: `ready-${week}` } })
          expect(ready.statusCode, label).toBe(200)
          expect(ready.json().report, label).not.toHaveProperty('commandsDropped')
          const saved = db.prepare('SELECT state_hash,commands_json FROM round_results WHERE match_id=? AND round=?').get(config.matchId, week) as { state_hash: string; commands_json: string }
          expect(saved.state_hash, label).toBe(match.stateHashes[week - 1])
          expect(JSON.parse(saved.commands_json), label).toEqual(match.commands[week - 1])
          expect(JSON.stringify(ready.json()), label).not.toContain('commands_json')
          if (week < 3) {
            const next = await app.inject({ method: 'POST', url: `${base}/next`, headers: { cookie } })
            expect(next.statusCode, label).toBe(200)
            version = next.json().state.version
          }
        }
      } finally { db.close(); await app.close() }
    })
  }
})
