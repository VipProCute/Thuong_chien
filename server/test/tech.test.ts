import { afterEach, expect, it, onTestFailed } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { GetStateResponseSchema, TechCommandSchema, TechOwnedProductSchema } from '@tc/contracts'
import type { Command, MatchConfig, MatchState, OwnerMatchState, TechOwnerProjection } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { sqliteDb } from '../src/db.ts'
import { stateDigest, verifyRoundIntegrity } from '../src/state-digest.ts'
import { previewTechDraft, techOwnerProjection } from '../src/tech.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const now = 1_800_000_000_000
const seed = 221
const pick = { regionId: 'industrial', categoryId: 'C07' }
const fixedEngine = { ...engine, createInitialState: (...args: Parameters<typeof engine.createInitialState>) => {
  args[0].seed = seed
  return engine.createInitialState(...args)
} }

function harness(week = 1, content?: ReturnType<typeof loadContent>) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-tech-')); dirs.push(dir)
  const dbPath = join(dir, 'game.sqlite')
  const db = sqliteDb(dbPath)
  const app = buildServer({ engine: fixedEngine,
    loadContent: version => content && version === content.contentVersion ? content : loadContent(version), db, dbPath, now: () => now })
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
  return { app, db, dbPath }
}

async function createStart(h: ReturnType<typeof harness>, contentVersion?: string, weeks?: 12 | 26 | 52) {
  const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: {
    ...(contentVersion ? { contentVersion } : {}), ...(weeks ? { weeks } : {}),
  } })
  expect(created.statusCode).toBe(200)
  const cookie = String(created.headers['set-cookie']).split(';')[0]!
  const id = created.json().state.matchId as string
  const started = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })
  expect(started.statusCode).toBe(200)
  return { id, cookie, state: GetStateResponseSchema.parse(started.json()).state }
}

async function saved(h: ReturnType<typeof harness>, id: string) {
  const row = (await h.db.get<{ state_json: string; config_json: string }>('SELECT state_json,config_json FROM matches WHERE id=?', id))!
  return { state: JSON.parse(row.state_json) as MatchState, config: JSON.parse(row.config_json) as MatchConfig }
}

