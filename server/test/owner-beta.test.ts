import { afterEach, expect, it, onTestFailed, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { ApiErrorSchema, GetReportResponseSchema, GetStateResponseSchema, MatchChannelStateSchema, MatchFinanceStateSchema, ReadyResponseSchema, ResearchMatchStateSchema } from '@tc/contracts'
import type { Content, MatchState, TechOwnedProduct, WeeklyReport } from '@tc/contracts'
import { buildServer, type ServerEngine } from '../src/app.ts'
import { sqliteDb } from '../src/db.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const now = 1_800_000_000_000, seed = 242
const pick = { regionId: 'industrial', categoryId: 'C07' }
const unavailablePicks = [
  { regionId: 'industrial', categoryId: 'C14' },
  { regionId: 'suburban', categoryId: 'C06' },
  { regionId: 'suburban', categoryId: 'C14' },
]
const unavailableMessage = 'Khu này chưa có điểm bán nhận hàng cần bảo quản phù hợp.'
const cookieOf = (header: string | string[] | undefined) => String(header).split(';')[0]!

function harness(contentLoader = loadContent, overrides: Partial<ServerEngine> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-owner-beta-')); dirs.push(dir)
  const dbPath = join(dir, 'game.sqlite'), db = sqliteDb(dbPath)
  const app = buildServer({ engine: { ...engine, createInitialState: (...args) => {
    args[0].seed = seed
    return engine.createInitialState(...args)
  }, ...overrides }, loadContent: contentLoader, db, dbPath, now: () => now })
  return { app, db }
}

async function create(h: ReturnType<typeof harness>, pvp: boolean, seats = 1, contentVersion = 'an-phu-beta') {
  if (!pvp) {
    const response = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion } })
    expect(response.statusCode).toBe(200)
    return { id: response.json().state.matchId as string, cookies: [cookieOf(response.headers['set-cookie'])] }
  }
  const response = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { displayName: 'Host', contentVersion } })
  expect(response.statusCode).toBe(200)
  const room = response.json().room, cookies = [cookieOf(response.headers['set-cookie'])]
  for (let i = 1; i < seats; i++) {
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: room.inviteCode, displayName: `Guest ${i}` } })
    expect(joined.statusCode).toBe(200)
    cookies.push(cookieOf(joined.headers['set-cookie']))
  }
  expect((await h.app.inject({ method: 'POST', url: `/api/rooms/${room.matchId}/start`, headers: { cookie: cookies[0]! } })).statusCode).toBe(200)
  return { id: room.matchId as string, cookies }
}

function addPrivateSlices(state: MatchState) {
  state.channelsState = MatchChannelStateSchema.parse({ companies: state.companies.map(({ id }) => ({
    companyId: id,
    // Synthetic site ids are not in content: keep the site closed so engine code never looks up its region.
    retailSites: [{ siteId: `site-${id}`, companyId: id, status: 'CLOSED', signedWeek: 1, activationWeek: 2, closedWeek: 3,
      openingCostVnd: 1_000, weeklyRentVnd: 100, weeklyFixedCashCostVnd: 200 }],
    onlineChannels: [{ companyId: id, kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }],
    ownedShelfLots: [{ id: `shelf-${id}`, skuId: 'C07-01', owner: { kind: 'COMPANY', companyId: id },
      location: { kind: 'OWNED_SHELF', companyId: id, siteId: `site-${id}` }, supplierCompanyId: null,
      qty: 10, unitCostVnd: 100, costRemainderVnd: 0, receivedDay: 7, expiryDay: 30 }],
    channelMix: [{ skuId: 'C07-01', gtBps: 5000, ownedStoreBps: 3000, marketplaceBps: 2000, d2cBps: 0 }],
    onlinePrices: [{ skuId: 'C07-01', kind: 'MARKETPLACE', priceVnd: 1_000 }],
    onlineOrders: [{ id: `order-${id}`, companyId: id, kind: 'MARKETPLACE', payment: 'PLATFORM', status: 'DELIVERED',
      cohortId: `secret-cohort-${id}`, demandOriginId: `secret-origin-${id}`,
      lines: [{ skuId: 'C07-01', qty: 1, unitPriceVnd: 1_000 }], allocations: [{ lotId: `shipped-${id}`, skuId: 'C07-01', qty: 1 }],
      placedDay: 8, dispatchedDay: 8, deliveredDay: 9, refusedDay: null, returnedDay: null,
      grossVnd: 1_000, recognizedRevenueVnd: 1_000,
      fees: { platformVnd: 100, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 },
      settlement: { dueDay: 10, amountVnd: 900, outstandingVnd: 900 } }],
  })) })
  state.financeState = MatchFinanceStateSchema.parse({ companies: state.companies.map(({ id }, index) => ({
    companyId: id, creditLimits: { receivableLimitVnd: 10_000 + index, payableLimitVnd: 20_000 + index },
    loans: [{ id: `loan-${id}`, companyId: id, lenderId: 'lender', principalVnd: 100_000, outstandingPrincipalVnd: 90_000,
      outstandingInterestVnd: 200, rateBpsPerPeriod: 100, periodDays: 7, openedDay: 0, dueDay: 100, lastAccruedDay: 14, interestRemainder: 12 }],
    supplierCredits: [{ purchaseOrderId: `credit-po-${id}`, paymentTermDays: 14 }],
  })) })
  const ids = state.companies.map(({ id }) => id).sort()
  const expansion = loadContent('an-phu-beta').operations!.dms!.expansionTerms.find(row => row.regionId === 'industrial')!
  state.dmsState = { companies: ids.map(companyId => ({ companyId, salesAssignments: [], discounts: [],
    expansions: [{ ...expansion, outletIds: [...expansion.outletIds].sort(),
      committedDay: 14, readyDay: 14 + expansion.leadTimeDays, completedDay: null }] })) }
  state.erpState = { companies: ids.map(companyId => ({ companyId, budget: { companyId, departments: [{ departmentId: `erp-${companyId}`, limitVnd: 1, reservedVnd: 0 }] } })) }
  state.hrmsState = { companies: ids.map(companyId => ({ companyId, groups: [], wagePolicies: [{ regionId: 'industrial', role: 'sales', weeklyVnd: 1 }] })) }
}

