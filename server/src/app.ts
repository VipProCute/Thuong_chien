import Fastify, { type FastifyInstance } from 'fastify'
import { z } from 'zod'
import { sqliteDb, type Db } from './db.ts'
import { randomBytes } from 'node:crypto'
import { stableJson, stateDigest, verifyStateDigest } from './state-digest.ts'
import {
  CreateMatchRequestSchema, CreateMatchResponseSchema, GetReportResponseSchema, GetStateResponseSchema,
  MatchParamsSchema, NextWeekQuerySchema, NextWeekResponseSchema, OwnerMatchStateSchema, PutDraftRequestSchema, PutDraftResponseSchema,
  ReadyRequestSchema, ReadyResponseSchema, RoundParamsSchema, StartMatchRequestSchema,
  StartMatchResponseSchema, WeeklyReportSchema, PlanRequestSchema, PlanResultSchema,
  CreateRoomRequestSchema, JoinRoomRequestSchema, ReportAckRequestSchema,
  AuthRequestSchema, AuthConfirmRequestSchema, MeResponseSchema, MyMatchesResponseSchema,
} from '@tc/contracts'
import type { Command, Company, Content, LedgerEntry, MatchConfig, MatchState, PlanRequest, PlanResult, RoundResult, ValidatedCommand, WeeklyReport } from '@tc/contracts'
import type { ResolveWeek, ValidateCommands } from '@tc/contracts'
import { createRng, seedFor, eventSchedule, newsFor, type roundCommands, type setupPicks } from '@tc/sim-core'
import { publicContent } from '@tc/content'
import { inviteCode, inviteHash, roomView } from './rooms.ts'
import { createLimiter } from './limits.ts'
import { emailText, loginLink, type Mailer } from './auth.ts'
import { consumeLoginToken, inspectLoginToken, createLoginToken, createSession, deleteSession, deleteSessionsForAccount, ensureAuthTables, ownerForAccount, sessionFor, checkMailLimit, purgeExpired, createHourlyPurger } from './auth-store.ts'
import { isConnected, lockedInputs, shouldAdvanceReport, shouldResolve, type SeatState } from './pvp-barrier.ts'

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
  db?: Db
  now: () => number
  /** Dev-only plan simulator: the /api/dev/plan route exists only when devTools is true and runPlan is given. */
  devTools?: boolean
  runPlan?: (request: PlanRequest, content: Content) => PlanResult | Promise<PlanResult>
  /** Browser origins allowed to mutate besides the API's own host (the web app behind a proxy or rewrite). */
  allowedOrigins?: string[]
  mailer?: Mailer
  publicUrl?: string
  trustProxy?: boolean | number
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
// Defer replies until rollback completes; Fastify replies are thenables.
class Rollback {
  readonly respond: () => unknown
  constructor(respond: () => unknown) { this.respond = respond }
}
const newId = () => randomBytes(16).toString('hex')
export function buildServer(deps: ServerDeps): FastifyInstance {
  const production = process.env.NODE_ENV === 'production'
  let publicUrl: URL
  try {
    if (production && !deps.publicUrl) throw new Error('missing')
    publicUrl = new URL(deps.publicUrl ?? 'http://localhost:5173')
    if ((production && publicUrl.protocol !== 'https:') || !['http:', 'https:'].includes(publicUrl.protocol) || publicUrl.username || publicUrl.password || publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash) throw new Error('invalid')
  } catch { throw new Error('TC_PUBLIC_URL must be a valid HTTPS origin in production') }
  const cookieName = production ? '__Host-owner' : 'owner'
  const sessionCookieName = production ? '__Host-session' : 'session'
  const nonceCookieName = production ? '__Host-login_nonce' : 'login_nonce'
  const parseNonce = (header: unknown) => typeof header === 'string'
    ? new RegExp(`(?:^|;\\s*)${nonceCookieName}=([A-Za-z0-9_-]{43})(?=;|$)`).exec(header)?.[1] : undefined
  const parseSession = (header: unknown) => typeof header === 'string'
    ? new RegExp(`(?:^|;\\s*)${sessionCookieName}=([A-Za-z0-9_-]{43})(?=;|$)`).exec(header)?.[1] : undefined
  const parseOwner = (header: unknown) => typeof header === 'string'
    ? new RegExp(`(?:^|;\\s*)${cookieName}=([0-9a-f]{32})(?=;|$)`).exec(header)?.[1] : undefined
  const trustProxy = deps.trustProxy
  const app = Fastify({ trustProxy: typeof trustProxy === 'number' ? (_address, hop) => hop < trustProxy : trustProxy })
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/') || !['POST', 'PUT', 'DELETE'].includes(req.method) || req.headers.origin === undefined) return
    // Missing Origin is allowed for non-browser clients; browser origins must be explicitly trusted.
    if (deps.allowedOrigins?.includes(req.headers.origin) || req.headers.origin === publicUrl.origin) return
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
  const db = deps.db ?? sqliteDb(deps.dbPath)
  const purgeExpiredOpportunistically = createHourlyPurger(db)
  app.addHook('onReady', async () => {
    const postgres = db.dialect === 'postgres', integer = postgres ? 'BIGINT' : 'INTEGER'
    await db.exec(`${postgres ? '' : 'PRAGMA journal_mode=WAL;'}
      CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, config_json TEXT NOT NULL, state_json TEXT NOT NULL, version ${integer} NOT NULL, phase TEXT NOT NULL, round ${integer} NOT NULL, deadline ${integer});
      CREATE TABLE IF NOT EXISTS rooms(match_id TEXT PRIMARY KEY, host_owner_id TEXT NOT NULL, invite_hash TEXT NOT NULL UNIQUE, host_invite TEXT NOT NULL, status TEXT NOT NULL, content_version TEXT NOT NULL, created_at ${integer} NOT NULL);
      CREATE TABLE IF NOT EXISTS room_seats(match_id TEXT NOT NULL, company_id TEXT NOT NULL, owner_id TEXT NOT NULL, display_name TEXT NOT NULL, last_seen_at ${integer} NOT NULL, UNIQUE(match_id,owner_id), UNIQUE(match_id,company_id));
      CREATE TABLE IF NOT EXISTS drafts(match_id TEXT NOT NULL, round ${integer} NOT NULL, company_id TEXT NOT NULL, draft_json TEXT NOT NULL, idempotency_key TEXT NOT NULL, version ${integer} NOT NULL, PRIMARY KEY(match_id,round,company_id));
      CREATE TABLE IF NOT EXISTS round_results(match_id TEXT NOT NULL, round ${integer} NOT NULL, report_json TEXT NOT NULL, state_hash TEXT NOT NULL, state_digest TEXT, resolved_state_json TEXT, UNIQUE(match_id,round));
      CREATE TABLE IF NOT EXISTS ledger_entries(match_id TEXT NOT NULL, tx_id TEXT NOT NULL, round ${integer} NOT NULL, company_id TEXT NOT NULL, entry_json TEXT NOT NULL, PRIMARY KEY(match_id,tx_id));
      CREATE TABLE IF NOT EXISTS round_reports(match_id TEXT NOT NULL, round ${integer} NOT NULL, company_id TEXT NOT NULL, report_json TEXT NOT NULL, UNIQUE(match_id,round,company_id));
      CREATE TABLE IF NOT EXISTS ready_requests(match_id TEXT NOT NULL, round ${integer} NOT NULL, company_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, payload_json TEXT NOT NULL, PRIMARY KEY(match_id,round,company_id,idempotency_key));
      CREATE INDEX IF NOT EXISTS matches_owner_idx ON matches(owner_id);
      CREATE INDEX IF NOT EXISTS room_seats_owner_match_idx ON room_seats(owner_id,match_id);
      CREATE INDEX IF NOT EXISTS rooms_host_owner_match_idx ON rooms(host_owner_id,match_id);`)
    const addColumns = async (table: string, columns: string[]) => {
      const existing = postgres ? new Set<string>() : new Set((await db.all<{ name: string }>(`PRAGMA table_info(${table})`)).map(column => column.name))
      for (const column of columns) {
        if (!existing.has(column.split(' ')[0]!)) await db.exec(`ALTER TABLE ${table} ADD COLUMN ${postgres ? 'IF NOT EXISTS ' : ''}${column}`)
      }
    }
    await addColumns('matches', [`updated_at ${integer} NOT NULL DEFAULT 0`])
    await addColumns('room_seats', ['setup_pick_json TEXT', `ready_round ${integer}`, 'ready_key TEXT', 'ready_payload TEXT', `ack_round ${integer}`])
    await db.run(`INSERT INTO ready_requests SELECT match_id,ready_round,company_id,ready_key,ready_payload FROM room_seats
      WHERE ready_round IS NOT NULL AND ready_key IS NOT NULL AND ready_payload IS NOT NULL
      ON CONFLICT(match_id,round,company_id,idempotency_key) DO NOTHING`)
    // The report deadline belongs to the room, not the engine's PREPARE-only deadline.
    await addColumns('rooms', [`report_deadline ${integer}`])
    const mode = postgres ? "(config_json::json->>'mode')" : "json_extract(config_json, '$.mode')"
    await db.run(`UPDATE rooms SET report_deadline=? WHERE report_deadline IS NULL AND match_id IN (SELECT id FROM matches WHERE phase='REPORT' AND ${mode}='PVP')`, deps.now() + 30_000)
    await addColumns('round_results', ['commands_json TEXT', 'prepare_state_json TEXT', 'state_digest TEXT', 'resolved_state_json TEXT'])
    await ensureAuthTables(db)
    await purgeExpired(db, deps.now())
  })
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
  const get = (db: Db, id: string) => db.get<any>('SELECT * FROM matches WHERE id=?', id)
  const result = (db: Db, id: string, round: number) => db.get<any>('SELECT * FROM round_results WHERE match_id=? AND round=?', id, round)
  const verifySavedResult = (saved: any) => {
    if (saved?.state_digest == null) return
    if (typeof saved.resolved_state_json !== 'string') throw new Error('Persisted round state is missing')
    verifyStateDigest(saved.state_digest, JSON.parse(saved.resolved_state_json))
  }
  const parseState = (row: any): MatchState => JSON.parse(row.state_json)
  const projection = async (db: Db, state: MatchState, cfg: MatchConfig, companyId = state.companies[0]!.id) => {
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
      ...(cfg.mode === 'PVP' ? { room: (await roomView(db, state.matchId, (await db.get<{ owner_id: string }>('SELECT owner_id FROM room_seats WHERE match_id=? AND company_id=?', state.matchId, companyId))!.owner_id, deps.now()))!.room } : {}),
      marketNews: state.round === 0 ? [] : newsFor(cfg, content, eventSchedule(cfg, content), state.round).slice(0, 8),
      competitors: signals.filter(s => s.companyId !== own.id).slice(0, cfg.mode === 'PVP' ? 7 : 3),
      inventoryLots: state.inventoryLots.filter(l => l.owner.kind === 'COMPANY' ? l.owner.companyId === own.id : l.supplierCompanyId === own.id),
      purchaseOrders: state.purchaseOrders.filter(x => x.companyId === own.id), gtOrders: state.gtOrders.filter(x => x.companyId === own.id),
      receivables: state.receivables.filter(x => x.companyId === own.id), payables: state.payables.filter(x => x.companyId === own.id), ledgerBalances: balances,
    })
  }
  const owned = async (req: any, reply: any, id: string) => {
    const row = await get(db, id), owner = parseOwner(req.headers.cookie)
    const member = owner && JSON.parse(row?.config_json ?? '{}').mode === 'PVP'
      ? await db.get('SELECT company_id FROM room_seats WHERE match_id=? AND owner_id=?', id, owner) : undefined
    if (!row || !owner || (JSON.parse(row.config_json).mode === 'PVP' ? !member : row.owner_id !== owner)) { bad(reply, 404, 'NOT_FOUND', 'Match not found'); return undefined }
    return row
  }
  const updateState = async (db: Db, state: MatchState) => {
    if ((state.phase === 'PREPARE') !== (state.phaseDeadline !== null)) throw new Error('Only PREPARE has a server deadline')
    await db.run('UPDATE matches SET state_json=?,version=?,phase=?,round=?,deadline=?,updated_at=? WHERE id=?', JSON.stringify(state), state.version, state.phase, state.round, state.phaseDeadline, deps.now(), state.matchId)
  }
  const insertLedger = async (db: Db, state: MatchState, ledger: LedgerEntry[]) => {
    // Bound each statement to 5,000 parameters, below both database drivers' limits.
    for (let offset = 0; offset < ledger.length; offset += 1000) {
      const entries = ledger.slice(offset, offset + 1000)
      await db.run(`INSERT INTO ledger_entries(match_id,tx_id,round,company_id,entry_json) VALUES${entries.map(() => '(?,?,?,?,?)').join(',')}`,
        ...entries.flatMap(entry => [state.matchId, entry.txId, state.round, entry.companyId, JSON.stringify(entry)]))
    }
  }
  // `state` is the PREPARE snapshot: commands are validated and NPCs decide before the lock (validate.ts only accepts PREPARE).
  const finish = async (db: Db, row: any, state: MatchState, content: Content, commands: Command[]) => {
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
    await db.run('INSERT INTO round_results(match_id,round,report_json,state_hash,state_digest,resolved_state_json,commands_json,prepare_state_json) VALUES(?,?,?,?,?,?,?,?)',
      state.matchId, state.round, JSON.stringify(report), resolved.stateHash, stateDigest(resolved.state), JSON.stringify(resolved.state), JSON.stringify(acceptedCommands), JSON.stringify(locked),
    )
    await insertLedger(db, state, resolved.ledger)
    await updateState(db, next)
    return { state: next, report }
  }
  const companyFor = async (db: Db, req: any, id: string) => (await db.get<{ company_id: string }>('SELECT company_id FROM room_seats WHERE match_id=? AND owner_id=?', id, parseOwner(req.headers.cookie)!))!.company_id
  const pvpSeats = async (db: Db, state: MatchState, now: number): Promise<SeatState[]> => (await db.all<any>(`SELECT s.*, d.draft_json FROM room_seats s LEFT JOIN drafts d
    ON d.match_id=s.match_id AND d.company_id=s.company_id AND d.round=? WHERE s.match_id=?`, state.round, state.matchId)).map(seat => ({
      companyId: seat.company_id, connected: isConnected(seat.last_seen_at, now), ready: seat.ready_round === state.round,
      draft: seat.draft_json ? JSON.parse(seat.draft_json).draft.commands : null, lastSeenAt: seat.last_seen_at,
    }))
  const privateReport = async (db: Db, id: string, round: number, companyId: string) => {
    const saved = await db.get<{ report_json: string }>('SELECT report_json FROM round_reports WHERE match_id=? AND round=? AND company_id=?', id, round, companyId)
    return saved ? WeeklyReportSchema.parse(JSON.parse(saved.report_json)) : null
  }
  const finishPvp = async (db: Db, row: any, state: MatchState, now: number) => {
    const cfg: MatchConfig = JSON.parse(row.config_json), content = deps.loadContent(state.contentVersion)
    const inputs = lockedInputs(await pvpSeats(db, state, now), now, state.phaseDeadline!)
    const commands = deps.engine.roundCommands(state, cfg, content, inputs.humans, new Set(inputs.npcCompanyIds))
    const locked = { ...state, phase: 'LOCKED' as const, phaseDeadline: null, version: state.version + 1 }
    const resolved = deps.engine.resolveWeek(locked, commands, cfg, content)
    const reports = (resolved.reports ?? [resolved.report]).map(report => WeeklyReportSchema.parse(report))
    const playerIds = state.companies.filter(company => company.profile === 'PLAYER').map(company => company.id)
    if (reports.length !== playerIds.length || playerIds.some(id => reports.filter(report => report.companyId === id).length !== 1)) throw new Error('Missing private reports')
    await db.run('INSERT INTO round_results(match_id,round,report_json,state_hash,state_digest,resolved_state_json,commands_json,prepare_state_json) VALUES(?,?,?,?,?,?,?,?)', state.matchId, state.round, JSON.stringify(reports[0]), resolved.stateHash, stateDigest(resolved.state), JSON.stringify(resolved.state), JSON.stringify(commands), JSON.stringify(locked))
    for (const report of reports) await db.run('INSERT INTO round_reports VALUES(?,?,?,?)', state.matchId, state.round, report.companyId, JSON.stringify(report))
    await insertLedger(db, state, resolved.ledger)
    const next = { ...resolved.state, phase: (state.round >= cfg.weeks ? 'FINISHED' : 'REPORT') as 'FINISHED' | 'REPORT', phaseDeadline: null, version: locked.version + 1 }
    await updateState(db, next)
    await db.run('UPDATE room_seats SET ack_round=NULL WHERE match_id=?', state.matchId)
    await db.run('UPDATE rooms SET report_deadline=?, status=? WHERE match_id=?', next.phase === 'REPORT' ? now + 30_000 : null, next.phase === 'FINISHED' ? 'FINISHED' : 'ACTIVE', state.matchId)
    return next
  }
  const heartbeat = (db: Db, id: string, companyId: string, now: number) => db.run('UPDATE room_seats SET last_seen_at=? WHERE match_id=? AND company_id=?', now, id, companyId)
  const finalizeSetup = async (db: Db, row: any, state: MatchState, now: number) => {
    const seats = await db.all<any>('SELECT * FROM room_seats WHERE match_id=?', state.matchId)
    if (seats.some(seat => isConnected(seat.last_seen_at, now) && !seat.setup_pick_json)) return state
    const cfg: MatchConfig = JSON.parse(row.config_json), content = deps.loadContent(state.contentVersion)
    const picks = new Map<string, { regionId: string; categoryId: string }>()
    for (const seat of seats) if (seat.setup_pick_json) picks.set(seat.company_id, JSON.parse(seat.setup_pick_json))
    const next = deps.engine.startMatch(state, deps.engine.setupPicks(state, cfg, content, picks), content, now + cfg.prepareSeconds * 1000)
    await updateState(db, next)
    await db.run("UPDATE rooms SET status='ACTIVE' WHERE match_id=?", state.matchId)
    return next
  }
  const advanceReport = async (db: Db, state: MatchState, now: number) => {
    const room = (await db.get<{ report_deadline: number | null }>('SELECT report_deadline FROM rooms WHERE match_id=?', state.matchId))!
    const seats = await db.all<{ company_id: string; ack_round: number | null; last_seen_at: number }>('SELECT company_id,ack_round,last_seen_at FROM room_seats WHERE match_id=?', state.matchId)
    if (room.report_deadline === null || !shouldAdvanceReport(seats.map(seat => ({ companyId: seat.company_id, acked: seat.ack_round === state.round, connected: isConnected(seat.last_seen_at, now) })), room.report_deadline, now)) return state
    const next = { ...state, round: state.round + 1, phase: 'PREPARE' as const, phaseDeadline: now + 30_000, version: state.version + 1 }
    await updateState(db, next)
    await db.run('UPDATE room_seats SET ready_round=NULL WHERE match_id=?', state.matchId)
    await db.run('UPDATE rooms SET report_deadline=NULL WHERE match_id=?', state.matchId)
    return next
  }
  // Reads renew presence before evaluating barriers, under the same transaction.
  const readPvp = async (db: Db, row: any, companyId: string, now: number) => {
    const state = parseState(row)
    await heartbeat(db, state.matchId, companyId, now)
    if (state.phase === 'SETUP') return finalizeSetup(db, row, state, now)
    if (state.phase === 'REPORT') return advanceReport(db, state, now)
    if (state.phase === 'PREPARE' && state.phaseDeadline !== null && now >= state.phaseDeadline) return finishPvp(db, row, state, now)
    return state
  }
  const pveCommands = async (db: Db, state: MatchState): Promise<Command[]> => {
    const saved = await db.get<any>('SELECT draft_json FROM drafts WHERE match_id=? AND round=? AND company_id=?', state.matchId, state.round, state.companies[0]!.id)
    const draft = saved ? JSON.parse(saved.draft_json).draft : null
    return draft?.round === state.round ? draft.commands : []
  }
  // Call inside the caller's transaction: lock-time decides which saved draft meets the deadline.
  const lazyFinish = async (db: Db, row: any) => {
    const state = parseState(row)
    if (state.phase === 'PREPARE' && state.phaseDeadline !== null && deps.now() >= state.phaseDeadline) {
      return (await finish(db, row, state, deps.loadContent(state.contentVersion), await pveCommands(db, state))).state
    }
    return state
  }

  const setOwner = (reply: any, owner: string) => reply.header('set-cookie', `${cookieName}=${owner}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${production ? '; Secure' : ''}`)
  const matchCount = async (db: Db, owner: string) => (await db.get<{ count: number }>(`SELECT (SELECT COUNT(*) FROM matches WHERE owner_id=?) +
    (SELECT COUNT(*) FROM rooms WHERE host_owner_id=? AND NOT EXISTS (SELECT 1 FROM matches WHERE matches.id=rooms.match_id)) AS count`, owner, owner))!.count
  const makeConfig = (id: string, version: string, mode: MatchConfig['mode'], content: Content): MatchConfig => {
    const seed = randomBytes(4).readUInt32BE(), starts = content.scenarioStarts ?? []
    return { matchId: id, seed, contentVersion: version, weeks: 12, prepareSeconds: 30, mode,
      marketModel: DEFAULT_MARKET_MODEL, npcModel: DEFAULT_NPC_MODEL, events: DEFAULT_EVENTS,
      ...(starts.length ? { startWeekOfYear: starts[createRng(seedFor(seed, 'start-week', 0)).nextInt(starts.length)] } : {}) }
  }

  app.post('/api/auth/request', async (req, reply) => {
    const body = AuthRequestSchema.safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'BAD_EMAIL', 'Invalid email')
    const started = Date.now()
    const { email } = body.data, now = deps.now()
    await purgeExpiredOpportunistically(now)
    const limit = await checkMailLimit(db, req.ip, email, now)
    if (limit === 'IP_LIMIT' || limit === 'GLOBAL_LIMIT' || limit === 'CAPACITY') return bad(reply, 429, 'LOGIN_LIMIT', 'Login limit reached')
    const nonce = parseNonce(req.headers.cookie) ?? randomBytes(32).toString('base64url')
    reply.header('set-cookie', `${nonceCookieName}=${nonce}; HttpOnly; SameSite=Lax; Path=/; Max-Age=900${production ? '; Secure' : ''}`)
    if (limit === 'OK') {
      const { token } = await createLoginToken(db, email, now, nonce)
      const message = emailText(loginLink(publicUrl.origin, token))
      if (deps.mailer) void deps.mailer.send(email, message.subject, message.text).catch(() => app.log.error('Login mail delivery failed'))
    }
    // Equalize normal and address-suppressed requests independently of provider latency.
    await new Promise(resolve => setTimeout(resolve, Math.max(0, 100 - (Date.now() - started))))
    return reply.code(204).send()
  })
  app.get('/api/auth/verify', async (req, reply) => {
    reply.header('cache-control', 'no-store')
    const query = AuthConfirmRequestSchema.safeParse(req.query)
    return reply.redirect(query.success ? `/?confirm=${encodeURIComponent(query.data.token)}` : '/?confirm=invalid')
  })
  app.get('/api/auth/confirm', async (req, reply) => {
    reply.header('cache-control', 'no-store')
    const query = AuthConfirmRequestSchema.safeParse(req.query)
    if (!query.success) return bad(reply, 400, 'INVALID', 'Invalid or expired link')
    const login = await inspectLoginToken(db, query.data.token, parseNonce(req.headers.cookie) ?? '', deps.now())
    if (login.result === 'WRONG_BROWSER') return bad(reply, 403, 'WRONG_BROWSER', 'Open this link in the requesting browser')
    if (login.result !== 'OK') return bad(reply, 400, login.result, 'Invalid or expired link')
    const [local, domain] = login.email!.split('@')
    return { email: `${local![0]}***@${domain}` }
  })
  app.post('/api/auth/confirm', async (req, reply) => {
    reply.header('cache-control', 'no-store')
    const body = AuthConfirmRequestSchema.safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'INVALID', 'Invalid or expired link')
    // Consumption and owner adoption share a lock so concurrent devices cannot split an account's seats.
    const login = await db.tx(async t => {
      const now = deps.now(), consumed = await consumeLoginToken(t, body.data.token, now, parseNonce(req.headers.cookie) ?? '')
      if (consumed.result !== 'OK') return { result: consumed.result }
      const account = await t.get<{ id: string }>('SELECT id FROM accounts WHERE email=?', consumed.email!)
      if (!account) throw new Error('Account not found')
      const candidate = parseOwner(req.headers.cookie)
      const claimed = candidate && await t.get('SELECT id FROM accounts WHERE owner_id=? AND id<>?', candidate, account.id)
      const owner = await ownerForAccount(t, account.id) ?? (claimed ? undefined : candidate) ?? newId()
      await t.run('UPDATE accounts SET owner_id=? WHERE id=? AND owner_id IS NULL', owner, account.id)
      const { sessionToken } = await createSession(t, account.id, owner, now)
      return { result: 'OK' as const, owner, sessionToken }
    })
    if (login.result === 'WRONG_BROWSER') return bad(reply, 403, 'WRONG_BROWSER', 'Open this link in the requesting browser')
    if (login.result !== 'OK') return bad(reply, 400, login.result, 'Invalid or expired link')
    setOwner(reply, login.owner)
    reply.header('set-cookie', `${sessionCookieName}=${login.sessionToken}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${production ? '; Secure' : ''}`)
    return reply.code(204).send()
  })
  app.get('/api/auth/me', async (req, reply) => {
    reply.header('cache-control', 'no-store')
    const token = parseSession(req.headers.cookie)
    const session = token ? await sessionFor(db, token, deps.now()) : null
    if (!session) return bad(reply, 401, 'NOT_SIGNED_IN', 'Not signed in')
    return MeResponseSchema.parse({ account: { email: session.email } })
  })
  app.post('/api/auth/logout', async (req, reply) => {
    const token = parseSession(req.headers.cookie)
    if (token) await deleteSession(db, token)
    reply.header('set-cookie', `${sessionCookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${production ? '; Secure' : ''}`)
    return reply.code(204).send()
  })

  // Owner cookies independently authorize match access, including after session logout or expiry.
  app.post('/api/auth/logout-all', async (req, reply) => {
    const token = parseSession(req.headers.cookie)
    const session = token ? await sessionFor(db, token, deps.now()) : null
    if (session) await deleteSessionsForAccount(db, session.accountId)
    reply.header('set-cookie', `${sessionCookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${production ? '; Secure' : ''}`)
    return reply.code(204).send()
  })

  app.get('/api/health', async () => ({ ok: true })) // Render health check (render.yaml)
  app.post('/api/matches', async (req, reply) => {
    const parsed = CreateMatchRequestSchema.safeParse(req.body)
    if (!parsed.success) return bad(reply, 400, 'BAD_REQUEST', parsed.error.message)
    if (!creations.hit(req.ip, deps.now())) return bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached')
    try {
      const owner = parseOwner(req.headers.cookie) ?? newId()
      const response = await db.tx(async t => {
        if (await matchCount(t, owner) >= MAX_MATCHES_PER_OWNER) throw new Rollback(() => bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached'))
        const content = deps.loadContent(parsed.data.contentVersion), id = newId()
        const config = makeConfig(id, parsed.data.contentVersion, parsed.data.mode, content)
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
  app.post('/api/rooms', async (req, reply) => {
    const body = CreateRoomRequestSchema.safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid body')
    if (!creations.hit(req.ip, deps.now())) return bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached')
    const owner = parseOwner(req.headers.cookie) ?? newId()
    try {
      deps.loadContent(body.data.contentVersion)
      const response = await db.tx(async t => {
        if (await matchCount(t, owner) >= MAX_MATCHES_PER_OWNER) throw new Rollback(() => bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached'))
        const id = newId(), now = deps.now()
        let code = inviteCode()
        while (await t.get('SELECT 1 FROM rooms WHERE invite_hash=?', inviteHash(code))) code = inviteCode()
        // shortcut: invite code stored plain for the host view, hash-only once auth lands
        await t.run('INSERT INTO rooms(match_id,host_owner_id,invite_hash,host_invite,status,content_version,created_at) VALUES(?,?,?,?,?,?,?)', id, owner, inviteHash(code), code, 'LOBBY', body.data.contentVersion, now)
        await t.run('INSERT INTO room_seats(match_id,company_id,owner_id,display_name,last_seen_at) VALUES(?,?,?,?,?)', id, 'player_1', owner, body.data.displayName, now)
        return roomView(t, id, owner, now)
      })
      setOwner(reply, owner); return response
    } catch (e) { if (e instanceof Rollback) return e.respond(); return bad(reply, 400, 'INVALID_ROOM', 'Could not create the room') }
  })
  app.post('/api/rooms/join', async (req, reply) => {
    const body = JoinRoomRequestSchema.safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid body')
    const owner = parseOwner(req.headers.cookie) ?? newId(), now = deps.now()
    setOwner(reply, owner)
    if (joinOwners.limited(owner, now) || joinIps.limited(req.ip, now) || joinGlobal.limited('global', now)) return bad(reply, 429, 'JOIN_LIMIT', 'Join limit reached')
    const rejectJoin = (status: number, code: string, message: string): never => {
      throw new Rollback(() => {
        joinOwners.hit(owner, now); joinIps.hit(req.ip, now); joinGlobal.hit('global', now)
        return bad(reply, status, code, message)
      })
    }
    try {
      return await db.tx(async t => {
        const room = await t.get<any>('SELECT * FROM rooms WHERE invite_hash=?', inviteHash(body.data.inviteCode))
        if (!room) return rejectJoin(404, 'ROOM_NOT_FOUND', 'Room not found')
        if (room.status !== 'LOBBY') return rejectJoin(409, 'ROOM_CLOSED', 'Room is closed')
        const seats = await t.all<any>('SELECT * FROM room_seats WHERE match_id=? ORDER BY company_id', room.match_id)
        const existing = seats.find(seat => seat.owner_id === owner)
        if (!existing && seats.length >= 8) return rejectJoin(409, 'ROOM_FULL', 'Room is full')
        if (existing) await t.run('UPDATE room_seats SET last_seen_at=? WHERE match_id=? AND owner_id=?', now, room.match_id, owner)
        else await t.run('INSERT INTO room_seats(match_id,company_id,owner_id,display_name,last_seen_at) VALUES(?,?,?,?,?)', room.match_id, `player_${seats.length + 1}`, owner, body.data.displayName, now)
        return roomView(t, room.match_id, owner, now)
      })
    } catch (e) { if (e instanceof Rollback) return e.respond(); return bad(reply, 500, 'JOIN_FAILED', 'Could not join the room') }
  })
  app.get('/api/rooms/:id', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params)
    if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const owner = parseOwner(req.headers.cookie)
    try {
      return await db.tx(async t => {
        const seat = owner && await t.get<{ company_id: string }>('SELECT company_id FROM room_seats WHERE match_id=? AND owner_id=?', p.data.id, owner)
        if (!seat) throw new Rollback(() => bad(reply, 404, 'NOT_FOUND', 'Room not found'))
        const row = await get(t, p.data.id), now = deps.now()
        if (row) await readPvp(t, row, seat.company_id, now)
        else await heartbeat(t, p.data.id, seat.company_id, now)
        return roomView(t, p.data.id, owner!, now)
      })
    } catch (e) { if (e instanceof Rollback) return e.respond(); return failed(app, reply, 500, 'RESOLVE_FAILED', 'Could not resolve the week', e) }
  })
  app.post('/api/rooms/:id/start', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params)
    if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const owner = parseOwner(req.headers.cookie)
    try {
      return await db.tx(async t => {
        const room = await t.get<any>('SELECT * FROM rooms WHERE match_id=?', p.data.id)
        if (!room || !owner || !await roomView(t, p.data.id, owner, deps.now())) throw new Rollback(() => bad(reply, 404, 'NOT_FOUND', 'Room not found'))
        if (room.host_owner_id !== owner) throw new Rollback(() => bad(reply, 403, 'NOT_HOST', 'Only the host can start'))
        if (room.status === 'SETUP') return roomView(t, p.data.id, owner, deps.now())
        if (room.status !== 'LOBBY') throw new Rollback(() => bad(reply, 409, 'ROOM_CLOSED', 'Room is closed'))
        const seats = await t.all<any>('SELECT * FROM room_seats WHERE match_id=? ORDER BY company_id', p.data.id)
        const content = deps.loadContent(room.content_version), config = makeConfig(p.data.id, room.content_version, 'PVP', content)
        const players: Pick<Company, 'id' | 'name' | 'profile'>[] = seats.map(seat => ({ id: seat.company_id, name: seat.display_name, profile: 'PLAYER' }))
        const profiles = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'] as const
        const names = ['Nhà bán giá tốt', 'Nhà phân phối phủ rộng', 'Nhà vận hành tối ưu']
        for (let i = 0; players.length < 8; i++) players.push({ id: `npc_${i + 1}`, name: `${names[i % 3]} ${i + 1}`, profile: profiles[i % 3]! })
        const state = deps.engine.createInitialState(config, content, players)
        await t.run('INSERT INTO matches(id,owner_id,config_json,state_json,version,phase,round,deadline,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', p.data.id, owner, JSON.stringify(config), JSON.stringify(state), state.version, state.phase, state.round, state.phaseDeadline, deps.now())
        await t.run("UPDATE rooms SET status='SETUP' WHERE match_id=?", p.data.id)
        return roomView(t, p.data.id, owner, deps.now())
      })
    } catch (e) { if (e instanceof Rollback) return e.respond(); return bad(reply, 500, 'START_FAILED', 'Could not start the room') }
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
  app.post('/api/matches/:id/rounds/:n/ready', async (req, reply) => {
    const p = RoundParamsSchema.safeParse(req.params), b = ReadyRequestSchema.safeParse(req.body)
    if (!p.success || !b.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params or body')
    let row = await owned(req, reply, p.data.id); if (!row) return
    if (JSON.parse(row.config_json).mode === 'PVP') {
      try {
        return await db.tx(async t => {
          row = await get(t, p.data.id)
          let state = parseState(row)
          const cfg: MatchConfig = JSON.parse(row.config_json), companyId = await companyFor(t, req, p.data.id), now = deps.now()
          const seat = await t.get<any>('SELECT * FROM room_seats WHERE match_id=? AND company_id=?', p.data.id, companyId)
          const request = await t.get<{ payload_json: string }>('SELECT payload_json FROM ready_requests WHERE match_id=? AND round=? AND company_id=? AND idempotency_key=?', p.data.id, p.data.n, companyId, b.data.idempotencyKey)
          if (request && request.payload_json !== stableJson(b.data)) {
            throw new Rollback(() => bad(reply, 409, 'IDEMPOTENCY_MISMATCH', 'Idempotency key was already used for a different request'))
          }
          // Deadline locks inputs before a late action can renew presence or commit Ready.
          if (state.phase === 'PREPARE' && state.phaseDeadline !== null && now >= state.phaseDeadline) state = await finishPvp(t, row, state, now)
          await heartbeat(t, p.data.id, companyId, now)
          const prior = await privateReport(t, p.data.id, p.data.n, companyId)
          if (!prior) {
            if (state.phase !== 'PREPARE' || state.round !== p.data.n) throw new Rollback(() => bad(reply, 409, 'WRONG_PHASE', 'Match is not preparing this round'))
            if (seat.ready_round !== state.round) {
              if (state.version !== b.data.expectedVersion) throw new Rollback(() => bad(reply, 409, 'VERSION_CONFLICT', 'State version has changed'))
              await t.run('UPDATE room_seats SET ready_round=?,ready_key=?,ready_payload=? WHERE match_id=? AND company_id=?', state.round, b.data.idempotencyKey, stableJson(b.data), p.data.id, companyId)
            }
            if (shouldResolve(await pvpSeats(t, state, now), state.phaseDeadline!, now)) state = await finishPvp(t, row, state, now)
          }
          await t.run('INSERT INTO ready_requests VALUES(?,?,?,?,?) ON CONFLICT(match_id,round,company_id,idempotency_key) DO NOTHING', p.data.id, p.data.n, companyId, b.data.idempotencyKey, stableJson(b.data))
          return ReadyResponseSchema.parse({ state: await projection(t, state, cfg, companyId), report: await privateReport(t, p.data.id, p.data.n, companyId) })
        })
      } catch (e) { if (e instanceof Rollback) return e.respond(); return failed(app, reply, 500, 'RESOLVE_FAILED', 'Could not resolve the week', e) }
    }
    try {
      const respond = await db.tx(async t => {
        row = await get(t, p.data.id)
        let state = await lazyFinish(t, row)
        const prior = await result(t, p.data.id, p.data.n)
        let report: WeeklyReport
        if (prior) report = JSON.parse(prior.report_json)
        else {
          // Commit any deadline resolution before returning a phase/version error.
          if (state.phase !== 'PREPARE' || state.round !== p.data.n) return () => bad(reply, 409, 'WRONG_PHASE', 'Match is not preparing this round')
          if (state.version !== b.data.expectedVersion) return () => bad(reply, 409, 'VERSION_CONFLICT', 'State version has changed')
          const finalized = await finish(t, row, state, deps.loadContent(state.contentVersion), await pveCommands(t, state))
          state = finalized.state; report = finalized.report
        }
        const out = ReadyResponseSchema.parse({ state: await projection(t, state, JSON.parse(row.config_json)), report }) // before COMMIT: a bad response aborts the round
        return () => out
      })
      return respond()
    } catch (e) { if (e instanceof Rollback) return e.respond(); return failed(app, reply, 500, 'RESOLVE_FAILED', 'Could not resolve the week', e) }
  })
  app.post('/api/matches/:id/rounds/:n/ack', async (req, reply) => {
    const p = RoundParamsSchema.safeParse(req.params), b = ReportAckRequestSchema.safeParse(req.body)
    if (!p.success || !b.success || b.data.round !== p.data.n) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params or body')
    const authorized = await owned(req, reply, p.data.id); if (!authorized) return
    if (JSON.parse(authorized.config_json).mode !== 'PVP') return bad(reply, 404, 'NOT_FOUND', 'Match not found')
    try {
      return await db.tx(async t => {
        const row = await get(t, p.data.id), cfg: MatchConfig = JSON.parse(row.config_json), companyId = await companyFor(t, req, p.data.id), now = deps.now()
        let state = parseState(row)
        await heartbeat(t, p.data.id, companyId, now)
        if (state.phase === 'REPORT' && state.round === p.data.n) {
          await t.run('UPDATE room_seats SET ack_round=? WHERE match_id=? AND company_id=?', state.round, p.data.id, companyId)
          state = await advanceReport(t, state, now)
        } else if (state.phase === 'FINISHED') {
          await t.run("UPDATE rooms SET status='FINISHED' WHERE match_id=?", p.data.id)
        }
        return NextWeekResponseSchema.parse({ state: await projection(t, state, cfg, companyId) })
      })
    } catch (e) { return failed(app, reply, 500, 'ACK_FAILED', 'Could not acknowledge the report', e) }
  })
  app.post('/api/matches/:id/next', async (req, reply) => {
    const p = MatchParamsSchema.safeParse(req.params), q = NextWeekQuerySchema.safeParse(req.query)
    if (!p.success || !q.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const authorized = await owned(req, reply, p.data.id); if (!authorized) return
    const pvp = JSON.parse(authorized.config_json).mode === 'PVP'
    if (pvp) return bad(reply, 409, 'USE_ACK', 'Acknowledge the report to start the next week')
    try {
      const { next, config } = await db.tx(async t => {
        const row = await get(t, p.data.id), state = parseState(row)
        if (q.data.round !== undefined && state.round > q.data.round) throw new Rollback(async () => NextWeekResponseSchema.parse({ state: await projection(db, state, JSON.parse(row.config_json)) }))
        if (state.phase !== 'REPORT' || state.round >= 12) throw new Rollback(() => bad(reply, 409, 'WRONG_PHASE', 'Match is not ready to start another week'))
        const next = { ...state, round: state.round + 1, phase: 'PREPARE' as const, phaseDeadline: deps.now() + 30_000, version: state.version + 1 }
        await updateState(t, next)
        return { next, config: JSON.parse(row.config_json) as MatchConfig }
      })
      return NextWeekResponseSchema.parse({ state: await projection(db, next, config) })
    } catch (e) {
      if (e instanceof Rollback) {
        try { return await e.respond() } catch (error) { return failed(app, reply, 500, 'NEXT_WEEK_FAILED', 'Could not start the next week', error) }
      }
      return failed(app, reply, 500, 'NEXT_WEEK_FAILED', 'Could not start the next week', e)
    }
  })
  app.get('/api/matches/:id/rounds/:n/report', async (req, reply) => {
    const p = RoundParamsSchema.safeParse(req.params); if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const row = await owned(req, reply, p.data.id); if (!row) return
    if (JSON.parse(row.config_json).mode === 'PVP') {
      try {
        const response = await db.tx(async t => {
          const current = await get(t, p.data.id), companyId = await companyFor(t, req, p.data.id)
          await readPvp(t, current, companyId, deps.now())
          verifySavedResult(await result(t, p.data.id, p.data.n))
          const report = await privateReport(t, p.data.id, p.data.n, companyId)
          return report ? GetReportResponseSchema.parse({ report }) : undefined
        })
        return response ?? bad(reply, 404, 'NOT_FOUND', 'Report not found')
      } catch (e) { return failed(app, reply, 500, 'RESOLVE_FAILED', 'Could not resolve the week', e) }
    }
    const saved = await result(db, p.data.id, p.data.n)
    if (!saved) return bad(reply, 404, 'NOT_FOUND', 'Report not found')
    try {
      verifySavedResult(saved)
      return GetReportResponseSchema.parse({ report: JSON.parse(saved.report_json) })
    } catch (e) { return failed(app, reply, 500, 'REPORT_INTEGRITY', 'Could not verify the saved report', e) }
  })
  app.addHook('onClose', async () => { await db.close() })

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
    const row = await owned(req, reply, p.data.id); if (!row) return
    if (JSON.parse(row.config_json).mode === 'PVP') {
      try {
        const respond = await db.tx(async t => {
          const currentRow = await get(t, p.data.id), state = parseState(currentRow), companyId = await companyFor(t, req, p.data.id)
          const expire = async () => {
            if (state.phase === 'PREPARE' && state.phaseDeadline !== null && deps.now() >= state.phaseDeadline) {
              await finishPvp(t, currentRow, state, deps.now()); return true
            }
            return false
          }
          if (await expire()) return () => bad(reply, 409, 'WRONG_PHASE', 'Draft is not for the current prepare round')
          const seat = (await t.get<{ ready_round: number | null }>('SELECT ready_round FROM room_seats WHERE match_id=? AND company_id=?', p.data.id, companyId))!
          if (seat.ready_round === p.data.n) throw new Rollback(() => bad(reply, 409, 'ALREADY_READY', 'Draft is already committed'))
          const prev = await t.get<any>('SELECT * FROM drafts WHERE match_id=? AND round=? AND company_id=?', p.data.id, p.data.n, companyId)
          if (prev?.idempotency_key === b.data.idempotencyKey) {
            if (stableJson(JSON.parse(prev.draft_json).draft) !== stableJson(b.data)) throw new Rollback(() => bad(reply, 409, 'IDEMPOTENCY_MISMATCH', 'Idempotency key was already used for a different draft'))
            await heartbeat(t, p.data.id, companyId, deps.now())
            const response = JSON.parse(prev.draft_json).response; return () => response
          }
          if (state.phase !== 'PREPARE' || p.data.n !== state.round || b.data.round !== p.data.n) throw new Rollback(() => bad(reply, 409, 'WRONG_PHASE', 'Draft is not for the current prepare round'))
          if (b.data.expectedVersion !== state.version) throw new Rollback(() => bad(reply, 409, 'VERSION_CONFLICT', 'State version has changed'))
          const checked = deps.engine.validateCommands(state, companyId, b.data.commands, deps.loadContent(state.contentVersion), JSON.parse(currentRow.config_json))
          if (await expire()) return () => bad(reply, 409, 'WRONG_PHASE', 'Draft is not for the current prepare round')
          await heartbeat(t, p.data.id, companyId, deps.now())
          const response = PutDraftResponseSchema.parse({ draft: b.data, version: state.version, accepted: checked.accepted.map(c => c.command), rejected: checked.rejected })
          await t.run('INSERT INTO drafts VALUES(?,?,?,?,?,?) ON CONFLICT(match_id,round,company_id) DO UPDATE SET draft_json=excluded.draft_json,idempotency_key=excluded.idempotency_key,version=excluded.version', p.data.id, p.data.n, companyId, JSON.stringify({ draft: b.data, response }), b.data.idempotencyKey, state.version)
          return () => response
        })
        return respond()
      } catch (e) { if (e instanceof Rollback) return e.respond(); return failed(app, reply, 500, 'RESOLVE_FAILED', 'Could not resolve the week', e) }
    }
    try {
      const respond = await db.tx(async t => {
        const currentRow = await get(t, p.data.id), state = await lazyFinish(t, currentRow), companyId = state.companies[0]!.id
        const prev = await t.get<any>('SELECT * FROM drafts WHERE match_id=? AND round=? AND company_id=?', p.data.id, p.data.n, companyId)
        if (prev?.idempotency_key === b.data.idempotencyKey) {
          if (stableJson(JSON.parse(prev.draft_json).draft) !== stableJson(b.data)) return () => bad(reply, 409, 'IDEMPOTENCY_MISMATCH', 'Idempotency key was already used for a different draft')
          const response = JSON.parse(prev.draft_json).response; return () => response
        }
        // A late draft must not roll back the resolution using the previously saved draft.
        if (state.phase !== 'PREPARE' || p.data.n !== state.round || b.data.round !== p.data.n) return () => bad(reply, 409, 'WRONG_PHASE', 'Draft is not for the current prepare round')
        if (b.data.expectedVersion !== state.version) return () => bad(reply, 409, 'VERSION_CONFLICT', 'State version has changed')
        const checked = deps.engine.validateCommands(state, companyId, b.data.commands, deps.loadContent(state.contentVersion), JSON.parse(currentRow.config_json))
        const response = PutDraftResponseSchema.parse({ draft: b.data, version: state.version + 1, accepted: checked.accepted.map(c => c.command), rejected: checked.rejected })
        const next = { ...state, version: state.version + 1 }
        await t.run('INSERT INTO drafts VALUES(?,?,?,?,?,?) ON CONFLICT(match_id,round,company_id) DO UPDATE SET draft_json=excluded.draft_json,idempotency_key=excluded.idempotency_key,version=excluded.version', p.data.id, p.data.n, companyId, JSON.stringify({ draft: b.data, response }), b.data.idempotencyKey, next.version)
        await updateState(t, next)
        return () => response
      })
      return respond()
    } catch (e) { return failed(app, reply, 500, 'WRITE_FAILED', 'Could not save the draft', e) }
  })
  return app
}