it('defaults PvE and PvP to Beta while explicit M1 and tester duration remain loadable', async () => {
  const h = harness()
  try {
    const beta = await createStart(h)
    expect(beta.state).toMatchObject({ contentVersion: 'an-phu-beta', weeks: 52, tech: { company: { companyId: 'player', capacityLevel: 1 } } })
    const m1 = await createStart(h, 'an-phu-m1', 12)
    expect(m1.state).toMatchObject({ contentVersion: 'an-phu-m1', weeks: 12 })
    expect(m1.state).not.toHaveProperty('tech')
    expect((await saved(h, m1.id)).state).not.toHaveProperty('techState')
    const room = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { displayName: 'Host' } })
    expect(room.statusCode).toBe(200)
    expect(await h.db.get('SELECT content_version,weeks FROM rooms WHERE match_id=?', room.json().room.matchId))
      .toEqual({ content_version: 'an-phu-beta', weeks: 52 })
    const rejected = await h.app.inject({ method: 'PUT', url: `/api/matches/${m1.id}/rounds/1/draft`, headers: { cookie: m1.cookie }, payload: {
      round: 1, expectedVersion: m1.state.version, idempotencyKey: 'legacy', commands: [{ type: 'REROLL_SHOP' }],
    } })
    expect(rejected.json()).toMatchObject({ accepted: [], rejected: [{ command: { type: 'REROLL_SHOP' } }] })
    const preview = await h.app.inject({ method: 'GET', url: `/api/matches/${m1.id}/rounds/1/draft/preview`, headers: { cookie: m1.cookie } })
    expect(preview.statusCode).toBe(200)
    expect(preview.json().state).not.toHaveProperty('tech')
    const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${m1.id}/rounds/1/ready`, headers: { cookie: m1.cookie }, payload: {
      expectedVersion: rejected.json().version, idempotencyKey: 'legacy-ready',
    } })
    expect(ready.statusCode).toBe(200)
    expect(ready.json().state).not.toHaveProperty('tech')
    const row = (await h.db.get<any>('SELECT * FROM round_results WHERE match_id=? AND round=1', m1.id))!
    const { config } = await saved(h, m1.id)
    verifyRoundIntegrity(row, engine.resolveWeek(JSON.parse(row.prepare_state_json), JSON.parse(row.commands_json), config, loadContent('an-phu-m1')))
  } finally { await h.app.close() }
})

it('explicitly projects only the owner board, strips unknown private fields and derives features/vendors', async () => {
  const h = harness()
  try {
    const { id, cookie } = await createStart(h)
    const { state, config } = await saved(h, id)
    const content = loadContent('an-phu-beta')
    const commands: Command[] = [{ type: 'BUY_DIRECT_ACTIVE', productId: 'misa_dms', equip: true },
      { type: 'BUY_DIRECT_ACTIVE', productId: 'misa_erp', equip: true }]
    const checked = engine.validateCommands(state, 'player', commands, content, config)
    expect(checked.rejected).toEqual([])
    const draft = previewTechDraft(state, config, content, 'player', checked.accepted)
    const owner = draft.techState!.companies[0]!
    const expectedVendors = engine.techEffects({ seed, content: content.tech!, durationWeeks: 52,
      business: { company: state.companies[0]!, content },
      research: { state: state.researchState!, content: content.research! },
    }, owner).vendors
    Object.assign(owner, { seed: 'secret-seed', pool: ['future-offer'], npcDraft: ['secret-command'] })
    Object.assign(owner.shop, { hiddenPool: ['future-offer'] })
    Object.assign(owner.products[0]!, { hidden: 'private-product-field' })
    Object.assign(owner.shop.offers[0]!, { hidden: 'private-offer-field' })
    const projected = techOwnerProjection(draft, config, content, 'player')!
    expect(projected.features.find(flag => flag.feature === 'dms.sku_price')?.enabled).toBe(true)
    expect(projected.features.find(flag => flag.feature === 'erp.credit')?.enabled).toBe(true)
    expect(projected.vendors).toEqual(expectedVendors)
    const suspended = structuredClone(projected.company)
    suspended.shop.week = 2
    suspended.products[0] = { ...suspended.products[0]!, lastUpkeepWeek: 1, suspendedFromWeek: 2,
      arrears: [{ payableId: 'unpaid-tech', week: 1, outstandingVnd: 1_000_000 }] }
    const nextWeek = techOwnerProjection({ ...state, techState: { ...state.techState!, companies: [suspended] } }, config, content, 'player')!
    expect(nextWeek.features.find(flag => flag.feature === 'dms.sku_price')?.enabled).toBe(false)
    expect(nextWeek.features.find(flag => flag.feature === 'dms.basic')?.enabled).toBe(true)
    expect(nextWeek.company.products[0]!.arrears).toEqual(suspended.products[0]!.arrears)
    const text = JSON.stringify(projected)
    for (const secret of ['secret-seed', 'future-offer', 'secret-command', 'private-product-field', 'private-offer-field', 'npc_cost', 'npc_coverage', 'npc_digital']) expect(text).not.toContain(secret)
    // Exercise the actual shared HTTP projection with unknown future fields in the persisted engine slice.
    await h.db.run('UPDATE matches SET state_json=? WHERE id=?', JSON.stringify(draft), id)
    const own = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
    expect(own.statusCode).toBe(200)
    expect(own.json().state).not.toHaveProperty('techState')
    expect(own.json().state.tech).toEqual(projected)
    for (const secret of ['secret-seed', 'future-offer', 'secret-command', 'private-product-field', 'private-offer-field']) expect(own.body).not.toContain(secret)
    const denied = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/draft/preview` })
    expect(denied.statusCode).toBe(404)
  } finally { await h.app.close() }
})

