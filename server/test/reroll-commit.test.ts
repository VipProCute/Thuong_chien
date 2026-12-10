import { afterEach, expect, it, onTestFailed } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { ApiErrorSchema, GetStateResponseSchema } from '@tc/contracts'
import type { Command, LedgerEntry, MatchConfig, MatchState, ValidatedCommand } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { sqliteDb } from '../src/db.ts'
import { verifyRoundIntegrity } from '../src/state-digest.ts'
import { previewTechDraft } from '../src/tech.ts'

const seed = 323
const dirs: string[] = []
const content = loadContent('an-phu-beta')
const reroll: Command = { type: 'REROLL_SHOP' }
const message = 'Lượt thuê tư vấn đã chốt; phải giữ nguyên trước các lệnh công nghệ khác và không được hoàn phí.'
const cookieOf = (header: string | string[] | undefined) => String(header).split(';')[0]!
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

function harness(fallback = false, matchContent = content) {
  const loadMatchContent = (version: string) => version === matchContent.contentVersion ? matchContent : loadContent(version)
  const dir = mkdtempSync(join(tmpdir(), 'tc-reroll-')); dirs.push(dir)
  const dbPath = join(dir, 'game.sqlite')
  let now = 1_800_000_000_000
  const fixedEngine = { ...engine,
    createInitialState: (...args: Parameters<typeof engine.createInitialState>) => {
      args[0].seed = seed
      return engine.createInitialState(...args)
    },
    resolveWeek: (...args: Parameters<typeof engine.resolveWeek>) => {
      if (fallback && args[1].some(row => row.command.type !== 'REROLL_SHOP')) throw new Error('Injected ordinary-command failure')
      return engine.resolveWeek(...args)
    },
  }
  const h = { db: sqliteDb(dbPath), app: undefined as unknown as ReturnType<typeof buildServer>,
    advance: (ms: number) => { now += ms },
    restart: async () => {
      await h.app.close()
      h.db = sqliteDb(dbPath)
      h.app = buildServer({ engine: fixedEngine, loadContent: loadMatchContent, db: h.db, dbPath, now: () => now })
    },
  }
  h.app = buildServer({ engine: fixedEngine, loadContent: loadMatchContent, db: h.db, dbPath, now: () => now })
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=1`) })
  return h
}
type Harness = ReturnType<typeof harness>

async function start(h: Harness, pvp: boolean) {
  const created = await h.app.inject({ method: 'POST', url: pvp ? '/api/rooms' : '/api/matches',
    payload: pvp ? { displayName: 'Host', weeks: 52 } : { weeks: 52 } })
  expect(created.statusCode).toBe(200)
  const a = cookieOf(created.headers['set-cookie'])
  const id: string = pvp ? created.json().room.matchId : created.json().state.matchId
  let b = ''
  if (pvp) {
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: {
      inviteCode: created.json().room.inviteCode, displayName: 'Guest',
    } })
    expect(joined.statusCode).toBe(200)
    b = cookieOf(joined.headers['set-cookie'])
    expect((await h.app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie: a } })).statusCode).toBe(200)
  }
  for (const cookie of pvp ? [a, b] : [a]) {
    expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie },
      payload: { regionId: 'industrial', categoryId: 'C07' } })).statusCode).toBe(200)
  }
  const state = await getState(h, id, a)
  return { id, a, b, state, companyId: state.company.id, url: `/api/matches/${id}/rounds/1/draft` }
}
async function getState(h: Harness, id: string, cookie: string) {
  const response = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
  expect(response.statusCode).toBe(200)
  return GetStateResponseSchema.parse(response.json()).state
}
async function preview(h: Harness, r: Awaited<ReturnType<typeof start>>) {
  const response = await h.app.inject({ method: 'GET', url: `${r.url}/preview`, headers: { cookie: r.a } })
  expect(response.statusCode).toBe(200)
  return GetStateResponseSchema.parse(response.json()).state
}
async function ready(h: Harness, r: Awaited<ReturnType<typeof start>>, cookie: string, version: number) {
  return h.app.inject({ method: 'POST', url: `/api/matches/${r.id}/rounds/1/ready`, headers: { cookie },
    payload: { expectedVersion: version, idempotencyKey: `ready-${cookie === r.a ? 'a' : 'b'}` } })
}
async function assertFee(h: Harness, id: string, companyId: string, count: number) {
  const rows = await h.db.all<{ entry_json: string }>('SELECT entry_json FROM ledger_entries WHERE match_id=? AND company_id=?', id, companyId)
  const fees = rows.map(row => JSON.parse(row.entry_json) as LedgerEntry).filter(entry => entry.cause === 'Làm mới cửa hàng công nghệ')
  expect(fees).toHaveLength(count)
  expect(fees.flatMap(entry => entry.lines).filter(line => line.account === 'cash').reduce((sum, line) => sum + line.credit, 0)).toBe(count * content.tech!.rules.rerollCostVnd)
  expect(fees.flatMap(entry => entry.lines).filter(line => line.account === 'tech_fees').reduce((sum, line) => sum + line.debit, 0)).toBe(count * content.tech!.rules.rerollCostVnd)
}

it.each([false, true].flatMap(pvp => [1, 2].map(count => ({ pvp, count }))))(
  'S10 ERROR sticky rerolls survive purchase undo retries and restart pvp=$pvp count=$count seed=323 week=1', async ({ pvp, count }) => {
    const h = harness()
    try {
      const r = await start(h, pvp)
      let version = r.state.version, serial = 0
      const put = async (commands: Command[]) => {
        const payload = { round: 1, expectedVersion: version, idempotencyKey: `draft-${++serial}`, commands }
        const response = await h.app.inject({ method: 'PUT', url: r.url, headers: { cookie: r.a }, payload })
        if (response.statusCode === 200) version = response.json().version
        return { response, payload }
      }
      expect((await put([{ type: 'BUY_DIRECT_ACTIVE', productId: 'misa_dms', equip: false }, reroll])).response.statusCode).toBe(409)
      for (let n = 1; n <= count; n++) {
        const commands = Array.from({ length: n }, () => reroll)
        const { response, payload } = await put(commands)
        expect(response.statusCode).toBe(200)
        expect(response.json().accepted).toEqual(commands)
        expect((await h.app.inject({ method: 'PUT', url: r.url, headers: { cookie: r.a }, payload })).json()).toEqual(response.json())
        const view = await preview(h, r)
        expect(view.tech!.company.shop.rerollsUsed).toBe(n)
        expect(view.tech!.company.shop.offers.every(offer => offer.refreshIndex === n)).toBe(true)
        expect(view.company.cash).toBe(r.state.company.cash - n * content.tech!.rules.rerollCostVnd)
        expect(view.tech!.company.shop.offers.map(offer => offer.offerId)).not.toEqual(r.state.tech!.company.shop.offers.map(offer => offer.offerId))
        const before = await h.db.get('SELECT * FROM drafts WHERE match_id=? AND company_id=?', r.id, r.companyId)
        for (const invalid of [commands.slice(1), [{ type: 'SET_TECH_FOCUS', productId: null }, ...commands] as Command[]]) {
          const rejected = (await put(invalid)).response
          expect(rejected.statusCode).toBe(409)
          expect(ApiErrorSchema.parse(rejected.json())).toEqual({ error: { code: 'REROLL_COMMITTED', message } })
          expect(await h.db.get('SELECT * FROM drafts WHERE match_id=? AND company_id=?', r.id, r.companyId)).toEqual(before)
          expect(await preview(h, r)).toEqual(view)
        }
      }
      const commands = Array.from({ length: count }, () => reroll)
      const rolled = await preview(h, r)
      const offer = rolled.tech!.company.shop.offers.find(offer => offer.status === 'AVAILABLE')!
      if (offer.status !== 'AVAILABLE') throw new Error('Expected an available rerolled offer')
      const purchase: Command[] = [...commands, { type: 'BUY_OFFER', offerId: offer.offerId, equip: false }]
      expect((await put(purchase)).response.json().accepted).toEqual(purchase)
      expect((await preview(h, r)).tech!.company.shop.offers.find(row => row.offerId === offer.offerId)!.status).toBe('SOLD')
      expect((await put(commands)).response.statusCode).toBe(200)
      expect((await preview(h, r)).tech).toEqual(rolled.tech)
      const last = await put(purchase)
      expect(last.response.statusCode).toBe(200)
      const beforeRestart = await preview(h, r)
      await h.restart()
      expect(await preview(h, r)).toEqual(beforeRestart)
      expect((await h.app.inject({ method: 'PUT', url: r.url, headers: { cookie: r.a }, payload: last.payload })).json()).toEqual(last.response.json())
      expect((await put([])).response.statusCode).toBe(409)
      // PvP commitments are private and scoped to one company, not the entire room.
      if (pvp) {
        const guest = await h.app.inject({ method: 'PUT', url: r.url, headers: { cookie: r.b }, payload: {
          round: 1, expectedVersion: version, idempotencyKey: 'guest-empty', commands: [],
        } })
        expect(guest.statusCode).toBe(200)
        expect((await getState(h, r.id, r.b)).tech!.company.shop.rerollsUsed).toBe(0)
      }
      const prepared = await h.db.get<{ state_json: string; config_json: string }>('SELECT state_json,config_json FROM matches WHERE id=?', r.id)
      const state: MatchState = JSON.parse(prepared!.state_json), config: MatchConfig = JSON.parse(prepared!.config_json)
      const inputs = pvp ? new Map([[r.companyId, purchase], ['player_2', []]]) : purchase
      const all = engine.roundCommands(state, config, content, inputs)
      const atLock = previewTechDraft(state, config, content, r.companyId, all.filter(row => row.companyId === r.companyId))
      expect(atLock.techState!.companies.find(row => row.companyId === r.companyId)!.shop).toEqual(beforeRestart.tech!.company.shop)
      const expected = engine.resolveWeek({ ...state, phase: 'LOCKED', phaseDeadline: null, version: version + 1 }, all, config, content)
      const firstReady = await ready(h, r, r.a, version)
      expect(firstReady.statusCode).toBe(200)
      if (pvp) expect((await ready(h, r, r.b, version)).statusCode).toBe(200)
      const resolved = await getState(h, r.id, r.a)
      expect(resolved.phase).toBe('REPORT')
      // The normal lock generates next week's shop; its state must match uninterrupted resolution.
      expect(resolved.tech!.company).toEqual(expected.state.techState!.companies.find(row => row.companyId === r.companyId))
      expect(resolved.company.cash).toBe(expected.state.companies.find(row => row.id === r.companyId)!.cash)
      const result = await h.db.get<any>('SELECT * FROM round_results WHERE match_id=? AND round=1', r.id)
      verifyRoundIntegrity(result, expected)
      await assertFee(h, r.id, r.companyId, count)
      expect((await ready(h, r, r.a, version)).statusCode).toBe(200)
      await h.restart()
      expect(await getState(h, r.id, r.a)).toEqual(resolved)
      await assertFee(h, r.id, r.companyId, count)
      expect(await h.db.get('SELECT COUNT(*) AS count FROM round_results WHERE match_id=?', r.id)).toEqual({ count: 1 })
    } finally { await h.app.close() }
  }, 30_000,
)

it.each(['pve-deadline', 'pvp-deadline', 'takeover-ready', 'takeover-deadline', 'ready-offline', 'reconnect'] as const)(
  'S10 ERROR committed reroll survives %s seed=323 week=1', async path => {
    const h = harness()
    try {
      const r = await start(h, path !== 'pve-deadline')
      const draft = await h.app.inject({ method: 'PUT', url: r.url, headers: { cookie: r.a }, payload: {
        round: 1, expectedVersion: r.state.version, idempotencyKey: 'boundary-draft', commands: [reroll],
      } })
      expect(draft.statusCode).toBe(200)
      const version = draft.json().version
      const view = await preview(h, r)
      if (path === 'ready-offline') expect((await ready(h, r, r.a, version)).statusCode).toBe(200)
      if (path === 'takeover-ready' || path === 'takeover-deadline' || path === 'ready-offline' || path === 'reconnect') h.advance(10_000)
      if (path === 'reconnect') {
        await getState(h, r.id, r.a)
        expect((await preview(h, r)).tech).toEqual(view.tech)
        // Renew the other seat too, so reconnect does not resolve against an offline guest.
        await getState(h, r.id, r.b)
        expect((await ready(h, r, r.a, version)).statusCode).toBe(200)
      }
      if (path === 'takeover-ready' || path === 'ready-offline' || path === 'reconnect') {
        expect((await ready(h, r, r.b, version)).statusCode).toBe(200)
      } else {
        if (path === 'pvp-deadline') {
          h.advance(25_000)
          await getState(h, r.id, r.a)
          await getState(h, r.id, r.b)
          h.advance(5_000)
        } else h.advance(path === 'takeover-deadline' ? 20_000 : 30_000)
        const late = await h.app.inject({ method: 'PUT', url: r.url, headers: { cookie: r.b || r.a }, payload: {
          round: 1, expectedVersion: version, idempotencyKey: 'late-empty', commands: [],
        } })
        expect(late.statusCode).toBe(409)
        expect(late.json().error.code).toBe('WRONG_PHASE')
      }
      const result = await h.db.get<{ commands_json: string }>('SELECT commands_json FROM round_results WHERE match_id=? AND round=1', r.id)
      const commands: ValidatedCommand[] = JSON.parse(result!.commands_json)
      expect(commands.filter(row => row.companyId === r.companyId && row.command.type === 'REROLL_SHOP')).toHaveLength(1)
      if (path.startsWith('takeover-')) {
        const own = commands.filter(row => row.companyId === r.companyId)
        expect(own[0]!.command).toEqual(reroll)
        expect(own.some(row => row.command.type !== 'REROLL_SHOP')).toBe(true)
      }
      await assertFee(h, r.id, r.companyId, 1)
      expect((await getState(h, r.id, r.a)).phase).toBe('REPORT')
      await assertFee(h, r.id, r.companyId, 1)
    } finally { await h.app.close() }
  }, 30_000,
)

it('S10 ERROR other spending cannot invalidate a committed reroll seed=323 week=1', async () => {
  const content = structuredClone(loadContent('an-phu-beta'))
  content.tech!.rules.rerollCostVnd = 5_000_000 // Keep a reroll expensive enough for a PO to consume its reserved cash.
  const h = harness(false, content)
  try {
    const r = await start(h, false)
    const row = await h.db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', r.id)
    const state: MatchState = JSON.parse(row!.state_json)
    // Isolate the cash reservation check from HRMS's separate payroll projection.
    delete state.hrmsState
    const company = state.companies[0]!
    company.cash += content.tech!.rules.rerollCostVnd - Number(engine.availableCash(state, company,
      state.financeState?.companies.find(row => row.companyId === company.id)))
      + (state.riskState ? Number(engine.riskFixedReserve(state, company, content)) : 0)
    await h.db.run('UPDATE matches SET state_json=? WHERE id=?', JSON.stringify(state), r.id)
    const first = await h.app.inject({ method: 'PUT', url: r.url, headers: { cookie: r.a }, payload: {
      round: 1, expectedVersion: state.version, idempotencyKey: 'poor-reroll', commands: [reroll],
    } })
    expect(first.statusCode).toBe(200)
    expect(first.json().accepted).toEqual([reroll])
    const supply = content.suppliers.flatMap(supplier => supplier.offers.map(offer => ({ supplier, offer }))).find(({ offer }) => {
      const sku = content.skus.find(sku => sku.id === offer.skuId)!
      return sku.categoryId === company.categoryId && offer.moq * offer.unitCostVnd < 4_000_000
        && offer.moq * sku.pack.capacityUnits <= company.warehouseCapacityUnits
    })!
    expect(supply).toBeDefined()
    const spending: Command[] = [{ type: 'PLACE_PO', supplierId: supply.supplier.id, skuId: supply.offer.skuId, qty: supply.offer.moq }, reroll]
    const configRow = await h.db.get<{ config_json: string }>('SELECT config_json FROM matches WHERE id=?', r.id)
    const checked = engine.validateCommands(state, r.companyId, spending, content, JSON.parse(configRow!.config_json))
    expect(checked.accepted.map(row => row.command)).toEqual([spending[0]])
    expect(checked.rejected.map(row => row.command)).toEqual([reroll])
    const response = await h.app.inject({ method: 'PUT', url: r.url, headers: { cookie: r.a }, payload: {
      round: 1, expectedVersion: first.json().version, idempotencyKey: 'spend-first', commands: spending,
    } })
    expect(response.statusCode).toBe(409)
    expect(response.json().error.code).toBe('REROLL_COMMITTED')
    expect((await preview(h, r)).tech!.company.shop.rerollsUsed).toBe(1)
  } finally { await h.app.close() }
})

it('S10 ERROR PvE fallback retains reroll fees instead of dropping them seed=323 week=1', async () => {
  const h = harness(true)
  try {
    const r = await start(h, false)
    const draft = await h.app.inject({ method: 'PUT', url: r.url, headers: { cookie: r.a }, payload: {
      round: 1, expectedVersion: r.state.version, idempotencyKey: 'fallback-draft',
      commands: [reroll, { type: 'SET_PRICE_INDEX', indexBps: 9800 }],
    } })
    expect(draft.statusCode).toBe(200)
    const response = await ready(h, r, r.a, draft.json().version)
    expect(response.statusCode).toBe(200)
    expect(response.json().report.commandsDropped).toBe(true)
    await assertFee(h, r.id, r.companyId, 1)
  } finally { await h.app.close() }
})