it.each([false, true])('projects only own channels and finance across match/round views (PvP=%s)', async pvp => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=3`) })
  const h = harness()
  try {
    const { id, cookies } = await create(h, pvp, pvp ? 8 : 1)
    for (const cookie of cookies) {
      const started = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })
      expect(started.statusCode).toBe(200)
    }
    const row = (await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!
    const state: MatchState = JSON.parse(row.state_json)
    expect(state.companies).toHaveLength(pvp ? 8 : 4)
    state.round = 3
    for (const tech of state.techState!.companies) tech.shop.week = 3
    addPrivateSlices(state)
    await h.db.run('UPDATE matches SET state_json=?,round=3 WHERE id=?', JSON.stringify(state), id)
    for (const [index, cookie] of cookies.entries()) {
      const companyId = pvp ? `player_${index + 1}` : 'player'
      const channel = state.channelsState!.companies.find(row => row.companyId === companyId)!
      const finance = state.financeState!.companies.find(row => row.companyId === companyId)!
      for (const suffix of ['state', 'rounds/3/draft/preview']) {
        const response = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/${suffix}`, headers: { cookie } })
        expect(response.statusCode).toBe(200)
        const owner = GetStateResponseSchema.parse(response.json()).state
        expect(owner.channels).toEqual({ ...channel, onlineOrders: channel.onlineOrders.map(({ cohortId: _cohort, demandOriginId: _origin, ...order }) => order) })
        expect(owner.finance).toEqual(finance)
        for (const key of ['dms', 'erp', 'hrms'] as const) {
          expect(owner[key]).toEqual(state[`${key}State`]!.companies.find(row => row.companyId === companyId))
          expect(owner).not.toHaveProperty(`${key}State`)
        }
        expect(owner.channels!.onlineOrders[0]!.settlement).toEqual({ dueDay: 10, amountVnd: 900, outstandingVnd: 900 })
        expect(owner).not.toHaveProperty('channelsState')
        expect(owner).not.toHaveProperty('financeState')
        expect(response.body).not.toContain('secret-cohort')
        expect(response.body).not.toContain('secret-origin')
        for (const rival of state.companies.filter(row => row.id !== companyId)) {
          for (const prefix of ['site-', 'shelf-', 'order-', 'loan-', 'credit-po-', 'dms-', 'out-', 'erp-']) expect(response.body).not.toContain(`${prefix}${rival.id}`)
        }
      }
    }
    if (pvp) {
      const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/3/ready`, headers: { cookie: cookies[0]! },
        payload: { expectedVersion: state.version, idempotencyKey: 'owner-channels' } })
      expect(ready.statusCode).toBe(200)
      expect(ready.json().state.finance).toEqual(state.financeState!.companies[0])
      expect(ready.json().state.channels.companyId).toBe('player_1')
      expect(ready.json().report).toBeNull()
    }
  } finally { await h.app.close() }
})

it.each([[false, true], [true, true], [false, false], [true, false]])('rejects direct setup without regional storage before saving the pick (PvP=%s, capabilities=%s)', async (pvp, capabilities) => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=0`) })
  const beta = structuredClone(loadContent('an-phu-beta'))
  const frozen = beta.categories.find(row => row.storage === 'frozen')!
  expect(frozen).toBeDefined()
  const industrialClusters = new Set(beta.clusters.filter(row => row.regionId === 'industrial').map(row => row.id))
  for (const outlet of beta.outlets.filter(row => industrialClusters.has(row.clusterId))) {
    outlet.storage = 'ambient'
    outlet.storageCapabilities = { ambient: true, chilled: false, frozen: false, fresh: false }
  }
  if (!capabilities) for (const outlet of beta.outlets) delete outlet.storageCapabilities
  const h = harness(version => version === 'an-phu-beta' ? beta : loadContent(version))
  try {
    const { id, cookies } = await create(h, pvp, pvp ? 2 : 1)
    const headers = { cookie: cookies[0]! }
    const before = await h.db.get('SELECT state_json FROM matches WHERE id=?', id)
    const rejected = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers,
      payload: { regionId: 'industrial', categoryId: frozen.id } })
    expect(rejected.statusCode).toBe(400)
    expect(ApiErrorSchema.parse(rejected.json())).toEqual({ error: { code: 'INVALID_START', message: unavailableMessage } })
    expect(await h.db.get('SELECT state_json FROM matches WHERE id=?', id)).toEqual(before)
    if (pvp) expect(await h.db.get('SELECT setup_pick_json FROM room_seats WHERE match_id=? AND company_id=?', id, 'player_1')).toEqual({ setup_pick_json: null })
    const allowed = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers, payload: pick })
    expect(allowed.statusCode).toBe(200)
    if (pvp) expect(await h.db.get('SELECT setup_pick_json FROM room_seats WHERE match_id=? AND company_id=?', id, 'player_1'))
      .toEqual({ setup_pick_json: JSON.stringify(pick) })
  } finally { await h.app.close() }
})

