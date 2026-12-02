import { afterEach, expect, it, onTestFailed, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { ApiErrorSchema, DmsCommandSchemas, HrmsCommandSchemas, PutDraftResponseSchema, fixtureContentMini } from '@tc/contracts'
import type { Command, WeeklyReport } from '@tc/contracts'
import { buildServer, type ServerEngine } from '../src/app.ts'
import { sqliteDb } from '../src/db.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const now = 1_800_000_000_000, seed = 242
const pick = { regionId: 'industrial', categoryId: 'C07' }
const cookieOf = (header: string | string[] | undefined) => String(header).split(';')[0]!

const advanced: Command[] = [
  { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'residential', headcount: 2 }, { regionId: 'industrial', headcount: 1 }] },
  { type: 'SET_DISCOUNT', outletId: 'gt_factory_01', skuId: 'noodle_cup', discountBps: 125 },
  { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 12_345 },
  { type: 'SET_TARGET_SEGMENT', segment: 'PREMIUM' },
  { type: 'SET_SEGMENT_PRICE', regionId: 'residential', skuId: 'noodle_cup', segment: 'BALANCED', priceVnd: 13_579 },
  { type: 'SET_DMS_AUTO_PRICE', regionId: 'industrial', skuId: 'noodle_cup', enabled: false, priceBps: 10_125, minPriceVnd: 10_001, maxPriceVnd: 19_999 },
  { type: 'SET_COMPETITOR_RULE', regionId: 'industrial', skuId: 'noodle_cup', enabled: true, priceBps: 9_875,
    minPriceVnd: 11_111, maxPriceVnd: 22_222, rivalCompanyId: 'rival_company' },
  { type: 'SET_DMS_AUTO_EXPAND', enabled: true, regionIds: ['residential', 'industrial'], budgetVnd: 1_234_567 },
  { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: 'exclusive_offer', budgetVnd: 2_345_678 },
  { type: 'SET_DMS_CREDIT_POLICY', outletId: 'gt_factory_02', creditLimitVnd: 3_456_789 },
  { type: 'RUN_PROMOTION', campaignId: 'promotion_offer', budgetVnd: 4_567_890 },
  { type: 'RUN_MARKETING', campaignId: 'marketing_offer', budgetVnd: 5_678_901 },
  { type: 'TRANSFER_STAFF', role: 'warehouse', fromRegionId: 'industrial', toRegionId: 'residential', count: 2 },
  { type: 'HIRE_EXPERT', regionId: 'residential', profileId: 'expert_profile' },
  { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'training_program', count: 3 },
  { type: 'APPOINT_MANAGER', regionId: 'residential', ruleId: 'manager_rule' },
  { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'kpi_plan' },
  { type: 'SET_RETENTION', regionId: 'residential', role: 'warehouse', planId: null },
  { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'executive_profile' },
  { type: 'SET_HRMS_BUDGET', weeklyVnd: 6_789_012 },
  { type: 'SET_AUTO_HIRE', regionId: 'residential', role: 'admin',
    policy: { targetHeadcount: 7, maxHiresPerWeek: 2, executiveTitle: 'CFO' } },
  { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy: {
    targets: [{ regionId: 'residential', targetHeadcount: 4 }, { regionId: 'industrial', targetHeadcount: 2 }],
    maxTransfersPerWeek: 3, executiveTitle: null,
  } },
  { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: { regionIds: ['residential', 'industrial'], roles: ['warehouse', 'sales'],
    actions: ['TRANSFER_STAFF', 'HIRE'], maxWeeklySpendVnd: 7_890_123 } },
]
const regional: Command[] = [
  { type: 'HIRE', role: 'sales', count: 3, regionId: 'residential' },
  { type: 'LAYOFF', role: 'warehouse', count: 1, regionId: 'industrial' },
  { type: 'SET_WAGE', role: 'admin', weeklyVnd: 1_234_567, regionId: 'residential' },
]

