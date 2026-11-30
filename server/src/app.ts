import Fastify, { type FastifyInstance } from 'fastify'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import {
  CreateMatchRequestSchema, CreateMatchResponseSchema, GetReportResponseSchema, GetStateResponseSchema,
  MatchParamsSchema, NextWeekQuerySchema, NextWeekResponseSchema, OwnerMatchStateSchema, PutDraftRequestSchema, PutDraftResponseSchema,
  ReadyRequestSchema, ReadyResponseSchema, RoundParamsSchema, StartMatchRequestSchema,
  StartMatchResponseSchema, WeeklyReportSchema, PlanRequestSchema, PlanResultSchema,
  CreateRoomRequestSchema, JoinRoomRequestSchema,
} from '@tc/contracts'
import type { Command, Company, Content, MatchConfig, MatchState, PlanRequest, PlanResult, RoundResult, ValidatedCommand, WeeklyReport } from '@tc/contracts'
import type { ResolveWeek, ValidateCommands } from '@tc/contracts'
import { createRng, seedFor, eventSchedule, newsFor, type roundCommands, type setupPicks } from '@tc/sim-core'
import { publicContent } from '@tc/content'
import { inviteCode, inviteHash, roomView } from './rooms.ts'
import { createLimiter } from './limits.ts'

export interface ServerEngine {
  resolveWeek: ResolveWeek
  validateCommands: ValidateCommands
  createInitialState: (config: MatchConfig, content: Content, players: Pick<Company, 'id' | 'name' | 'profile'>[]) => MatchState
  startMatch: (state: MatchState, picks: { companyId: string; regionId: string; categoryId: string }[], content: Content, phaseDeadline: number) => MatchState
  setupPicks: typeof setupPicks
  roundCommands: typeof roundCommands
}
export interface ServerDeps {
  engine: ServerEngine
  loadContent: (version: string) => Content
  dbPath: string
  now: () => number
  /** Dev-only plan simulator: the /api/dev/plan route exists only when devTools is true and runPlan is given. */
  devTools?: boolean
  runPlan?: (request: PlanRequest, content: Content) => PlanResult | Promise<PlanResult>
}

const MAX_PLAN_SEEDS = 200 // shortcut: fixed cap bounds CPU per request, raise only with a faster runPlan
const MAX_MATCHES_PER_OWNER = 20 // shortcut: no time window; replace with real rate limiting when the server is public
// New matches name their market model; saves without the field replay on logit-v1 (round.ts fallback). Switched after gate G1 (PLAN-MARKET).
const DEFAULT_MARKET_MODEL = 'logit-v2'
// New matches use the annealed utility NPCs (T80b, PO asked for harder NPCs); saves without npcModel keep rules-v1.
const DEFAULT_NPC_MODEL = 'utility-v1'
// On for new matches since gate G3 passed (T61, 2026-11-28); saves without the field stay off.
const DEFAULT_EVENTS = 'on'

