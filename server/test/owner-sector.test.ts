import { afterEach, expect, it, onTestFailed } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { GetStateResponseSchema, RiskOwnerProjectionSchema, SectorOwnerViewSchema } from '@tc/contracts'
import type { Command, Content, MatchConfig, MatchState } from '@tc/contracts'
import { sectorLockInput } from '../../packages/sim-core/src/sector.ts'
import { buildServer } from '../src/app.ts'
import { sqliteDb } from '../src/db.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const now = 1_800_000_000_000, seed = 304
const pick = { regionId: 'industrial', categoryId: 'C07' }
const cookieOf = (header: string | string[] | undefined) => String(header).split(';')[0]!

function harness(content = loadContent('an-phu-beta'), week = 1) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-owner-sector-')); dirs.push(dir)
  const dbPath = join(dir, 'game.sqlite'), db = sqliteDb(dbPath)
  const app = buildServer({ engine: { ...engine, createInitialState: (...args) => {
    args[0].seed = seed
    return engine.createInitialState(...args)
  } }, loadContent: version => version === content.contentVersion ? content : loadContent(version), db, dbPath, now: () => now })
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
  return { app, db, content }
}

async function saved(h: ReturnType<typeof harness>, id: string) {
  const row = (await h.db.get<{ state_json: string; config_json: string }>('SELECT state_json,config_json FROM matches WHERE id=?', id))!
  return { state: JSON.parse(row.state_json) as MatchState, config: JSON.parse(row.config_json) as MatchConfig }
}

async function create(h: ReturnType<typeof harness>, pvp = false) {
  let id: string, cookies: string[]
  if (pvp) {
    const room = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: h.content.contentVersion, displayName: 'Host' } })
    expect(room.statusCode).toBe(200)
    id = room.json().room.matchId
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: room.json().room.inviteCode, displayName: 'Guest' } })
    expect(joined.statusCode).toBe(200)
    cookies = [cookieOf(room.headers['set-cookie']), cookieOf(joined.headers['set-cookie'])]
    expect((await h.app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie: cookies[0]! } })).statusCode).toBe(200)
  } else {
    const response = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: h.content.contentVersion } })
    expect(response.statusCode).toBe(200)
    id = response.json().state.matchId
    cookies = [cookieOf(response.headers['set-cookie'])]
    expect(response.json().state).not.toHaveProperty('sector')
    if (h.content.riskSetup?.settings.disruptionEnabled) {
      expect(RiskOwnerProjectionSchema.parse(response.json().state.risk)).toMatchObject({ asOfRound: 0, asOfDay: 0 })
    }
  }
  let started
  for (const [index, cookie] of cookies.entries()) {
    started = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie },
      payload: { ...pick, regionId: index ? 'residential' : pick.regionId } })
    expect(started.statusCode).toBe(200)
  }
  return { id, cookies, started: pvp ? await read(h, id, cookies[0]!) : GetStateResponseSchema.parse(started!.json()).state }
}