function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-operations-draft-')); dirs.push(dir)
  const dbPath = join(dir, 'game.sqlite'), db = sqliteDb(dbPath)
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=1`) })
  const validateCommands = vi.fn<ServerEngine['validateCommands']>((_state, companyId, commands) => ({
    accepted: commands.map(command => ({ companyId, command })), rejected: [],
  }))
  // Only the engine boundary is faked: the server still validates, stores, locks and reloads drafts.
  const roundCommands = vi.fn<ServerEngine['roundCommands']>((state, config, content, commands) => {
    const inputs = Array.isArray(commands) ? new Map([[state.companies[0]!.id, commands]]) : commands
    return [...inputs].flatMap(([companyId, draft]) => validateCommands(state, companyId, draft, content, config).accepted)
  })
  const resolveWeek = vi.fn<ServerEngine['resolveWeek']>(state => {
    const reports: WeeklyReport[] = state.companies.filter(company => company.profile === 'PLAYER').map(company => ({
      matchId: state.matchId, companyId: company.id, round: state.round,
      kpi: { cash: company.cash, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [], competitors: [],
      revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0,
    }))
    return { state: { ...state, phase: 'RESOLVING', phaseDeadline: null }, report: reports[0]!, reports, ledger: [], stateHash: 'transport-only' }
  })
  const app = buildServer({ engine: { ...engine, validateCommands, roundCommands, resolveWeek,
    createInitialState: (config, content, players) => engine.createInitialState({ ...config, seed }, content, players),
  }, loadContent: () => fixtureContentMini, db, dbPath, now: () => now })
  return { app, db, validateCommands, roundCommands, resolveWeek }
}
type Harness = ReturnType<typeof harness>

async function setup(h: Harness, pvp: boolean) {
  const response = await h.app.inject({ method: 'POST', url: pvp ? '/api/rooms' : '/api/matches',
    payload: { contentVersion: fixtureContentMini.contentVersion, ...(pvp ? { displayName: 'Host' } : {}) } })
  expect(response.statusCode).toBe(200)
  const id = (pvp ? response.json().room.matchId : response.json().state.matchId) as string
  const cookies = [cookieOf(response.headers['set-cookie'])]
  if (pvp) {
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join',
      payload: { inviteCode: response.json().room.inviteCode, displayName: 'Guest' } })
    expect(joined.statusCode).toBe(200)
    cookies.push(cookieOf(joined.headers['set-cookie']))
    expect((await h.app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie: cookies[0]! } })).statusCode).toBe(200)
  }
  let version = 0
  for (const cookie of cookies) {
    const started = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })
    expect(started.statusCode).toBe(200)
    version = started.json().state.version
  }
  return { id, cookies, version }
}

async function ready(h: Harness, id: string, cookies: string[], version: number) {
  for (const [index, cookie] of cookies.entries()) {
    const response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie },
      payload: { expectedVersion: version, idempotencyKey: `ready-${index}` } })
    expect(response.statusCode).toBe(200)
    expect(response.json().state.phase).toBe(index === cookies.length - 1 ? 'REPORT' : 'PREPARE')
  }
}

it.each([false, true])('transports all 23 advanced commands and three regionId variants intact through draft and resolve (PvP=%s)', async pvp => {
  const h = harness()
  try {
    expect(advanced).toHaveLength(23)
    expect(advanced.map(command => command.type).sort()).toEqual(
      [...DmsCommandSchemas, ...HrmsCommandSchemas].map(schema => schema.shape.type.value).sort())
    const { id, cookies, version } = await setup(h, pvp)
    const commands = [...advanced, ...regional]
    const drafts = new Map<string, Command[]>()
    let readyVersion = version
    for (const [index, cookie] of cookies.entries()) {
      const companyId = pvp ? `player_${index + 1}` : 'player'
      const ownCommands = index === 0 ? commands : [{ type: 'SET_HRMS_BUDGET', weeklyVnd: null } satisfies Command]
      drafts.set(companyId, ownCommands)
      const payload = { round: 1, expectedVersion: version, idempotencyKey: `operations-${index}`, commands: ownCommands }
      const request = { method: 'PUT' as const, url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload }
      const response = await h.app.inject(request)
      expect(response.statusCode).toBe(200)
      const body = PutDraftResponseSchema.parse(response.json())
      expect(body).toEqual({ draft: payload, version: pvp ? version : version + 1, accepted: ownCommands, rejected: [] })
      expect(h.validateCommands).toHaveBeenLastCalledWith(expect.objectContaining({ matchId: id, phase: 'PREPARE' }),
        companyId, ownCommands, fixtureContentMini, expect.objectContaining({ mode: pvp ? 'PVP' : 'STANDARD_PVE' }))
      const stored = await h.db.get<{ draft_json: string }>('SELECT draft_json FROM drafts WHERE match_id=? AND round=1 AND company_id=?', id, companyId)
      expect(JSON.parse(stored!.draft_json)).toEqual({ draft: payload, response: body })
      const calls = h.validateCommands.mock.calls.length
      const retried = await h.app.inject(request)
      expect(retried.statusCode).toBe(200)
      expect(retried.json()).toEqual(body)
      expect(h.validateCommands).toHaveBeenCalledTimes(calls)
      readyVersion = body.version
    }
    expect(h.roundCommands).not.toHaveBeenCalled()
    expect(h.resolveWeek).not.toHaveBeenCalled()
    await ready(h, id, cookies, readyVersion)
    expect(h.roundCommands).toHaveBeenCalledTimes(1)
    const args = h.roundCommands.mock.calls[0]!
    expect(args[0]).toMatchObject({ matchId: id, phase: 'PREPARE', round: 1 })
    expect(args[3]).toEqual(pvp ? drafts : commands)
    if (pvp) expect(args[4]).toEqual(new Set())
    expect(h.resolveWeek).toHaveBeenCalledTimes(1)
    const accepted = [...drafts].flatMap(([companyId, rows]) => rows.map(command => ({ companyId, command })))
    expect(h.resolveWeek.mock.calls[0]![0]).toMatchObject({ phase: 'LOCKED', phaseDeadline: null })
    expect(h.resolveWeek.mock.calls[0]![1]).toBe(h.roundCommands.mock.results[0]!.value)
    expect(h.resolveWeek.mock.calls[0]![1]).toEqual(accepted)
    const result = await h.db.get<{ commands_json: string }>('SELECT commands_json FROM round_results WHERE match_id=? AND round=1', id)
    expect(JSON.parse(result!.commands_json)).toEqual(accepted)
  } finally { await h.app.close() }
})

it.each([false, true])('returns engine semantic rejections per family while retaining the original draft for lock-time validation (PvP=%s)', async pvp => {
  const h = harness()
  try {
    const { id, cookies, version } = await setup(h, pvp)
    const rejected = [
      { command: advanced[2]!, reason: 'DMS requires an active entitlement' },
      { command: advanced[12]!, reason: 'HRMS transfer exceeds available headcount' },
    ]
    const commands = [regional[0]!, ...rejected.map(row => row.command)]
    h.validateCommands.mockImplementation((_state, companyId, rows) => ({
      accepted: rows.filter(command => command.type === 'HIRE').map(command => ({ companyId, command })),
      rejected: rows.length ? rejected : [],
    }))
    const payload = { round: 1, expectedVersion: version, idempotencyKey: 'semantic-rejections', commands }
    const response = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie: cookies[0]! }, payload })
    expect(response.statusCode).toBe(200)
    const body = PutDraftResponseSchema.parse(response.json())
    expect(body).toEqual({ draft: payload, version: pvp ? version : version + 1, accepted: [regional[0]!], rejected })
    const companyId = pvp ? 'player_1' : 'player'
    const stored = await h.db.get<{ draft_json: string }>('SELECT draft_json FROM drafts WHERE match_id=? AND round=1 AND company_id=?', id, companyId)
    expect(JSON.parse(stored!.draft_json)).toEqual({ draft: payload, response: body })
    await ready(h, id, cookies, body.version)
    const input = h.roundCommands.mock.calls[0]![3]
    expect(Array.isArray(input) ? input : input.get(companyId)).toEqual(commands)
    expect(h.resolveWeek).toHaveBeenCalledTimes(1)
    expect(h.resolveWeek.mock.calls[0]![1]).toEqual([{ companyId, command: regional[0]! }])
  } finally { await h.app.close() }
})

it.each([false, true])('rejects unknown and malformed DMS/HRMS commands with BAD_REQUEST before engine or storage (PvP=%s)', async pvp => {
  const h = harness()
  try {
    const { id, cookies, version } = await setup(h, pvp)
    const before = await h.db.get('SELECT state_json,version FROM matches WHERE id=?', id)
    const malformed = [
      { type: 'SET_DMS_UNKNOWN', regionId: 'industrial' },
      { type: 'SET_HRMS_UNKNOWN', role: 'sales' },
      { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: -1 },
      { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 12_345, clientCostVnd: 1 },
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 0 },
      { type: 'SET_AUTO_HIRE', regionId: 'industrial', role: 'sales', policy: { targetHeadcount: 3, maxHiresPerWeek: '2', executiveTitle: null } },
      { type: 'HIRE', role: 'sales', count: 1, regionId: 42 },
      { type: 'LAYOFF', role: 'sales', count: 1, regionId: '' },
      { type: 'SET_WAGE', role: 'sales', weeklyVnd: 1_000_000, regionId: ['industrial'] },
    ]
    for (const [index, command] of malformed.entries()) {
      const response = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie: cookies[0]! },
        payload: { round: 1, expectedVersion: version, idempotencyKey: `invalid-${index}`, commands: [regional[0], command] } })
      expect(response.statusCode, command.type).toBe(400)
      expect(ApiErrorSchema.parse(response.json()), command.type).toEqual({ error: { code: 'BAD_REQUEST', message: 'Invalid params or body' } })
    }
    expect(h.validateCommands).not.toHaveBeenCalled()
    expect(h.roundCommands).not.toHaveBeenCalled()
    expect(h.resolveWeek).not.toHaveBeenCalled()
    expect(await h.db.get('SELECT state_json,version FROM matches WHERE id=?', id)).toEqual(before)
    expect(await h.db.all('SELECT * FROM drafts WHERE match_id=?', id)).toEqual([])
    expect(await h.db.all('SELECT * FROM round_results WHERE match_id=?', id)).toEqual([])
  } finally { await h.app.close() }
})