const bad = (reply: any, status: number, code: string, message: string) => reply.code(status).send({ error: { code, message } })
const failed = (app: FastifyInstance, reply: any, status: number, code: string, message: string, err: unknown) => {
  app.log.error({ err, code }, 'Request failed')
  return bad(reply, status, code, message)
}
const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`
  return JSON.stringify(value) ?? 'null'
}
const newId = () => randomBytes(16).toString('hex')
export function buildServer(deps: ServerDeps): FastifyInstance {
  const production = process.env.NODE_ENV === 'production'
  const cookieName = production ? '__Host-owner' : 'owner'
  const parseOwner = (header: unknown) => typeof header === 'string'
    ? new RegExp(`(?:^|;\\s*)${cookieName}=([0-9a-f]{32})(?=;|$)`).exec(header)?.[1] : undefined
  // shortcut: Render deployment needs trustProxy: 1; keep it off until deployed behind that proxy.
  const app = Fastify()
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/') || !['POST', 'PUT', 'DELETE'].includes(req.method) || req.headers.origin === undefined) return
    try {
      if (new URL(req.headers.origin).host === req.headers.host) return
    } catch {}
    return bad(reply, 403, 'BAD_ORIGIN', 'Origin not allowed')
  })
  app.setErrorHandler((err, _req, reply) => {
    const error = err as { code?: string; validation?: unknown }
    const invalid = !!error.validation || !!error.code?.startsWith('FST_ERR_CTP_')
    app.log.error({ invalid }, 'Request error')
    return invalid ? bad(reply, 400, 'BAD_REQUEST', 'Invalid request') : bad(reply, 500, 'INTERNAL', 'Internal error')
  })
  // 200/h per IP: a classroom behind one NAT must still be able to start matches.
  const creations = createLimiter({ windowMs: 3_600_000, max: 200, maxKeys: 10_000 })
  const joinOwners = createLimiter({ windowMs: 60_000, max: 10, maxKeys: 10_000 })
  const joinIps = createLimiter({ windowMs: 60_000, max: 20, maxKeys: 10_000 })
  const joinGlobal = createLimiter({ windowMs: 60_000, max: 2_000, maxKeys: 1 })
  const db = new DatabaseSync(deps.dbPath)
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, config_json TEXT NOT NULL, state_json TEXT NOT NULL, version INTEGER NOT NULL, phase TEXT NOT NULL, round INTEGER NOT NULL, deadline INTEGER);
    CREATE TABLE IF NOT EXISTS rooms(match_id TEXT PRIMARY KEY, host_owner_id TEXT NOT NULL, invite_hash TEXT NOT NULL UNIQUE, host_invite TEXT NOT NULL, status TEXT NOT NULL, content_version TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS room_seats(match_id TEXT NOT NULL, company_id TEXT NOT NULL, owner_id TEXT NOT NULL, display_name TEXT NOT NULL, last_seen_at INTEGER NOT NULL, UNIQUE(match_id,owner_id), UNIQUE(match_id,company_id));
    CREATE TABLE IF NOT EXISTS drafts(match_id TEXT NOT NULL, round INTEGER NOT NULL, company_id TEXT NOT NULL, draft_json TEXT NOT NULL, idempotency_key TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(match_id,round,company_id));
    CREATE TABLE IF NOT EXISTS round_results(match_id TEXT NOT NULL, round INTEGER NOT NULL, report_json TEXT NOT NULL, state_hash TEXT NOT NULL, UNIQUE(match_id,round));
    CREATE TABLE IF NOT EXISTS ledger_entries(match_id TEXT NOT NULL, tx_id TEXT NOT NULL, round INTEGER NOT NULL, company_id TEXT NOT NULL, entry_json TEXT NOT NULL, PRIMARY KEY(match_id,tx_id));`)
  const resultColumns = new Set((db.prepare('PRAGMA table_info(round_results)').all() as { name: string }[]).map(column => column.name))
  if (!resultColumns.has('commands_json')) db.exec('ALTER TABLE round_results ADD COLUMN commands_json TEXT')
  if (!resultColumns.has('prepare_state_json')) db.exec('ALTER TABLE round_results ADD COLUMN prepare_state_json TEXT')
  const get = (id: string) => db.prepare('SELECT * FROM matches WHERE id=?').get(id) as any
  const result = (id: string, round: number) => db.prepare('SELECT * FROM round_results WHERE match_id=? AND round=?').get(id, round) as any
  const parseState = (row: any): MatchState => JSON.parse(row.state_json)
  const projection = (state: MatchState, cfg: MatchConfig, companyId = state.companies[0]!.id) => {
    const content = deps.loadContent(state.contentVersion)
    const own = state.companies.find(company => company.id === companyId)!
    const signals = cfg.mode === 'PVP' && state.phase === 'SETUP'
      ? state.companies.map(c => ({ companyId: c.id, name: c.name, regionId: null, categoryId: null, observedPrices: [], marketShareBps: null, activeOutletCount: 0 }))
      : state.publicSignals
    const balances = state.ledgerBalances.find(b => b.companyId === own.id)
    return OwnerMatchStateSchema.parse({
      matchId: state.matchId, contentVersion: state.contentVersion, round: state.round, phase: state.phase,
      phaseDeadline: state.phaseDeadline, version: state.version, company: own,
      ...(cfg.startWeekOfYear === undefined ? {} : { startWeekOfYear: cfg.startWeekOfYear }),
      marketNews: state.round === 0 ? [] : newsFor(cfg, content, eventSchedule(cfg, content), state.round).slice(0, 8),
      competitors: signals.filter(s => s.companyId !== own.id).slice(0, cfg.mode === 'PVP' ? 7 : 3),
      inventoryLots: state.inventoryLots.filter(l => l.owner.kind === 'COMPANY' ? l.owner.companyId === own.id : l.supplierCompanyId === own.id),
      purchaseOrders: state.purchaseOrders.filter(x => x.companyId === own.id), gtOrders: state.gtOrders.filter(x => x.companyId === own.id),
      receivables: state.receivables.filter(x => x.companyId === own.id), payables: state.payables.filter(x => x.companyId === own.id), ledgerBalances: balances,
    })
  }
  const owned = (req: any, reply: any, id: string) => {
    const row = get(id), owner = parseOwner(req.headers.cookie)
    if (!row || !owner || row.owner_id !== owner) { bad(reply, 404, 'NOT_FOUND', 'Match not found'); return undefined }
    return row
  }
  const updateState = (state: MatchState) => {
    if ((state.phase === 'PREPARE') !== (state.phaseDeadline !== null)) throw new Error('Only PREPARE has a server deadline')
    db.prepare('UPDATE matches SET state_json=?,version=?,phase=?,round=?,deadline=? WHERE id=?').run(JSON.stringify(state), state.version, state.phase, state.round, state.phaseDeadline, state.matchId)
  }
  const rollback = () => { if (db.isTransaction) db.exec('ROLLBACK') }
  // `state` is the PREPARE snapshot: commands are validated and NPCs decide before the lock (validate.ts only accepts PREPARE).
  const finish = (row: any, state: MatchState, content: Content, commands: Command[]) => {
    const cfg: MatchConfig = JSON.parse(row.config_json)
    const locked = { ...state, phase: 'LOCKED' as const, phaseDeadline: null, version: state.version + 1 }
    const run = (all: ValidatedCommand[]) => {
      const resolved: RoundResult = deps.engine.resolveWeek(locked, all, cfg, content)
      return { resolved, commands: all, report: WeeklyReportSchema.parse(resolved.report) as WeeklyReport }
    }
    let out
    try { out = run(deps.engine.roundCommands(state, cfg, content, commands)) } catch (e) {
      if (!commands.length) throw e
      app.log.error(e, 'resolve failed, retrying the round with no player commands (E12)') // never leave the match unreadable
      out = run([])
      out.report = WeeklyReportSchema.parse({ ...out.report, commandsDropped: true })
    }
    const { resolved, report, commands: acceptedCommands } = out
    const next = { ...resolved.state, phase: (state.round >= cfg.weeks ? 'FINISHED' : 'REPORT') as 'FINISHED' | 'REPORT', phaseDeadline: null, version: locked.version + 1 }
    db.prepare('INSERT INTO round_results(match_id,round,report_json,state_hash,commands_json,prepare_state_json) VALUES(?,?,?,?,?,?)').run(
      state.matchId, state.round, JSON.stringify(report), resolved.stateHash, JSON.stringify(acceptedCommands), JSON.stringify(locked),
    )
    const insertLedger = db.prepare('INSERT INTO ledger_entries(match_id,tx_id,round,company_id,entry_json) VALUES(?,?,?,?,?)')
    for (const entry of resolved.ledger) insertLedger.run(state.matchId, entry.txId, state.round, entry.companyId, JSON.stringify(entry))
    updateState(next)
    return { state: next, report }
  }
  const lazyFinish = (row: any) => {
    let state = parseState(row)
    if (state.phase === 'PREPARE' && state.phaseDeadline !== null && deps.now() >= state.phaseDeadline) {
      db.exec('BEGIN IMMEDIATE')
      try {
        row = get(state.matchId); state = parseState(row)
        if (state.phase === 'PREPARE' && state.phaseDeadline !== null && deps.now() >= state.phaseDeadline) {
          const saved = db.prepare('SELECT draft_json FROM drafts WHERE match_id=? AND round=? AND company_id=?').get(state.matchId, state.round, state.companies[0]!.id) as any
          const draft = saved ? JSON.parse(saved.draft_json).draft : null
          const commands = draft?.round === state.round ? draft.commands : []
          finish(row, state, deps.loadContent(state.contentVersion), commands)
        }
        db.exec('COMMIT')
      } catch (e) { rollback(); throw e }
      return parseState(get(state.matchId))
    }
    return state
  }

  const setOwner = (reply: any, owner: string) => reply.header('set-cookie', `${cookieName}=${owner}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${production ? '; Secure' : ''}`)
  const matchCount = (owner: string) => (db.prepare(`SELECT (SELECT COUNT(*) FROM matches WHERE owner_id=?) +
    (SELECT COUNT(*) FROM rooms WHERE host_owner_id=? AND NOT EXISTS (SELECT 1 FROM matches WHERE matches.id=rooms.match_id)) AS count`).get(owner, owner) as { count: number }).count
  const makeConfig = (id: string, version: string, mode: MatchConfig['mode'], content: Content): MatchConfig => {
    const seed = randomBytes(4).readUInt32BE(), starts = content.scenarioStarts ?? []
    return { matchId: id, seed, contentVersion: version, weeks: 12, prepareSeconds: 30, mode,
      marketModel: DEFAULT_MARKET_MODEL, npcModel: DEFAULT_NPC_MODEL, events: DEFAULT_EVENTS,
      ...(starts.length ? { startWeekOfYear: starts[createRng(seedFor(seed, 'start-week', 0)).nextInt(starts.length)] } : {}) }
  }

  app.get('/api/health', async () => ({ ok: true })) // Render health check (render.yaml)
  app.post('/api/matches', async (req, reply) => {
    const parsed = CreateMatchRequestSchema.safeParse(req.body)
    if (!parsed.success) return bad(reply, 400, 'BAD_REQUEST', parsed.error.message)
    if (!creations.hit(req.ip, deps.now())) return bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached')
    try {
      const owner = parseOwner(req.headers.cookie) ?? newId()
      if (matchCount(owner) >= MAX_MATCHES_PER_OWNER) return bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached')
      const content = deps.loadContent(parsed.data.contentVersion), id = newId()
      const config = makeConfig(id, parsed.data.contentVersion, parsed.data.mode, content)
      const state = deps.engine.createInitialState(config, content, [
        { id: 'player', name: 'Doanh nghiệp của bạn', profile: 'PLAYER' },
        { id: 'npc_cost', name: 'Nhà bán giá tốt', profile: 'COST_LEADER' },
        { id: 'npc_coverage', name: 'Nhà phân phối phủ rộng', profile: 'COVERAGE_BUILDER' },
        { id: 'npc_digital', name: 'Nhà vận hành tối ưu', profile: 'DIGITAL_OPTIMIZER' },
      ])
      const response = CreateMatchResponseSchema.parse({ state: projection(state, config), content: publicContent(content) })
      db.prepare('INSERT INTO matches VALUES(?,?,?,?,?,?,?,?)').run(id, owner, JSON.stringify(config), JSON.stringify(state), state.version, state.phase, state.round, state.phaseDeadline)
      setOwner(reply, owner)
      return response
    } catch (e) { return failed(app, reply, 400, 'INVALID_MATCH', 'Could not create the match', e) }
  })
  app.post('/api/rooms', async (req, reply) => {
    const body = CreateRoomRequestSchema.safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid body')
    if (!creations.hit(req.ip, deps.now())) return bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached')
    const owner = parseOwner(req.headers.cookie) ?? newId()
    try {
      deps.loadContent(body.data.contentVersion)
      db.exec('BEGIN IMMEDIATE')
      if (matchCount(owner) >= MAX_MATCHES_PER_OWNER) { db.exec('ROLLBACK'); return bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached') }
      const id = newId(), now = deps.now()
      let code = inviteCode()
      while (db.prepare('SELECT 1 FROM rooms WHERE invite_hash=?').get(inviteHash(code))) code = inviteCode()
      // shortcut: invite code stored plain for the host view, hash-only once auth lands
      db.prepare('INSERT INTO rooms VALUES(?,?,?,?,?,?,?)').run(id, owner, inviteHash(code), code, 'LOBBY', body.data.contentVersion, now)
      db.prepare('INSERT INTO room_seats VALUES(?,?,?,?,?)').run(id, 'player_1', owner, body.data.displayName, now)
      const response = roomView(db, id, owner, now)
      db.exec('COMMIT'); setOwner(reply, owner); return response
    } catch { rollback(); return bad(reply, 400, 'INVALID_ROOM', 'Could not create the room') }
  })
  app.post('/api/rooms/join', async (req, reply) => {
    const body = JoinRoomRequestSchema.safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid body')
    const owner = parseOwner(req.headers.cookie) ?? newId(), now = deps.now()
    setOwner(reply, owner)
    if (joinOwners.limited(owner, now) || joinIps.limited(req.ip, now) || joinGlobal.limited('global', now)) return bad(reply, 429, 'JOIN_LIMIT', 'Join limit reached')
    const rejectJoin = (status: number, code: string, message: string) => {
      db.exec('ROLLBACK')
      joinOwners.hit(owner, now); joinIps.hit(req.ip, now); joinGlobal.hit('global', now)
      return bad(reply, status, code, message)
    }
    try {
      db.exec('BEGIN IMMEDIATE')
      const room = db.prepare('SELECT * FROM rooms WHERE invite_hash=?').get(inviteHash(body.data.inviteCode)) as any
      if (!room) return rejectJoin(404, 'ROOM_NOT_FOUND', 'Room not found')
      if (room.status !== 'LOBBY') return rejectJoin(409, 'ROOM_CLOSED', 'Room is closed')
      const seats = db.prepare('SELECT * FROM room_seats WHERE match_id=? ORDER BY rowid').all(room.match_id) as any[]
      const existing = seats.find(seat => seat.owner_id === owner)
      if (!existing && seats.length >= 8) return rejectJoin(409, 'ROOM_FULL', 'Room is full')
      if (existing) db.prepare('UPDATE room_seats SET last_seen_at=? WHERE match_id=? AND owner_id=?').run(now, room.match_id, owner)
      else db.prepare('INSERT INTO room_seats VALUES(?,?,?,?,?)').run(room.match_id, `player_${seats.length + 1}`, owner, body.data.displayName, now)
      const response = roomView(db, room.match_id, owner, now)
      db.exec('COMMIT'); return response
    } catch { rollback(); return bad(reply, 500, 'JOIN_FAILED', 'Could not join the room') }
  })
  app.get('/api/rooms/:id', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params)
    if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const owner = parseOwner(req.headers.cookie), now = deps.now()
    if (!owner || !roomView(db, p.data.id, owner, now)) return bad(reply, 404, 'NOT_FOUND', 'Room not found')
    db.prepare('UPDATE room_seats SET last_seen_at=? WHERE match_id=? AND owner_id=?').run(now, p.data.id, owner)
    return roomView(db, p.data.id, owner, now)
  })
  app.post('/api/rooms/:id/start', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params)
    if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const owner = parseOwner(req.headers.cookie)
    try {
      db.exec('BEGIN IMMEDIATE')
      const room = db.prepare('SELECT * FROM rooms WHERE match_id=?').get(p.data.id) as any
      if (!room || !owner || !roomView(db, p.data.id, owner, deps.now())) { db.exec('ROLLBACK'); return bad(reply, 404, 'NOT_FOUND', 'Room not found') }
      if (room.host_owner_id !== owner) { db.exec('ROLLBACK'); return bad(reply, 403, 'NOT_HOST', 'Only the host can start') }
      if (room.status === 'SETUP') { const response = roomView(db, p.data.id, owner, deps.now()); db.exec('COMMIT'); return response }
      if (room.status !== 'LOBBY') { db.exec('ROLLBACK'); return bad(reply, 409, 'ROOM_CLOSED', 'Room is closed') }
      const seats = db.prepare('SELECT * FROM room_seats WHERE match_id=? ORDER BY rowid').all(p.data.id) as any[]
      const content = deps.loadContent(room.content_version), config = makeConfig(p.data.id, room.content_version, 'PVP', content)
      const players: Pick<Company, 'id' | 'name' | 'profile'>[] = seats.map(seat => ({ id: seat.company_id, name: seat.display_name, profile: 'PLAYER' }))
      const profiles = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'] as const
      const names = ['Nhà bán giá tốt', 'Nhà phân phối phủ rộng', 'Nhà vận hành tối ưu']
      for (let i = 0; players.length < 8; i++) players.push({ id: `npc_${i + 1}`, name: `${names[i % 3]} ${i + 1}`, profile: profiles[i % 3]! })
      const state = deps.engine.createInitialState(config, content, players)
      db.prepare('INSERT INTO matches VALUES(?,?,?,?,?,?,?,?)').run(p.data.id, owner, JSON.stringify(config), JSON.stringify(state), state.version, state.phase, state.round, state.phaseDeadline)
      db.prepare("UPDATE rooms SET status='SETUP' WHERE match_id=?").run(p.data.id)
      const response = roomView(db, p.data.id, owner, deps.now())
      db.exec('COMMIT'); return response
    } catch { rollback(); return bad(reply, 500, 'START_FAILED', 'Could not start the room') }
  })
  app.post('/api/matches/:id/start', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params), body = StartMatchRequestSchema.safeParse(req.body)
    if (!p.success || !body.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params or body')
    const row = owned(req, reply, p.data.id); if (!row) return
    db.exec('BEGIN IMMEDIATE')
    try {
      const state = parseState(get(p.data.id))
      if (state.phase !== 'SETUP') { db.exec('COMMIT'); return StartMatchResponseSchema.parse({ state: projection(state, JSON.parse(row.config_json)) }) }
      const content = deps.loadContent(state.contentVersion)
      const config: MatchConfig = JSON.parse(row.config_json)
      const picks = deps.engine.setupPicks(state, config, content, body.data)
      const next = deps.engine.startMatch(state, picks, content, deps.now() + 30_000)
      updateState(next); db.exec('COMMIT')
      return StartMatchResponseSchema.parse({ state: projection(next, JSON.parse(row.config_json)) })
    } catch (e) { try { db.exec('ROLLBACK') } catch {} return failed(app, reply, 400, 'INVALID_START', 'Could not start the match', e) }
  })
  app.get('/api/matches/:id/state', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params); if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const row = get(p.data.id), owner = parseOwner(req.headers.cookie)
    const seat = owner ? db.prepare('SELECT company_id FROM room_seats WHERE match_id=? AND owner_id=?').get(p.data.id, owner) as { company_id: string } | undefined : undefined
    if (!row || !owner || (row.owner_id !== owner && !seat)) return bad(reply, 404, 'NOT_FOUND', 'Match not found')
    try { const state = lazyFinish(row); return GetStateResponseSchema.parse({ state: projection(state, JSON.parse(row.config_json), seat?.company_id) }) } catch (e) { return failed(app, reply, 500, 'RESOLVE_FAILED', 'Could not resolve the week', e) }
  })
  app.get('/api/matches/:id/content', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params); if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const row = owned(req, reply, p.data.id); if (!row) return
    try {
      const state = parseState(row)
      reply.header('Cache-Control', 'private, max-age=3600')
      return publicContent(deps.loadContent(state.contentVersion))
    } catch (e) { return failed(app, reply, 500, 'CONTENT_FAILED', 'Could not load match content', e) }
  })
  app.post('/api/matches/:id/rounds/:n/ready', async (req, reply) => {
    const p = RoundParamsSchema.safeParse(req.params), b = ReadyRequestSchema.safeParse(req.body)
    if (!p.success || !b.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params or body')
    let row = owned(req, reply, p.data.id); if (!row) return
    try {
      const prior = result(p.data.id, p.data.n)
      if (prior) return ReadyResponseSchema.parse({ state: projection(parseState(row), JSON.parse(row.config_json)), report: JSON.parse(prior.report_json) })
      let state = lazyFinish(row)
      row = get(p.data.id)
      const priorAfterDeadline = result(p.data.id, p.data.n)
      if (priorAfterDeadline) return ReadyResponseSchema.parse({ state: projection(state, JSON.parse(row.config_json)), report: JSON.parse(priorAfterDeadline.report_json) })
      if (state.phase !== 'PREPARE' || state.round !== p.data.n) return bad(reply, 409, 'WRONG_PHASE', 'Match is not preparing this round')
      if (state.version !== b.data.expectedVersion) return bad(reply, 409, 'VERSION_CONFLICT', 'State version has changed')
      const saved = db.prepare('SELECT draft_json FROM drafts WHERE match_id=? AND round=? AND company_id=?').get(state.matchId, state.round, state.companies[0]!.id) as any
      const draft = saved ? JSON.parse(saved.draft_json).draft : null
      const commands = draft?.round === state.round ? draft.commands : []
      db.exec('BEGIN IMMEDIATE')
      try {
        row = get(state.matchId); state = parseState(row)
        const existing = result(state.matchId, state.round)
        if (existing) { db.exec('COMMIT'); return ReadyResponseSchema.parse({ state: projection(state, JSON.parse(row.config_json)), report: JSON.parse(existing.report_json) }) }
        if (state.phase !== 'PREPARE' || state.version !== b.data.expectedVersion) { db.exec('ROLLBACK'); return bad(reply, 409, 'VERSION_CONFLICT', 'State has changed') }
        const finalized = finish(row, state, deps.loadContent(state.contentVersion), commands)
        const out = ReadyResponseSchema.parse({ state: projection(finalized.state, JSON.parse(row.config_json)), report: finalized.report }) // before COMMIT: a bad response aborts the round
        db.exec('COMMIT')
        return out
      } catch (e) { rollback(); throw e }
    } catch (e) { return failed(app, reply, 500, 'RESOLVE_FAILED', 'Could not resolve the week', e) }
  })
  app.post('/api/matches/:id/next', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params), q = NextWeekQuerySchema.safeParse(req.query)
    if (!p.success || !q.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    if (!owned(req, reply, p.data.id)) return
    db.exec('BEGIN IMMEDIATE')
    try {
      const row = get(p.data.id), state = parseState(row)
      if (q.data.round !== undefined && state.round > q.data.round) { db.exec('ROLLBACK'); return NextWeekResponseSchema.parse({ state: projection(state, JSON.parse(row.config_json)) }) }
      if (state.phase !== 'REPORT' || state.round >= 12) { db.exec('ROLLBACK'); return bad(reply, 409, 'WRONG_PHASE', 'Match is not ready to start another week') }
      const next = { ...state, round: state.round + 1, phase: 'PREPARE' as const, phaseDeadline: deps.now() + 30_000, version: state.version + 1 }
      updateState(next)
      db.exec('COMMIT')
      return NextWeekResponseSchema.parse({ state: projection(next, JSON.parse(row.config_json)) })
    } catch (e) { rollback(); return failed(app, reply, 500, 'NEXT_WEEK_FAILED', 'Could not start the next week', e) }
  })
  app.get('/api/matches/:id/rounds/:n/report', async (req, reply) => {
    const p = RoundParamsSchema.safeParse(req.params); if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const row = owned(req, reply, p.data.id); if (!row) return
    const saved = result(p.data.id, p.data.n)
    if (!saved) return bad(reply, 404, 'NOT_FOUND', 'Report not found')
    return GetReportResponseSchema.parse({ report: JSON.parse(saved.report_json) })
  })
  app.addHook('onClose', async () => { db.close() })

  // Never touches the matches database; the flag allows one run at a time.
  let planRunning = false
  const runPlan = deps.runPlan
  if (deps.devTools && runPlan) app.post('/api/dev/plan', async (req, reply) => {
    const parsed = PlanRequestSchema.safeParse(req.body)
    if (!parsed.success) return bad(reply, 400, 'BAD_REQUEST', parsed.error.message)
    if (parsed.data.seeds > MAX_PLAN_SEEDS) return bad(reply, 400, 'BAD_REQUEST', `seeds must be at most ${MAX_PLAN_SEEDS} on the dev plan route`)
    if (planRunning) return bad(reply, 429, 'PLAN_BUSY', 'A plan is already running')
    let content: Content
    try { content = deps.loadContent(parsed.data.contentVersion) } catch (e) { return failed(app, reply, 400, 'INVALID_CONTENT', 'Could not load content', e) }
    if (parsed.data.forceEventId !== undefined && !content.events?.some(event => event.id === parsed.data.forceEventId)) {
      return bad(reply, 400, 'UNKNOWN_EVENT', 'Unknown event')
    }
    planRunning = true
    try { return PlanResultSchema.parse(await runPlan(parsed.data, content)) } catch (e) { return failed(app, reply, 500, 'PLAN_FAILED', 'Could not run the plan', e) } finally { planRunning = false }
  })

  app.put('/api/matches/:id/rounds/:n/draft', async (req, reply) => {
    const p = RoundParamsSchema.safeParse(req.params), b = PutDraftRequestSchema.safeParse(req.body)
    if (!p.success || !b.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params or body')
    const row = owned(req, reply, p.data.id); if (!row) return
    const originalState = parseState(row), companyId = originalState.companies[0]!.id
    const prev = db.prepare('SELECT * FROM drafts WHERE match_id=? AND round=? AND company_id=?').get(p.data.id, p.data.n, companyId) as any
    if (prev?.idempotency_key === b.data.idempotencyKey) {
      if (stableJson(JSON.parse(prev.draft_json).draft) !== stableJson(b.data)) return bad(reply, 409, 'IDEMPOTENCY_MISMATCH', 'Idempotency key was already used for a different draft')
      return JSON.parse(prev.draft_json).response
    }
    const state = lazyFinish(row) // a new draft after the deadline must not slip in
    if (state.phase !== 'PREPARE' || p.data.n !== state.round || b.data.round !== p.data.n) return bad(reply, 409, 'WRONG_PHASE', 'Draft is not for the current prepare round')
    if (b.data.expectedVersion !== state.version) return bad(reply, 409, 'VERSION_CONFLICT', 'State version has changed')
    const checked = deps.engine.validateCommands(state, companyId, b.data.commands, deps.loadContent(state.contentVersion), JSON.parse(row.config_json))
    const response = PutDraftResponseSchema.parse({ draft: b.data, version: state.version + 1, accepted: checked.accepted.map(c => c.command), rejected: checked.rejected })
    db.exec('BEGIN IMMEDIATE')
    try {
      const current = parseState(get(p.data.id)); if (current.phase !== 'PREPARE' || current.round !== p.data.n || current.version !== b.data.expectedVersion) { db.exec('ROLLBACK'); return bad(reply, 409, 'VERSION_CONFLICT', 'State version has changed') }
      const next = { ...current, version: current.version + 1 }
      db.prepare('INSERT INTO drafts VALUES(?,?,?,?,?,?) ON CONFLICT(match_id,round,company_id) DO UPDATE SET draft_json=excluded.draft_json,idempotency_key=excluded.idempotency_key,version=excluded.version').run(p.data.id, p.data.n, companyId, JSON.stringify({ draft: b.data, response }), b.data.idempotencyKey, next.version)
      updateState(next); db.exec('COMMIT'); return response
    } catch (e) { rollback(); return failed(app, reply, 500, 'WRITE_FAILED', 'Could not save the draft', e) }
  })
  return app
}