it('buys, rerolls and sells in a preview without mutating cash/board; saves and retries are idempotent', async () => {
  const h = harness()
  try {
    const { id, cookie, state } = await createStart(h)
    const before = await saved(h, id)
    const rerolled = previewTechDraft(before.state, before.config, loadContent('an-phu-beta'), 'player',
      [{ companyId: 'player', command: { type: 'REROLL_SHOP' } }])
    const offer = rerolled.techState!.companies[0]!.shop.offers.find(offer => offer.status === 'AVAILABLE' && !offer.productId.endsWith('_dms'))!
    expect(offer.status).toBe('AVAILABLE')
    if (offer.status !== 'AVAILABLE') throw new Error('Expected an available offer')
    const commands: Command[] = [{ type: 'REROLL_SHOP' }, { type: 'BUY_OFFER', offerId: offer.offerId, equip: false },
      { type: 'SELL_TECH', productId: offer.productId }, { type: 'BUY_DIRECT_ACTIVE', productId: 'misa_dms', equip: false }]
    const payload = { round: 1, expectedVersion: state.version, idempotencyKey: 'tech-draft', commands }
    const url = `/api/matches/${id}/rounds/1/draft`
    const draft = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload })
    expect(draft.statusCode).toBe(200)
    expect(draft.json().accepted).toEqual(commands)
    expect(draft.json().rejected).toEqual([])
    const retry = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload })
    expect(retry.json()).toEqual(draft.json())
    const conflict = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload: { ...payload, commands: [] } })
    expect(conflict.statusCode).toBe(409)
    let expectedCash = state.company.cash
    let expectedTech = state.tech!.company
    for (const command of commands) {
      const content = loadContent('an-phu-beta')
      const step = engine.applyTechCommand({ seed, content: content.tech!, durationWeeks: 52,
        business: { company: before.state.companies[0]!, content },
        research: { state: before.state.researchState!, content: content.research! },
      }, expectedTech, TechCommandSchema.parse(command), expectedCash)
      expectedCash = step.cashVnd; expectedTech = step.company
    }
    const preview = await h.app.inject({ method: 'GET', url: `${url}/preview`, headers: { cookie } })
    expect(preview.statusCode).toBe(200)
    expect(preview.headers['cache-control']).toBe('private, no-store')
    const projected = GetStateResponseSchema.parse(preview.json()).state
    expect(projected.company.cash).toBe(expectedCash)
    expect(projected.tech!.company).toEqual(expectedTech)
    expect(projected.tech!.company.products).toMatchObject([{ productId: 'misa_dms', equipped: false }])
    const after = await saved(h, id)
    expect(after.state.techState).toEqual(before.state.techState)
    expect(after.state.companies).toEqual(before.state.companies)
    expect(after.state.version).toBe(before.state.version + 1)
    const forged = await h.app.inject({ method: 'PUT', url, headers: { cookie }, payload: { ...payload, expectedVersion: draft.json().version,
      idempotencyKey: 'forged', commands: [{ type: 'BUY_OFFER', offerId: offer.offerId, equip: false, priceVnd: 1 }] } })
    expect(forged.statusCode).toBe(400)
    const readyBody = { expectedVersion: draft.json().version, idempotencyKey: 'ready-tech' }
    const ready = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: readyBody })
    expect(ready.statusCode).toBe(200)
    expect(ready.json().report).not.toHaveProperty('commandsDropped')
    expect(ready.json().state.tech.company.products).toMatchObject([{ productId: 'misa_dms', equipped: false }])
    const repeated = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: readyBody })
    expect(repeated.json()).toEqual(ready.json())
    expect(await h.db.get('SELECT COUNT(*) AS count FROM round_results WHERE match_id=?', id)).toEqual({ count: 1 })
  } finally { await h.app.close() }
})