async function read(h: ReturnType<typeof harness>, id: string, cookie: string, suffix = 'state') {
  const response = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/${suffix}`, headers: { cookie } })
  expect(response.statusCode).toBe(200)
  return GetStateResponseSchema.parse(response.json()).state
}

it('returns schema-valid own industry and exact pinned quote costs on start, state and preview', async () => {
  const h = harness()
  try {
    const { id, cookies, started } = await create(h)
    const { state } = await saved(h, id)
    for (const owner of [started, await read(h, id, cookies[0]!), await read(h, id, cookies[0]!, 'rounds/1/draft/preview')]) {
      const sector = SectorOwnerViewSchema.parse(owner.sector)
      expect(sector).toMatchObject({ matchId: id, companyId: 'player', day: 1,
        sector: { companyId: 'player', currentCategoryId: 'C07', activeProject: null, lastCompletedDay: null } })
      expect(sector.sector).toEqual(state.sectorState!.companies.find(row => row.companyId === 'player'))
      expect(sector.quotes.length).toBeGreaterThan(0)
      for (const quote of sector.quotes) {
        const pinned = h.content.sectorSetup!.quotes.find(row => row.regionId === pick.regionId && row.targetCategoryId === quote.toCategoryId)!
        expect(quote).toMatchObject({ fromCategoryId: pick.categoryId, refitVnd: pinned.refitVnd, storageVnd: pinned.storageVnd,
          openingStockVnd: pinned.openingStockVnd, twoWeekOperatingVnd: pinned.twoWeekOperatingVnd })
        expect(quote.switchFeeVnd).toBe(h.content.sector!.rules.find(row => row.kind === quote.kind)!.feeVnd)
      }
      expect(owner).not.toHaveProperty('sectorState')
      expect(owner).not.toHaveProperty('risk')
    }
  } finally { await h.app.close() }
})

it('isolates projects, targets, fees and regional quotes for two PvP owners', async () => {
  const h = harness()
  try {
    const { id, cookies } = await create(h, true)
    const { state, config } = await saved(h, id)
    for (const [index, company] of state.companies.entries()) {
      const step = engine.lockSectorSwitch(sectorLockInput(state, company, index ? 'C02' : 'C01', h.content, config, BigInt(company.cash)))
      step.sector.activeProject!.id = `private-project-${company.id}`
      state.sectorState!.companies[index] = step.sector
      state.companies[index] = step.company
    }
    state.sectorState!.day = 1
    await h.db.run('UPDATE matches SET state_json=? WHERE id=?', JSON.stringify(state), id)
    for (const [index, cookie] of cookies.entries()) {
      const company = state.companies[index]!, rival = state.companies[1 - index]!
      for (const suffix of ['state', 'rounds/1/draft/preview']) {
        const owner = await read(h, id, cookie, suffix)
        expect(owner.sector!.sector).toEqual(state.sectorState!.companies[index])
        expect(owner.sector!.companyId).toBe(company.id)
        expect(JSON.stringify(owner)).not.toContain(`private-project-${rival.id}`)
        expect(owner.sector).not.toHaveProperty('companies')
        expect(owner.sector!.quotes.every(row => row.blockers.includes('PROJECT_IN_PROGRESS'))).toBe(true)
        for (const quote of owner.sector!.quotes) {
          const pinned = h.content.sectorSetup!.quotes.find(row => row.regionId === company.regionId && row.targetCategoryId === quote.toCategoryId)!
          expect(quote.twoWeekOperatingVnd).toBe(pinned.twoWeekOperatingVnd)
        }
      }
    }
  } finally { await h.app.close() }
})

it.each([{ tech: true, pvp: false }, { tech: false, pvp: false }, { tech: true, pvp: true }])('previews only an accepted pending switch, charges its fee once and cancels without persistence (%j)', async ({ tech, pvp }) => {
  const content = structuredClone(loadContent('an-phu-beta'))
  if (!tech) delete content.tech
  const h = harness(content)
  try {
    const { id, cookies, started } = await create(h, pvp)
    const cookie = cookies[0]!, commands: Command[] = [{ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' }]
    const quote = started.sector!.quotes.find(row => row.toCategoryId === 'C01')!
    const url = `/api/matches/${id}/rounds/1/draft`
    const put = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload: {
      round: 1, expectedVersion: started.version, idempotencyKey: 'pending-sector', commands,
    } })
    expect(put.statusCode).toBe(200)
    expect(put.json().accepted).toEqual(commands)
    const before = await saved(h, id)
    const preview = await read(h, id, cookie, 'rounds/1/draft/preview')
    expect(preview.sector!.sector.activeProject).toMatchObject({ fromCategoryId: 'C07', toCategoryId: 'C01', committedDay: 1,
      readyDay: quote.readyDay, chargedFeeVnd: quote.switchFeeVnd })
    expect(preview.company.categoryId).toBe('C07')
    expect(preview.company.cash).toBe(started.company.cash - quote.switchFeeVnd)
    expect(preview.sector!.quotes.every(row => row.blockers.includes('PROJECT_IN_PROGRESS'))).toBe(true)
    expect(await read(h, id, cookie, 'rounds/1/draft/preview')).toEqual(preview)
    expect(await saved(h, id)).toEqual(before)
    expect((await read(h, id, cookie)).sector!.sector.activeProject).toBeNull()
    if (pvp) expect((await read(h, id, cookies[1]!, 'rounds/1/draft/preview')).sector!.sector.activeProject).toBeNull()
    const cancel = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload: {
      round: 1, expectedVersion: put.json().version, idempotencyKey: 'cancel-sector', commands: [],
    } })
    expect(cancel.statusCode).toBe(200)
    const cancelled = await read(h, id, cookie, 'rounds/1/draft/preview')
    expect(cancelled.sector!.sector.activeProject).toBeNull()
    expect(cancelled.company.cash).toBe(started.company.cash)
    const rejected = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload: {
      round: 1, expectedVersion: cancel.json().version, idempotencyKey: 'same-sector', commands: [{ type: 'SWITCH_SECTOR', targetCategoryId: 'C07' }],
    } })
    expect(rejected.json().accepted).toEqual([])
    expect(rejected.json().rejected).toHaveLength(1)
    expect((await read(h, id, cookie, 'rounds/1/draft/preview')).sector!.sector.activeProject).toBeNull()
  } finally { await h.app.close() }
})

it('preserves completed-day cooldown in owner state and draft preview', async () => {
  const h = harness(loadContent('an-phu-beta'), 3)
  try {
    const { id, cookies } = await create(h)
    const { state } = await saved(h, id)
    state.round = 3
    state.sectorState!.day = 14
    state.sectorState!.companies[0]!.lastCompletedDay = 14
    for (const company of state.techState!.companies) company.shop.week = 3
    await h.db.run('UPDATE matches SET state_json=?,round=3 WHERE id=?', JSON.stringify(state), id)
    for (const suffix of ['state', 'rounds/3/draft/preview']) {
      const owner = await read(h, id, cookies[0]!, suffix)
      expect(owner.sector!.day).toBe(15)
      expect(owner.sector!.sector.lastCompletedDay).toBe(14)
      expect(owner.sector!.quotes.length).toBeGreaterThan(0)
      expect(owner.sector!.quotes.every(row => row.blockers.includes('COOLDOWN'))).toBe(true)
    }
  } finally { await h.app.close() }
})

it.each(['an-phu-m1', 'sector-off'] as const)('omits sector/risk keys without stored state (%s)', async version => {
  const content = structuredClone(loadContent(version === 'an-phu-m1' ? version : 'an-phu-beta'))
  if (version === 'sector-off') delete content.sectorSetup
  const h = harness(content)
  try {
    const { id, cookies, started } = await create(h)
    for (const owner of [started, await read(h, id, cookies[0]!), await read(h, id, cookies[0]!, 'rounds/1/draft/preview')]) {
      expect(owner).not.toHaveProperty('sector')
      expect(owner).not.toHaveProperty('risk')
    }
  } finally { await h.app.close() }
})

it('projects enabled risk in setup, state, preview, Ready and the next prepare week', async () => {
  const content = structuredClone(loadContent('an-phu-beta'))
  content.riskSetup!.settings.disruptionEnabled = true
  const h = harness(content)
  try {
    const { id, cookies, started } = await create(h)
    const cookie = cookies[0]!
    for (const owner of [started, await read(h, id, cookie), await read(h, id, cookie, 'rounds/1/draft/preview')]) {
      expect(RiskOwnerProjectionSchema.parse(owner.risk)).toMatchObject({ companyId: 'player', asOfRound: 1, asOfDay: 0,
        settings: content.riskSetup!.settings, incidents: [], outgoingCards: [] })
      expect(owner).not.toHaveProperty('riskState')
      expect(owner.risk).not.toHaveProperty('hazardSchedule')
    }
    const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie },
      payload: { expectedVersion: started.version, idempotencyKey: 'risk-ready' } })
    expect(ready.statusCode).toBe(200)
    expect(ready.json().state.risk).toMatchObject({ asOfRound: 1, asOfDay: 7 })
    const next = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers: { cookie } })
    expect(next.statusCode).toBe(200)
    expect(RiskOwnerProjectionSchema.parse(next.json().state.risk)).toMatchObject({ asOfRound: 2, asOfDay: 7,
      counterWindow: { resolveRound: 2, equipmentThroughRound: 1 } })
    expect((await read(h, id, cookie, 'rounds/2/draft/preview')).risk).toEqual(next.json().state.risk)
  } finally { await h.app.close() }
})

it('keeps rival risk incidents and untraced incoming cards private in PvP state and preview', async () => {
  const content = structuredClone(loadContent('an-phu-beta'))
  content.riskSetup!.settings.disruptionEnabled = true
  const h = harness(content, 8)
  try {
    const { id, cookies } = await create(h, true)
    const { state } = await saved(h, id)
    state.round = 8
    for (const company of state.techState!.companies) company.shop.week = 8
    for (const company of state.riskState!.companies) {
      company.incidents = [{ id: `private-risk-${company.companyId}`, source: { kind: 'CYBER', threat: 'malware' },
        scope: { kind: 'COMPANY', companyId: company.companyId }, startedDay: 21, endsDayExclusive: 22,
        affectedWeeklyVolumePacks: 0, lostVolumePacks: 0, lostStockPacks: 0, exposedStockCostVnd: 0, lostStockCostVnd: 0,
        recoveryFeeVnd: 0, directLossCapVnd: 0 }]
    }
    state.riskState!.cardResolutions = state.companies.slice(0, 2).map((company, index) => ({ id: `private-card-${company.id}`,
      round: 8, attackerCompanyId: company.id, targetCompanyId: state.companies[1 - index]!.id,
      cardId: 'malware', outcome: 'FAILED', chargedVnd: 8_000_000, refundedVnd: 0, traced: false }))
    await h.db.run('UPDATE matches SET state_json=?,round=8 WHERE id=?', JSON.stringify(state), id)
    for (const [index, cookie] of cookies.entries()) {
      const own = state.companies[index]!, rival = state.companies[1 - index]!
      for (const suffix of ['state', 'rounds/8/draft/preview']) {
        const owner = await read(h, id, cookie, suffix)
        expect(owner.risk!.incidents).toEqual(state.riskState!.companies[index]!.incidents)
        expect(owner.risk!.outgoingCards).toEqual([state.riskState!.cardResolutions[index]])
        expect(owner.risk!.companyId).toBe(own.id)
        expect(owner.risk!.traceNotices).toEqual([])
        expect(owner.risk!.warnings).toEqual(content.riskSetup!.operations.warnings!.filter(row => row.issuedRound === 8))
        expect(JSON.stringify(owner)).not.toContain(`private-risk-${rival.id}`)
        expect(JSON.stringify(owner)).not.toContain(`private-card-${rival.id}`)
        expect(owner.risk).not.toHaveProperty('hazardSchedule')
      }
    }
  } finally { await h.app.close() }
})