it.each([false, true])('rejects all three unavailable Beta picks atomically before engine setup (PvP=%s)', async pvp => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=0`) })
  const setupPicks = vi.fn(engine.setupPicks), startMatch = vi.fn(engine.startMatch)
  const h = harness(loadContent, { setupPicks, startMatch })
  try {
    const { id, cookies } = await create(h, pvp, pvp ? 2 : 1)
    const headers = { cookie: cookies[0]! }
    if (pvp) {
      expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers, payload: pick })).statusCode).toBe(200)
      await h.db.run('UPDATE room_seats SET last_seen_at=? WHERE match_id=?', now - 1000, id)
    }
    const before = await h.db.get('SELECT * FROM matches WHERE id=?', id)
    const seatsBefore = await h.db.all('SELECT * FROM room_seats WHERE match_id=? ORDER BY company_id', id)
    const roomBefore = await h.db.get('SELECT * FROM rooms WHERE match_id=?', id)
    for (const payload of unavailablePicks) {
      const response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers, payload })
      expect(response.statusCode).toBe(400)
      expect(response.json()).toEqual({ error: { code: 'INVALID_START', message: unavailableMessage } })
      expect(await h.db.get('SELECT * FROM matches WHERE id=?', id)).toEqual(before)
      expect(await h.db.all('SELECT * FROM room_seats WHERE match_id=? ORDER BY company_id', id)).toEqual(seatsBefore)
      expect(await h.db.get('SELECT * FROM rooms WHERE match_id=?', id)).toEqual(roomBefore)
    }
    expect(setupPicks).not.toHaveBeenCalled()
    expect(startMatch).not.toHaveBeenCalled()
  } finally { await h.app.close() }
})

it.each([false, true])('accepts every other open Beta seat (PvP=%s)', async pvp => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=0`) })
  const h = harness()
  try {
    const content = loadContent('an-phu-beta')
    const { id, cookies } = await create(h, pvp, pvp ? 2 : 1)
    const before = (await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!
    for (const region of content.regions.filter(row => row.open)) for (const category of content.categories) {
      if (unavailablePicks.some(row => row.regionId === region.id && row.categoryId === category.id)) continue
      const payload = { regionId: region.id, categoryId: category.id }
      const response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie: cookies[0]! }, payload })
      expect(response.statusCode, `${region.id}-${category.id}`).toBe(200)
      if (pvp) {
        expect(response.json().state.phase).toBe('SETUP')
        expect(await h.db.get('SELECT setup_pick_json FROM room_seats WHERE match_id=? AND company_id=?', id, 'player_1'))
          .toEqual({ setup_pick_json: JSON.stringify(payload) })
      } else {
        expect(response.json().state).toMatchObject({ phase: 'PREPARE', company: payload })
        await h.db.run("UPDATE matches SET state_json=?,version=0,phase='SETUP',round=0,deadline=NULL WHERE id=?", before.state_json, id)
      }
    }
  } finally { await h.app.close() }
}, 30_000)

