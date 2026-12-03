import { afterEach, expect, it, onTestFailed } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { GetStateResponseSchema, MatchStateSchema, RiskIncidentSchema } from '@tc/contracts'
import type { MatchState, RiskCompanyState } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { sqliteDb } from '../src/db.ts'

const dirs: string[] = []
const seed = 307, week = 12
const now = 1_800_000_000_000

afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

async function fixture(traced = false, outgoing = false) {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
  const content = structuredClone(loadContent('an-phu-beta'))
  content.riskSetup!.settings.disruptionEnabled = true
  const dir = mkdtempSync(join(tmpdir(), 'tc-risk-privacy-')); dirs.push(dir)
  const dbPath = join(dir, 'game.sqlite'), db = sqliteDb(dbPath)
  const app = buildServer({ engine: { ...engine, createInitialState: (...args) => {
    args[0].seed = seed
    return engine.createInitialState(...args)
  } }, loadContent: version => version === content.contentVersion ? content : loadContent(version), db, dbPath, now: () => now })
  try {
    const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: content.contentVersion } })
    expect(created.statusCode).toBe(200)
    const id = created.json().state.matchId as string
    const cookie = String(created.headers['set-cookie']).split(';')[0]!
    const started = await app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie },
      payload: { regionId: 'industrial', categoryId: 'C07' } })
    expect(started.statusCode).toBe(200)
    const saved = (await db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!
    const state = JSON.parse(saved.state_json) as MatchState
    const owner = state.companies[0]!.id, rival = state.companies[1]!.id
    const attacker = outgoing ? owner : rival, victim = outgoing ? rival : owner
    state.round = week
    // Public rival listings already contain company ids; isolate incident attribution from those unrelated public facts.
    state.publicSignals = []
    for (const company of state.techState!.companies) company.shop.week = week
    for (const company of state.riskState!.companies) company.counterWindow = { resolveRound: week, equipmentThroughRound: week - 1, counters: [] }
    const victimRisk = state.riskState!.companies.find(row => row.companyId === victim)!
    const hazard = RiskIncidentSchema.parse({ id: 'hazard-flood', source: { kind: 'HAZARD', hazardId: 'warehouse_flood', eventId: 'flood' },
      scope: { kind: 'WAREHOUSE', companyId: victim, regionId: 'industrial', warehouseId: 'warehouse' },
      startedDay: 21, endsDayExclusive: 22, affectedWeeklyVolumePacks: 0, lostVolumePacks: 0, lostStockPacks: 1,
      exposedStockCostVnd: 1000, lostStockCostVnd: 100, recoveryFeeVnd: 0, directLossCapVnd: 100 })
    victimRisk.incidents = [hazard]
    victimRisk.lastMajorIncidentRound = 4
    victimRisk.insurance.claims = [{ id: 'claim-flood', eventId: 'flood', peril: 'warehouse_flood', incurredDay: 21,
      dueDay: 35, coveredLostCostVnd: 100, payoutVnd: 80, paidDay: 35 }]
    for (const round of [8, 11]) {
      const playId = `card_${attacker}_r${round}`
      state.riskState!.cardResolutions.push({ id: playId, round, attackerCompanyId: attacker, targetCompanyId: victim,
        cardId: 'malware', outcome: 'SUCCEEDED', chargedVnd: 8_000_000, refundedVnd: 0, traced })
      victimRisk.incidents.push(RiskIncidentSchema.parse({ id: playId, source: { kind: 'CARD', cardId: 'malware', playId },
        scope: { kind: 'COMPANY', companyId: victim }, startedDay: (round - 1) * 7, endsDayExclusive: (round - 1) * 7 + 3,
        affectedWeeklyVolumePacks: 100, lostVolumePacks: 20, lostStockPacks: 0, exposedStockCostVnd: 0, lostStockCostVnd: 0,
        recoveryFeeVnd: 6_000_000, directLossCapVnd: 6_000_000 }))
    }
    state.riskState!.companies.find(row => row.companyId === attacker)!.lastCardRound = 11
    victimRisk.shieldThroughRound = 13
    MatchStateSchema.parse(state)
    const persist = () => db.run('UPDATE matches SET state_json=?,round=? WHERE id=?', JSON.stringify(state), week, id)
    await persist()
    const read = async (suffix = 'state') => {
      const response = await app.inject({ method: 'GET', url: `/api/matches/${id}/${suffix}`, headers: { cookie } })
      expect(response.statusCode).toBe(200)
      return { body: response.body, owner: GetStateResponseSchema.parse(response.json()).state }
    }
    return { app, db, id, state, attacker, victimRisk, read, persist, content }
  } catch (error) { await app.close(); throw error }
}

