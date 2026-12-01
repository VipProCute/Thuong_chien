import type { FastifyInstance } from 'fastify'
import {
  CreateMatchRequestSchema, CreateMatchResponseSchema, GetStateResponseSchema,
  MatchParamsSchema, MyMatchesResponseSchema, StartMatchRequestSchema, StartMatchResponseSchema,
} from '@tc/contracts'
import type { Content, MatchConfig, MatchState, OwnerMatchState } from '@tc/contracts'
import { publicContent } from '@tc/content'
import type { ServerDeps } from '../app.ts'
import type { Db } from '../db.ts'
import type { createLimiter } from '../limits.ts'

function validateStoragePick(content: Content, pick: { regionId: string; categoryId: string }): void {
  // Legacy content without explicit outlet capabilities keeps its original setup rules.
  if (!content.outlets.some(outlet => outlet.storageCapabilities !== undefined)) return
  const category = content.categories.find(row => row.id === pick.categoryId)
  if (!category) throw new Error('Invalid pick')
  const clusters = new Set(content.clusters.filter(row => row.regionId === pick.regionId).map(row => row.id))
  if (!content.outlets.some(outlet => clusters.has(outlet.clusterId) && (outlet.storageCapabilities
    ? outlet.storageCapabilities[category.storage] : category.storage === 'ambient' || outlet.storage === category.storage))) {
    throw new Error('Region outlets lack required storage')
  }
}