it.each([false, true])('ignores unavailable picks on already-started matches (PvP=%s)', async pvp => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=1`) })
  const setupPicks = vi.fn(engine.setupPicks), startMatch = vi.fn(engine.startMatch)
  const h = harness(loadContent, { setupPicks, startMatch })
  try {
    const { id, cookies } = await create(h, pvp)
    const headers = { cookie: cookies[0]! }
    const started = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers, payload: pick })
    expect(started.statusCode).toBe(200)
    expect(started.json().state.phase).toBe('PREPARE')
    setupPicks.mockClear(); startMatch.mockClear()
    const before = await h.db.get('SELECT * FROM matches WHERE id=?', id)
    for (const payload of unavailablePicks) {
      const response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers, payload })
      expect(response.statusCode).toBe(200)
      expect(response.json()).toEqual(started.json())
      expect(await h.db.get('SELECT * FROM matches WHERE id=?', id)).toEqual(before)
    }
    expect(setupPicks).not.toHaveBeenCalled()
    expect(startMatch).not.toHaveBeenCalled()
  } finally { await h.app.close() }
})

it.each([false, true])('keeps legacy setup without explicit storage capabilities unchanged and Beta slices absent (PvP=%s)', async pvp => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=0`) })
  const h = harness()
  try {
    const content: Content = loadContent('an-phu-m1')
    expect(content.outlets.every(row => row.storageCapabilities === undefined)).toBe(true)
    const { id, cookies } = await create(h, pvp, 1, 'an-phu-m1')
    const response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie: cookies[0]! }, payload: pick })
    expect(response.statusCode).toBe(200)
    expect(response.json().state).not.toHaveProperty('channels')
    expect(response.json().state).not.toHaveProperty('finance')
    expect(response.json().state).not.toHaveProperty('research')
  } finally { await h.app.close() }
})

function addResearch(state: MatchState, throughRound: number) {
  state.researchState = ResearchMatchStateSchema.parse({ matchId: state.matchId, throughRound,
    companies: state.companies.map(({ id }, index) => ({ companyId: id, throughRound,
      history: Array.from({ length: throughRound }, (_, i) => ({ companyId: id, round: i + 1,
        sectors: [{ categoryId: 'C07', packsSold: 100 + index, revenueVnd: 20_000 + index, contributionVnd: -100 - index }],
        cashVnd: 50_000 + index, inventoryCostVnd: 1000 + index, receivablesVnd: 2000 + index,
        payablesVnd: 3000 + index, wagesVnd: 4000 + index, profitVnd: -5000 - index,
      })),
    })),
  })
}

function dwhProduct(stars: TechOwnedProduct['stars']): TechOwnedProduct {
  const product = loadContent('an-phu-beta').tech!.products.find(row => row.familyId === 'dwh')!
  return { productId: product.id, familyId: product.familyId, vendorId: product.vendorId, stars,
    purchasePaymentsVnd: Array.from({ length: stars }, () => 1_000_000), equipped: true,
    lastUpkeepWeek: 52, suspendedFromWeek: null, arrears: [] }
}