it('rejects unavailable offers and overspending before projecting accepted commands only', async () => {
  const content = structuredClone(loadContent('an-phu-beta'))
  content.tech!.rules.rerollCostVnd = 5_000_000 // Keep the low-cash scenario unable to fund both rerolls.
  const h = harness(1, content)
  try {
    const { id, cookie, state } = await createStart(h)
    const commands: Command[] = [...Array.from({ length: 5 }, (): Command => ({ type: 'REROLL_SHOP' })),
      { type: 'BUY_OFFER', offerId: 'forged-offer', equip: false }]
    const draft = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: {
      round: 1, expectedVersion: state.version, idempotencyKey: 'illegal', commands,
    } })
    expect(draft.statusCode).toBe(200)
    expect(draft.json().accepted).toHaveLength(3)
    expect(draft.json().rejected).toHaveLength(3)
    const preview = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/draft/preview`, headers: { cookie } })
    expect(preview.statusCode).toBe(200)
    expect(preview.json().state.tech.company.shop.rerollsUsed).toBe(3)
    expect(preview.json().state.company.cash).toBe(state.company.cash - 3 * content.tech!.rules.rerollCostVnd)
    const normalized = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: {
      round: 1, expectedVersion: draft.json().version, idempotencyKey: 'keep-accepted-rerolls', commands: draft.json().accepted,
    } })
    expect(normalized.statusCode).toBe(200)
    expect(normalized.json().accepted).toHaveLength(3)
    const second = await createStart(h)
    const { state: poor, config } = await saved(h, second.id)
    poor.companies[0]!.cash = 5_000_000
    const spending: Command[] = [{ type: 'REROLL_SHOP' }, { type: 'REROLL_SHOP' }]
    const checked = engine.validateCommands(poor, 'player', spending, content, config)
    expect(checked.rejected.length).toBeGreaterThan(0)
    await h.db.run('UPDATE matches SET state_json=? WHERE id=?', JSON.stringify(poor), second.id)
    const overspent = await h.app.inject({ method: 'PUT', url: `/api/matches/${second.id}/rounds/1/draft`, headers: { cookie: second.cookie }, payload: {
      round: 1, expectedVersion: poor.version, idempotencyKey: 'overspend', commands: spending,
    } })
    expect(overspent.statusCode).toBe(200)
    expect(overspent.json().accepted).toEqual(checked.accepted.map(row => row.command))
    expect(overspent.json().rejected).toEqual(checked.rejected)
    const poorPreview = await h.app.inject({ method: 'GET', url: `/api/matches/${second.id}/rounds/1/draft/preview`, headers: { cookie: second.cookie } })
    expect(poorPreview.statusCode).toBe(200)
    expect(poorPreview.json().state.company.cash).toBe(poor.companies[0]!.cash - checked.accepted.length * content.tech!.rules.rerollCostVnd)
  } finally { await h.app.close() }
})

it('round-trips tech and a pending draft through SQLite restart with identical subsequent hashes', async () => {
  const h = harness()
  let app = h.app
  try {
    const { id, cookie, state } = await createStart(h)
    const draft = await app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: {
      round: 1, expectedVersion: state.version, idempotencyKey: 'restart-draft', commands: [{ type: 'BUY_DIRECT_ACTIVE', productId: 'misa_dms', equip: true }],
    } })
    expect(draft.statusCode).toBe(200)
    const beforePreview = await app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/draft/preview`, headers: { cookie } })
    const before = await saved(h, id)
    const locked = { ...before.state, phase: 'LOCKED' as const, phaseDeadline: null, version: before.state.version + 1 }
    const content = loadContent('an-phu-beta')
    const all = engine.roundCommands(before.state, before.config, content, draft.json().accepted)
    const uninterrupted = engine.resolveWeek(locked, all, before.config, content)
    await app.close()
    app = buildServer({ engine: fixedEngine, loadContent, dbPath: h.dbPath, now: () => now })
    const afterPreview = await app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/draft/preview`, headers: { cookie } })
    expect(afterPreview.json()).toEqual(beforePreview.json())
    const ready = await app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: {
      expectedVersion: draft.json().version, idempotencyKey: 'restart-ready',
    } })
    expect(ready.statusCode).toBe(200)
    const db = sqliteDb(h.dbPath)
    let persisted: MatchState
    try {
      const row = (await db.get<any>('SELECT * FROM round_results WHERE match_id=? AND round=1', id))!
      verifyRoundIntegrity(row, uninterrupted)
      persisted = JSON.parse((await db.get<any>('SELECT state_json FROM matches WHERE id=?', id))!.state_json)
      expect(persisted.techState).toEqual(uninterrupted.state.techState)
    } finally { await db.close() }
    const reportState: OwnerMatchState = ready.json().state
    await app.close()
    app = buildServer({ engine: fixedEngine, loadContent, dbPath: h.dbPath, now: () => now })
    const loaded = await app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
    expect(loaded.json().state).toEqual(reportState)
    const db2 = sqliteDb(h.dbPath)
    try { expect(stateDigest(JSON.parse((await db2.get<any>('SELECT state_json FROM matches WHERE id=?', id))!.state_json))).toBe(stateDigest(persisted!)) }
    finally { await db2.close() }
  } finally { await app.close() }
})

it('uses completed research for owner offer eligibility and accepted draft previews', async () => {
  const h = harness(17)
  try {
    const { id, cookie } = await createStart(h)
    const { state, config } = await saved(h, id)
    const content = loadContent('an-phu-beta')
    const tech = state.techState!.companies[0]!
    const product = content.tech!.products.find(row => row.id === 'fpt_dwh')!
    const price = content.tech!.families.find(row => row.id === 'dwh')!.basePriceVnd
    state.round = 17
    tech.shop.week = 17
    tech.capacityLevel = 3
    tech.capacityUpgradeWeek = 10
    tech.products = [TechOwnedProductSchema.parse({ productId: product.id, familyId: product.familyId, vendorId: product.vendorId,
      stars: 1, purchasePaymentsVnd: [price], equipped: true, lastUpkeepWeek: 16, suspendedFromWeek: null, arrears: [] })]
    tech.shop.offers = tech.shop.offers.map(offer => ({ offerId: offer.offerId, slot: offer.slot, generatedWeek: 17, refreshIndex: 0,
      status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }))
    tech.shop.offers[1] = { offerId: 'forecast', slot: 2, generatedWeek: 17, refreshIndex: 0, status: 'AVAILABLE',
      productId: 'fpt_ai_forecast', targetStars: 1, priceVnd: content.tech!.families.find(row => row.id === 'ai_forecast')!.basePriceVnd }
    const buy: Command = { type: 'BUY_OFFER', offerId: 'forecast', equip: true }
    for (const rounds of [[14, 15, 16], [13, 14, 15, 16]]) {
      state.researchState = { matchId: id, throughRound: 16, companies: [{ companyId: 'player', throughRound: 16,
        history: rounds.map(round => ({ companyId: 'player', round, sectors: [], cashVnd: 0, inventoryCostVnd: 0,
          receivablesVnd: 0, payablesVnd: 0, wagesVnd: 0, profitVnd: 0 })) }] }
      const checked = engine.validateCommands(state, 'player', [buy], content, config)
      expect(checked.accepted).toHaveLength(rounds.length === 4 ? 1 : 0)
      await h.db.run('UPDATE matches SET state_json=?,round=17 WHERE id=?', JSON.stringify(state), id)
      const response = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
      expect(response.statusCode).toBe(200)
      expect(response.json().state.tech.company.shop.offers[1].status).toBe(rounds.length === 4 ? 'AVAILABLE' : 'EMPTY')
      const draft = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/17/draft`, headers: { cookie }, payload: {
        round: 17, expectedVersion: state.version, idempotencyKey: `history-${rounds.length}`, commands: [buy],
      } })
      expect(draft.statusCode).toBe(200)
      expect(draft.json().accepted).toEqual(checked.accepted.map(row => row.command))
      const preview = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/17/draft/preview`, headers: { cookie } })
      expect(preview.statusCode).toBe(200)
      expect(preview.json().state.tech.company.products.map((row: { productId: string }) => row.productId))
        .toEqual(rounds.length === 4 ? ['fpt_dwh', 'fpt_ai_forecast'] : ['fpt_dwh'])
      expect(preview.json().state.company.cash).toBe(state.companies[0]!.cash - (rounds.length === 4 ? tech.shop.offers[1].priceVnd : 0))
    }
  } finally { await h.app.close() }
})

it('uses activated owner channel exposure in offer projection and draft replay', async () => {
  const h = harness(17)
  try {
    const { id, cookie } = await createStart(h)
    const { state, config } = await saved(h, id)
    const content = loadContent('an-phu-beta')
    state.round = 17
    const tech = state.techState!.companies[0]!
    tech.shop.week = 17
    tech.shop.offers = tech.shop.offers.map(offer => ({ offerId: offer.offerId, slot: offer.slot, generatedWeek: 17, refreshIndex: 0,
      status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }))
    tech.shop.offers[1] = { offerId: 'waf', slot: 2, generatedWeek: 17, refreshIndex: 0, status: 'AVAILABLE',
      productId: 'viettel_waf', targetStars: 1, priceVnd: content.tech!.families.find(row => row.id === 'waf')!.basePriceVnd }
    const buy: Command = { type: 'BUY_OFFER', offerId: 'waf', equip: true }
    expect(engine.validateCommands(state, 'player', [buy], content, config).accepted).toEqual([])
    expect(techOwnerProjection(state, config, content, 'player')!.company.shop.offers[1]!.status).toBe('EMPTY')
    state.channelsState = { companies: [{ companyId: 'player', retailSites: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [],
      onlineChannels: [{ companyId: 'player', kind: 'D2C', status: 'BUILDING', openedWeek: 16, activationWeek: 17, closedWeek: null }] }] }
    const checked = engine.validateCommands(state, 'player', [buy], content, config)
    expect(checked.rejected).toEqual([])
    expect(techOwnerProjection(state, config, content, 'player')!.company.shop.offers[1]!.status).toBe('AVAILABLE')
    await h.db.run('UPDATE matches SET state_json=?,round=17 WHERE id=?', JSON.stringify(state), id)
    const draft = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/17/draft`, headers: { cookie }, payload: {
      round: 17, expectedVersion: state.version, idempotencyKey: 'channel-context', commands: [buy],
    } })
    expect(draft.statusCode).toBe(200)
    expect(draft.json().accepted).toEqual([buy])
    const preview = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/17/draft/preview`, headers: { cookie } })
    expect(preview.statusCode).toBe(200)
    const projected = GetStateResponseSchema.parse(preview.json()).state
    expect(projected.tech!.company.products).toMatchObject([{ productId: 'viettel_waf', equipped: true }])
    const expected = engine.techEffects({ seed, content: content.tech!, durationWeeks: 52,
      business: { company: state.companies[0]!, content, channels: { ...state.channelsState.companies[0]!,
        onlineChannels: state.channelsState.companies[0]!.onlineChannels.map(row => ({ ...row, status: 'OPEN' as const })) } },
    }, projected.tech!.company)
    expect(projected.tech!.vendors).toEqual(expected.vendors)
    expect((await saved(h, id)).state.channelsState).toEqual(state.channelsState)
  } finally { await h.app.close() }
})

it('keeps PvP projections, drafts and previews isolated per human company', async () => {
  const h = harness()
  try {
    const created = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { displayName: 'Host' } })
    expect(created.statusCode).toBe(200)
    const room = created.json().room, id = room.matchId
    const a = String(created.headers['set-cookie']).split(';')[0]!
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: room.inviteCode, displayName: 'Guest' } })
    const b = String(joined.headers['set-cookie']).split(';')[0]!
    expect((await h.app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie: a } })).statusCode).toBe(200)
    for (const cookie of [a, b]) expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })).statusCode).toBe(200)
    const initial = (await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie: a } })).json().state
    const draft = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie: a }, payload: {
      round: 1, expectedVersion: initial.version, idempotencyKey: 'private-tech', commands: [{ type: 'BUY_DIRECT_ACTIVE', productId: 'misa_dms', equip: false }],
    } })
    expect(draft.statusCode).toBe(200)
    for (const [cookie, companyId] of [[a, 'player_1'], [b, 'player_2']]) {
      const preview = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/draft/preview`, headers: { cookie } })
      expect(preview.statusCode).toBe(200)
      const tech: TechOwnerProjection = preview.json().state.tech
      expect(tech.company.companyId).toBe(companyId)
      expect(tech.company.products).toHaveLength(companyId === 'player_1' ? 1 : 0)
      expect(JSON.stringify(tech)).not.toContain(companyId === 'player_1' ? 'player_2' : 'player_1')
      expect(preview.json().state).not.toHaveProperty('techState')
    }
  } finally { await h.app.close() }
})