export function registerMatches(app: FastifyInstance, ctx: {
  deps: ServerDeps
  db: Db
  creations: ReturnType<typeof createLimiter>
  MAX_MATCHES_PER_OWNER: number
  Rollback: new (respond: () => unknown) => { respond: () => unknown }
  bad: (reply: any, status: number, code: string, message: string) => any
  failed: (app: FastifyInstance, reply: any, status: number, code: string, message: string, err: unknown) => any
  parseOwner: (header: unknown) => string | undefined
  newId: () => string
  matchCount: (db: Db, owner: string) => Promise<number>
  makeConfig: (id: string, version: string, mode: MatchConfig['mode'], content: Content, weeks?: MatchConfig['weeks']) => MatchConfig
  projection: (db: Db, state: MatchState, cfg: MatchConfig, companyId?: string) => Promise<OwnerMatchState>
  setOwner: (reply: any, owner: string) => any
  owned: (req: any, reply: any, id: string) => Promise<any>
  get: (db: Db, id: string) => Promise<any>
  parseState: (row: any) => MatchState
  companyFor: (db: Db, req: any, id: string) => Promise<string>
  heartbeat: (db: Db, id: string, companyId: string, now: number) => Promise<void>
  finalizeSetup: (db: Db, row: any, state: MatchState, now: number) => Promise<MatchState>
  updateState: (db: Db, state: MatchState) => Promise<void>
  readPvp: (db: Db, row: any, companyId: string, now: number) => Promise<MatchState>
  lazyFinish: (db: Db, row: any) => Promise<MatchState>
}) {
  const { deps, db, creations, MAX_MATCHES_PER_OWNER, Rollback, bad, failed, parseOwner, newId, matchCount,
    makeConfig, projection, setOwner, owned, get, parseState, companyFor, heartbeat, finalizeSetup,
    updateState, readPvp, lazyFinish } = ctx

  app.get('/api/my/matches', async req => {
    const owner = parseOwner(req.headers.cookie)
    if (!owner) return { matches: [] }
    const rows = await db.all<{ match_id: string; mode: string; phase: string; round: number; room_status: string | null; updated_at: number }>(`
      SELECT * FROM (
        SELECT m.id AS match_id, 'STANDARD_PVE' AS mode, m.phase, m.round, NULL AS room_status, m.updated_at
        FROM matches m WHERE m.owner_id=? AND NOT EXISTS (SELECT 1 FROM rooms r WHERE r.match_id=m.id)
        UNION ALL
        SELECT r.match_id, 'PVP' AS mode, COALESCE(m.phase, 'SETUP') AS phase, COALESCE(m.round, 0) AS round,
          r.status AS room_status, COALESCE(m.updated_at, r.created_at) AS updated_at
        FROM rooms r JOIN room_seats s ON s.match_id=r.match_id LEFT JOIN matches m ON m.id=r.match_id WHERE s.owner_id=?
      ) listing ORDER BY CASE WHEN phase='FINISHED' OR room_status='FINISHED' THEN 1 ELSE 0 END, updated_at DESC, match_id DESC LIMIT 20`, owner, owner)
    return MyMatchesResponseSchema.parse({ matches: rows.map(row => ({ matchId: row.match_id, mode: row.mode, phase: row.phase,
      round: row.round, ...(row.room_status === null ? {} : { roomStatus: row.room_status }), updatedAt: row.updated_at })) })
  })
  app.post('/api/matches', async (req, reply) => {
    const parsed = CreateMatchRequestSchema.extend({ contentVersion: CreateMatchRequestSchema.shape.contentVersion.default('an-phu-beta') }).safeParse(req.body)
    if (!parsed.success) return bad(reply, 400, 'BAD_REQUEST', parsed.error.message)
    if (!creations.hit(req.ip, deps.now())) return bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached')
    try {
      const owner = parseOwner(req.headers.cookie) ?? newId()
      const response = await db.tx(async t => {
        if (await matchCount(t, owner) >= MAX_MATCHES_PER_OWNER) throw new Rollback(() => bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached'))
        const content = deps.loadContent(parsed.data.contentVersion), id = newId()
        const config = makeConfig(id, parsed.data.contentVersion, parsed.data.mode, content, parsed.data.weeks)
        const state = deps.engine.createInitialState(config, content, [
          { id: 'player', name: 'Doanh nghiệp của bạn', profile: 'PLAYER' },
          { id: 'npc_cost', name: 'Nhà bán giá tốt', profile: 'COST_LEADER' },
          { id: 'npc_coverage', name: 'Nhà phân phối phủ rộng', profile: 'COVERAGE_BUILDER' },
          { id: 'npc_digital', name: 'Nhà vận hành tối ưu', profile: 'DIGITAL_OPTIMIZER' },
        ])
        const response = CreateMatchResponseSchema.parse({ state: await projection(t, state, config), content: publicContent(content) })
        await t.run('INSERT INTO matches(id,owner_id,config_json,state_json,version,phase,round,deadline,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', id, owner, JSON.stringify(config), JSON.stringify(state), state.version, state.phase, state.round, state.phaseDeadline, deps.now())
        return response
      })
      setOwner(reply, owner)
      return response
    } catch (e) { if (e instanceof Rollback) return e.respond(); return failed(app, reply, 400, 'INVALID_MATCH', 'Could not create the match', e) }
  })
  app.post('/api/matches/:id/start', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params), body = StartMatchRequestSchema.safeParse(req.body)
    if (!p.success || !body.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params or body')
    const row = await owned(req, reply, p.data.id); if (!row) return
    if (JSON.parse(row.config_json).mode === 'PVP') {
      try {
        return await db.tx(async t => {
          const current = await get(t, p.data.id), state = parseState(current), cfg: MatchConfig = JSON.parse(current.config_json), companyId = await companyFor(t, req, p.data.id), now = deps.now()
          await heartbeat(t, p.data.id, companyId, now)
          let next = state
          if (state.phase === 'SETUP') {
            const content = deps.loadContent(state.contentVersion)
            if (!content.regions.some(region => region.id === body.data.regionId && region.open) || !content.categories.some(category => category.id === body.data.categoryId)) throw new Error('Invalid pick')
            validateStoragePick(content, body.data)
            await t.run('UPDATE room_seats SET setup_pick_json=? WHERE match_id=? AND company_id=?', JSON.stringify(body.data), p.data.id, companyId)
            next = await finalizeSetup(t, current, state, now)
          }
          return StartMatchResponseSchema.parse({ state: await projection(t, next, cfg, companyId) })
        })
      } catch (e) { return failed(app, reply, 400, 'INVALID_START', 'Could not start the match', e) }
    }
    try {
      const next = await db.tx(async t => {
        const state = parseState(await get(t, p.data.id))
        if (state.phase !== 'SETUP') return state
        const content = deps.loadContent(state.contentVersion)
        const config: MatchConfig = JSON.parse(row.config_json)
        validateStoragePick(content, body.data)
        const picks = deps.engine.setupPicks(state, config, content, body.data)
        const next = deps.engine.startMatch(state, picks, content, deps.now() + 30_000)
        await updateState(t, next)
        return next
      })
      return StartMatchResponseSchema.parse({ state: await projection(db, next, JSON.parse(row.config_json)) })
    } catch (e) { return failed(app, reply, 400, 'INVALID_START', 'Could not start the match', e) }
  })
  app.get('/api/matches/:id/state', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params); if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const row = await owned(req, reply, p.data.id); if (!row) return
    const cfg: MatchConfig = JSON.parse(row.config_json)
    try {
      if (cfg.mode === 'PVP') return await db.tx(async t => {
        const current = await get(t, p.data.id), companyId = await companyFor(t, req, p.data.id)
        const state = await readPvp(t, current, companyId, deps.now())
        return GetStateResponseSchema.parse({ state: await projection(t, state, cfg, companyId) })
      })
      return await db.tx(async t => {
        const state = await lazyFinish(t, await get(t, p.data.id))
        return GetStateResponseSchema.parse({ state: await projection(t, state, cfg) })
      })
    } catch (e) { return failed(app, reply, 500, 'RESOLVE_FAILED', 'Could not resolve the week', e) }
  })
  app.get('/api/matches/:id/content', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params); if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const row = await owned(req, reply, p.data.id); if (!row) return
    try {
      const state = parseState(row)
      reply.header('Cache-Control', 'private, max-age=3600')
      return publicContent(deps.loadContent(state.contentVersion))
    } catch (e) { return failed(app, reply, 500, 'CONTENT_FAILED', 'Could not load match content', e) }
  })
}