it('retains only the latest free research row in a fresh no-DWH match through save/load', async () => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=2`) })
  const h = harness()
  try {
    const { id, cookies } = await create(h, false)
    const headers = { cookie: cookies[0]! }
    const started = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers, payload: pick })
    expect(started.statusCode).toBe(200)
    let owner = GetStateResponseSchema.parse(started.json()).state
    expect(owner.research).toMatchObject({ throughRound: 0, windowWeeks: 1, history: [] })
    for (let round = 1; round <= 2; round++) {
      const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/${round}/ready`, headers,
        payload: { expectedVersion: owner.version, idempotencyKey: `free-research-${round}` } })
      expect(ready.statusCode).toBe(200)
      owner = ReadyResponseSchema.parse(ready.json()).state
      expect(owner.research).toMatchObject({ throughRound: round, windowWeeks: 1, history: [{ companyId: 'player', round }] })
      const stored: MatchState = JSON.parse((await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json)
      const own = stored.researchState!.companies.find(row => row.companyId === 'player')!
      expect(own.history).toEqual([])
      expect(owner.research!.history).toEqual([own.latestFreeRow])
      const next = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/next?round=${round}`, headers })
      expect(next.statusCode).toBe(200)
      owner = GetStateResponseSchema.parse(next.json()).state
      expect(owner.round).toBe(round + 1)
      expect(owner.research!.history).toEqual([own.latestFreeRow])
      const preview = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/${round + 1}/draft/preview`, headers })
      expect(preview.statusCode).toBe(200)
      expect(GetStateResponseSchema.parse(preview.json()).state.research).toEqual(owner.research)
    }
    const reloaded = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers })
    expect(reloaded.statusCode).toBe(200)
    expect(GetStateResponseSchema.parse(reloaded.json()).state.research).toEqual(owner.research)
  } finally { await h.app.close() }
})

it.each([0, 1, 2, 3, 'benched', 'suspended'] as const)('isolates research on eight seats at the contract DWH tier %s', async tier => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=52`) })
  const h = harness()
  try {
    const { id, cookies } = await create(h, true, 8)
    for (const cookie of cookies) expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })).statusCode).toBe(200)
    const state: MatchState = JSON.parse((await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json)
    state.round = 52; state.phase = 'REPORT'; state.phaseDeadline = null
    addResearch(state, 52)
    for (const research of state.researchState!.companies) research.latestFreeRow = structuredClone(research.history.at(-1)!)
    for (const company of state.techState!.companies) {
      company.shop.week = 52
      company.products = tier === 0 ? [] : [dwhProduct(typeof tier === 'number' ? tier : 3)]
      if (tier === 'benched') company.products[0]!.equipped = false
      if (tier === 'suspended') {
        company.products[0]!.suspendedFromWeek = 52
        company.products[0]!.lastUpkeepWeek = 51
        company.products[0]!.arrears = [{ payableId: 'unpaid-dwh', week: 51, outstandingVnd: 1000 }]
      }
    }
    await h.db.run("UPDATE matches SET state_json=?,phase='REPORT',round=52,deadline=NULL WHERE id=?", JSON.stringify(state), id)
    const windowWeeks = typeof tier === 'number' && tier > 0 ? [0, 4, 12, 52][tier]! : 1
    for (const [index, cookie] of cookies.entries()) {
      const companyId = `player_${index + 1}`
      for (const method of ['GET', 'POST'] as const) {
        const response = await h.app.inject({ method, url: `/api/matches/${id}/${method === 'GET' ? 'state' : 'start'}`,
          headers: { cookie }, ...(method === 'POST' ? { payload: pick } : {}) })
        expect(response.statusCode).toBe(200)
        const owner = GetStateResponseSchema.parse(response.json()).state
        const history = state.researchState!.companies.find(row => row.companyId === companyId)!.history
        expect(owner.research).toEqual({ matchId: id, companyId, throughRound: 52, windowWeeks,
          history: history.filter(row => row.round > 52 - windowWeeks) })
        expect(owner.research!.history).toHaveLength(windowWeeks)
        expect(owner).not.toHaveProperty('researchState')
        expect(owner.competitors).toEqual(state.publicSignals.filter(row => row.companyId !== companyId))
      }
    }
    expect(JSON.parse((await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json).researchState).toEqual(state.researchState)
  } finally { await h.app.close() }
})

it('applies the research window to draft previews and Ready responses without truncating stored history', async () => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=52`) })
  const h = harness()
  try {
    const { id, cookies } = await create(h, true, 8)
    for (const cookie of cookies) expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })).statusCode).toBe(200)
    const state: MatchState = JSON.parse((await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json)
    state.round = 52
    addResearch(state, 51)
    for (const company of state.techState!.companies) { company.shop.week = 52; company.products = [dwhProduct(1)] }
    const benched = state.techState!.companies[1]!
    benched.products = [{ ...dwhProduct(3), equipped: false }]
    await h.db.run('UPDATE matches SET state_json=?,round=52 WHERE id=?', JSON.stringify(state), id)
    const cookie = cookies[0]!, expected = state.researchState!.companies[0]!.history.slice(-4)
    const preview = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/52/draft/preview`, headers: { cookie } })
    expect(preview.statusCode).toBe(200)
    expect(preview.json().state.research.history).toEqual(expected)
    const commands = [{ type: 'EQUIP_TECH', productId: benched.products[0]!.productId, sellReplaced: false }]
    const draft = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/52/draft`, headers: { cookie: cookies[1]! },
      payload: { round: 52, expectedVersion: state.version, idempotencyKey: 'preview-dwh', commands } })
    expect(draft.statusCode).toBe(200)
    expect(draft.json().accepted).toEqual(commands)
    const planned = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/52/draft/preview`, headers: { cookie: cookies[1]! } })
    expect(planned.statusCode).toBe(200)
    expect(planned.json().state.tech.company.products[0].equipped).toBe(true)
    expect(planned.json().state.research).toMatchObject({ windowWeeks: 1, history: state.researchState!.companies[1]!.history.slice(-1) })
    const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/52/ready`, headers: { cookie },
      payload: { expectedVersion: state.version, idempotencyKey: 'research-ready' } })
    expect(ready.statusCode).toBe(200)
    expect(ready.json().state.research.history).toEqual(expected)
    expect(ready.json().report).toBeNull()
    expect(JSON.parse((await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json).researchState).toEqual(state.researchState)
  } finally { await h.app.close() }
})