function redacted(own: RiskCompanyState) {
  return own.incidents.map((incident, index) => {
    if (incident.source.kind !== 'CARD') return incident
    const id = `incoming_${Math.floor(incident.startedDay / 7) + 1}_${index}`
    return { ...incident, id, source: { ...incident.source, playId: id } }
  })
}

it('hides every untraced incoming attacker identifier in authenticated state and preview without changing effects or storage', async () => {
  const h = await fixture()
  try {
    for (const suffix of ['state', `rounds/${week}/draft/preview`]) {
      const { body, owner } = await h.read(suffix)
      expect(body).not.toContain(h.attacker)
      expect(owner.risk!.incidents).toEqual(redacted(h.victimRisk))
      expect(owner.risk!.insurance).toEqual(h.victimRisk.insurance)
      expect(owner.risk!.counterWindow).toEqual(h.victimRisk.counterWindow)
      expect(owner.risk!.shieldThroughRound).toBe(h.victimRisk.shieldThroughRound)
      expect(owner.risk!.warnings).toEqual(h.content.riskSetup!.operations.warnings!.filter(row => row.issuedRound === week))
      expect(owner.risk!.traceNotices).toEqual([])
      expect(owner.risk!.outgoingCards).toEqual([])
      expect((await h.read(suffix)).owner).toEqual(owner)
    }
    const stored = (await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', h.id))!
    expect(JSON.parse(stored.state_json)).toEqual(h.state)
  } finally { await h.app.close() }
})

it('retains traced incident identifiers and publishes the public trace notices', async () => {
  const h = await fixture(true)
  try {
    for (const suffix of ['state', `rounds/${week}/draft/preview`]) {
      const { owner } = await h.read(suffix)
      expect(owner.risk!.incidents).toEqual(h.victimRisk.incidents)
      expect(owner.risk!.traceNotices).toEqual([8, 11].map(round => ({ round, attackerCompanyId: h.attacker, cardId: 'malware' })))
    }
  } finally { await h.app.close() }
})

it('keeps the authenticated attacker own outgoing card view unchanged', async () => {
  const h = await fixture(false, true)
  try {
    for (const suffix of ['state', `rounds/${week}/draft/preview`]) {
      const { owner } = await h.read(suffix)
      expect(owner.risk!.outgoingCards).toEqual(h.state.riskState!.cardResolutions)
      expect(owner.risk!.incidents).toEqual([])
      expect(owner.risk!.traceNotices).toEqual([])
    }
  } finally { await h.app.close() }
})

it('redacts incoming identifiers without a matching resolution and ignores future traces', async () => {
  const h = await fixture()
  try {
    h.state.riskState!.cardResolutions = [
      { ...h.state.riskState!.cardResolutions[0]!, round: 13, traced: true },
    ]
    await h.persist()
    const { body, owner } = await h.read()
    expect(body).not.toContain(h.attacker)
    expect(owner.risk!.incidents).toEqual(redacted(h.victimRisk))
    expect(owner.risk!.traceNotices).toEqual([])
  } finally { await h.app.close() }
})