it.each([false, true])('returns only owner channel revenue and telemetry in Ready, retries and report reads (PvP=%s)', async pvp => {
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=1`) })
  const reports: WeeklyReport[] = []
  const h = harness(loadContent, { resolveWeek: state => {
    reports.push(...state.companies.filter(row => row.profile === 'PLAYER').map((company, i) => ({
      matchId: state.matchId, companyId: company.id, round: state.round,
      kpi: { cash: company.cash, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [],
      revenue: 123_000 + i, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0,
      channelRevenue: [{ channel: 'MARKETPLACE' as const, revenueVnd: 123_000 + i, packs: 7 + i }],
      ownStockoutDays: i,
      openingGtDay1: { deliveredPacks: 10 + i, shelfBeforeSalesPacks: 10 + i, shelfAfterSalesPacks: 3, demandFulfilledPacks: 7 + i, marketLostDemand: [] },
      competitors: state.publicSignals.filter(row => row.companyId !== company.id),
    })))
    return { state, report: reports[0]!, reports, ledger: [], stateHash: 'channel-revenue-test' }
  } })
  try {
    const { id, cookies } = await create(h, pvp, pvp ? 8 : 1)
    for (const cookie of cookies) expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })).statusCode).toBe(200)
    const state: MatchState = JSON.parse((await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json)
    for (const [index, cookie] of cookies.entries()) {
      const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie },
        payload: { expectedVersion: state.version, idempotencyKey: `channel-ready-${index}` } })
      expect(ready.statusCode).toBe(200)
      if (index < cookies.length - 1) expect(ready.json().report).toBeNull()
      else expect(ready.json().report).toEqual({ ...reports[index], marketNews: [] })
    }
    for (const [index, cookie] of cookies.entries()) {
      const companyId = pvp ? `player_${index + 1}` : 'player'
      const report = reports.find(row => row.companyId === companyId)!
      for (const retry of [false, true]) {
        const response = await h.app.inject({ method: retry ? 'POST' : 'GET', url: `/api/matches/${id}/rounds/1/${retry ? 'ready' : 'report'}`, headers: { cookie },
          ...(retry ? { payload: { expectedVersion: state.version, idempotencyKey: `channel-ready-${index}` } } : {}) })
        expect(response.statusCode).toBe(200)
        const own = GetReportResponseSchema.parse({ report: response.json().report }).report
        expect(own.companyId).toBe(companyId)
        expect(own.channelRevenue).toEqual(report.channelRevenue)
        expect(own.ownStockoutDays).toBe(report.ownStockoutDays)
        expect(own.openingGtDay1).toEqual(report.openingGtDay1)
        expect(own.competitors).toEqual(report.competitors)
        for (const signal of own.competitors) {
          expect(signal).not.toHaveProperty('ownStockoutDays')
          expect(signal).not.toHaveProperty('openingGtDay1')
        }
        for (const rival of reports.filter(row => row.companyId !== companyId)) {
          expect(response.json().report.channelRevenue).not.toEqual(rival.channelRevenue)
        }
      }
    }
  } finally { await h.app.close() }
})
