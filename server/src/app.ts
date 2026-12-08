import Fastify, { type FastifyInstance } from 'fastify'
import { createReadStream, existsSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Writable } from 'node:stream'
import { registerDev } from './routes/dev.ts'
import { registerAuth } from './routes/auth.ts'
import { registerRooms } from './routes/rooms.ts'
import { registerMatches } from './routes/matches.ts'
import { registerRounds } from './routes/rounds.ts'
import { sqliteDb, type Db } from './db.ts'
import { randomBytes } from 'node:crypto'
import { stateDigest, verifyStateDigest } from './state-digest.ts'
import { OwnerMatchStateSchema, WeeklyReportSchema } from '@tc/contracts'
import type { Command, Company, Content, LedgerEntry, MatchConfig, MatchState, PlanRequest, PlanResult, RoundResult, ValidatedCommand, WeeklyReport } from '@tc/contracts'
import type { ResolveWeek, ValidateCommands } from '@tc/contracts'
import { createRng, seedFor, eventSchedule, newsFor, type roundCommands, type setupPicks } from '@tc/sim-core'
import { roomView } from './rooms.ts'
import { researchOwnerProjection, riskOwnerProjection, sectorOwnerProjection, techOwnerProjection } from './tech.ts'
import { createLimiter } from './limits.ts'
import { googleConfig } from './auth.ts'
import { ensureAuthTables, purgeExpired, createHourlyPurger } from './auth-store.ts'
import { isConnected, lockedInputs, shouldAdvanceReport, type SeatState } from './pvp-barrier.ts'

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
  /** Additional trusted browser origins besides publicUrl (Vite in development). */
  allowedOrigins?: string[]
  googleClientId?: string
  googleClientSecret?: string
  googleToken?: (form: URLSearchParams) => Promise<unknown>
  publicUrl?: string
  trustProxy?: boolean | number
  webDistPath?: string
  logStream?: Writable
}

const MAX_MATCHES_PER_OWNER = 20 // shortcut: no time window; replace with real rate limiting when the server is public
// New matches name their market model; saves without the field replay on logit-v1 (round.ts fallback). Beta preset since T271 (was logit-v2 after G1).
const DEFAULT_MARKET_MODEL = 'logit-v3'
// New Beta matches use v3; M1 keeps v2 and saves without npcModel keep rules-v1.
const DEFAULT_NPC_MODEL = 'utility-v3'
// On for new matches since gate G3 passed (T61, 2026-11-28); saves without the field stay off.
const DEFAULT_EVENTS = 'on'

class ContentChanged extends Error {}
const contentChanged = (reply: any) => bad(reply, 409, 'CONTENT_CHANGED', 'Nội dung trận đã thay đổi sau bản cập nhật; hãy tạo trận mới.')
const bad = (reply: any, status: number, code: string, message: string) => reply.code(status).send({ error: { code, message } })
const failed = (app: FastifyInstance, reply: any, status: number, code: string, message: string, err: unknown) => {
  if (err instanceof ContentChanged) return contentChanged(reply)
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
  const contents = new Map<string, { content: Content; digest: string }>()
  const loadContent = (id: string): Content => {
    if (!contents.has(id)) {
      const content = structuredClone(deps.loadContent(id))
      contents.set(id, { content, digest: stateDigest(content) })
    }
    return contents.get(id)!.content
  }
  const contentDigest = (id: string): string => {
    loadContent(id)
    return contents.get(id)!.digest
  }
  const production = process.env.NODE_ENV === 'production'
  const google = googleConfig(deps.googleClientId, deps.googleClientSecret, deps.publicUrl, production)
  let publicUrl: URL
  try {
    if (production && !deps.publicUrl) throw new Error('missing')
    publicUrl = new URL(deps.publicUrl ?? 'http://localhost:5173')
    if ((production && publicUrl.protocol !== 'https:') || !['http:', 'https:'].includes(publicUrl.protocol) || publicUrl.username || publicUrl.password || publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash) throw new Error('invalid')
  } catch { throw new Error('TC_PUBLIC_URL must be a valid HTTPS origin in production') }
  const cookieName = production ? '__Host-owner' : 'owner'
  const sessionCookieName = production ? '__Host-session' : 'session'
  const parseSession = (header: unknown) => typeof header === 'string'
    ? new RegExp(`(?:^|;\\s*)${sessionCookieName}=([A-Za-z0-9_-]{43})(?=;|$)`).exec(header)?.[1] : undefined
  const parseOwner = (header: unknown) => typeof header === 'string'
    ? new RegExp(`(?:^|;\\s*)${cookieName}=([0-9a-f]{32})(?=;|$)`).exec(header)?.[1] : undefined
  const trustProxy = deps.trustProxy
  const app = Fastify({
    trustProxy: typeof trustProxy === 'number' ? (_address, hop) => hop < trustProxy : trustProxy,
    logger: production && (!process.env.VITEST || deps.logStream) ? {
      level: 'error',
      ...(deps.logStream ? { stream: deps.logStream } : {}),
      // Error messages/stacks and request URLs can contain credentials or one-time tokens.
      serializers: { err: () => ({ type: 'Error', message: '[redacted]', stack: '[redacted]' }), req: req => ({ method: req.method }), res: res => ({ statusCode: res.statusCode }) },
      redact: { paths: ['cookie', 'authorization', 'headers', 'body', 'email', 'text', 'token', 'url', 'databaseUrl', 'connectionString', 'DATABASE_URL', 'req.headers', 'req.url', 'req.body', 'res.headers'], remove: true },
    } : false,
  })
  app.addHook('onSend', async (req, reply, payload) => {
    const path = req.url.split('?')[0]!
    const publicContent = req.method === 'GET' && /^\/api\/matches\/[^/]+\/content$/.test(path) && reply.statusCode === 200
    if ((path === '/api' || path.startsWith('/api/')) && !publicContent) reply.header('Cache-Control', 'private, no-store')
    return payload
  })
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/') || !['POST', 'PUT', 'DELETE'].includes(req.method) || req.headers.origin === undefined) return
    // Missing Origin is allowed for non-browser clients; browser origins must be explicitly trusted.
    if (deps.allowedOrigins?.includes(req.headers.origin) || req.headers.origin === publicUrl.origin) return
    return bad(reply, 403, 'BAD_ORIGIN', 'Origin not allowed')
  })
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ContentChanged) return contentChanged(reply)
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
    if (!google) console.warn('Google sign-in is disabled: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable it; playing needs no account')
    if (db.dialect === 'sqlite') await db.exec('PRAGMA journal_mode=WAL;')
    const initialize = async (db: Db) => {
    const postgres = db.dialect === 'postgres', integer = postgres ? 'BIGINT' : 'INTEGER'
    await db.exec(`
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
    await addColumns('matches', [`updated_at ${integer} NOT NULL DEFAULT 0`, 'content_digest TEXT'])
    await addColumns('room_seats', ['setup_pick_json TEXT', `ready_round ${integer}`, 'ready_key TEXT', 'ready_payload TEXT', `ack_round ${integer}`])
    await db.run(`INSERT INTO ready_requests SELECT match_id,ready_round,company_id,ready_key,ready_payload FROM room_seats
      WHERE ready_round IS NOT NULL AND ready_key IS NOT NULL AND ready_payload IS NOT NULL
      ON CONFLICT(match_id,round,company_id,idempotency_key) DO NOTHING`)
    // The report deadline belongs to the room, not the engine's PREPARE-only deadline.
    await addColumns('rooms', [`report_deadline ${integer}`, `weeks ${integer}`])
    const mode = postgres ? "(config_json::json->>'mode')" : "json_extract(config_json, '$.mode')"
    await db.run(`UPDATE rooms SET report_deadline=? WHERE report_deadline IS NULL AND match_id IN (SELECT id FROM matches WHERE phase='REPORT' AND ${mode}='PVP')`, deps.now() + 30_000)
    await addColumns('round_results', ['commands_json TEXT', 'prepare_state_json TEXT', 'state_digest TEXT', 'resolved_state_json TEXT'])
    await ensureAuthTables(db)
    await purgeExpired(db, deps.now())
    }
    await (db.dialect === 'postgres' ? db.tx(initialize) : initialize(db))
  })
  // All existing-match loads pass here before a route can mutate state or renew presence.
  const get = async (db: Db, id: string) => {
    const row = await db.get<any>('SELECT * FROM matches WHERE id=?', id)
    if (!row) return row
    const state: MatchState = JSON.parse(row.state_json)
    const digest = contentDigest(state.contentVersion)
    if (row.content_digest != null && row.content_digest !== digest) throw new ContentChanged()
    if (row.content_digest == null) {
      // One idempotent statement: no transaction (and no global writer lock) on every read.
      await db.run('UPDATE matches SET content_digest=? WHERE id=? AND content_digest IS NULL', digest, id)
      row.content_digest = digest
      // Legacy pinning must be observable even with the error-only production logger.
      console.warn('Legacy match content digest backfilled', { matchId: id, contentVersion: state.contentVersion })
    }
    return row
  }
  const result = (db: Db, id: string, round: number) => db.get<any>('SELECT * FROM round_results WHERE match_id=? AND round=?', id, round)
  const verifySavedResult = (saved: any) => {
    if (saved?.state_digest == null) return
    if (typeof saved.resolved_state_json !== 'string') throw new Error('Persisted round state is missing')
    verifyStateDigest(saved.state_digest, JSON.parse(saved.resolved_state_json))
  }
  const parseState = (row: any): MatchState => JSON.parse(row.state_json)
  const projection = async (db: Db, state: MatchState, cfg: MatchConfig, companyId = state.companies[0]!.id) => {
    const content = loadContent(state.contentVersion)
    const own = state.companies.find(company => company.id === companyId)!
    const signals = cfg.mode === 'PVP' && state.phase === 'SETUP'
      ? state.companies.map(c => ({ companyId: c.id, name: c.name, regionId: null, categoryId: null, observedPrices: [], marketShareBps: null, activeOutletCount: 0 }))
      : state.publicSignals
    const balances = state.ledgerBalances.find(b => b.companyId === own.id)
    const saved = state.phase === 'FINISHED' ? await result(db, state.matchId, state.round) : undefined
    if (saved) verifySavedResult(saved)
    const finalResult = saved ? WeeklyReportSchema.parse(JSON.parse(saved.report_json)).finalResult : undefined
    const tech = techOwnerProjection(state, cfg, content, companyId)
    const research = researchOwnerProjection(state, cfg, content, companyId, tech)
    const sector = sectorOwnerProjection(state, cfg, content, companyId)
    const risk = riskOwnerProjection(state, cfg, content, companyId)
    const channels = state.channelsState?.companies.find(row => row.companyId === companyId)
    const finance = state.financeState?.companies.find(row => row.companyId === companyId)
    const dms = state.dmsState?.companies.find(row => row.companyId === companyId)
    const erp = state.erpState?.companies.find(row => row.companyId === companyId)
    const hrms = state.hrmsState?.companies.find(row => row.companyId === companyId)
    return OwnerMatchStateSchema.parse({
      matchId: state.matchId, contentVersion: state.contentVersion, round: state.round, phase: state.phase,
      phaseDeadline: state.phaseDeadline, version: state.version, company: own,
      ...(cfg.weeks === undefined ? {} : { weeks: cfg.weeks }),
      ...(finalResult === undefined ? {} : { finalResult }),
      ...(tech === undefined ? {} : { tech }),
      ...(research === undefined ? {} : { research }),
      ...(sector === undefined ? {} : { sector }), ...(risk === undefined ? {} : { risk }),
      ...(dms === undefined ? {} : { dms }), ...(erp === undefined ? {} : { erp }), ...(hrms === undefined ? {} : { hrms }),
      ...(channels === undefined ? {} : { channels: {
        companyId: channels.companyId, retailSites: channels.retailSites, onlineChannels: channels.onlineChannels,
        ownedShelfLots: channels.ownedShelfLots, channelMix: channels.channelMix, onlinePrices: channels.onlinePrices,
        onlineOrders: channels.onlineOrders.map(order => ({
          id: order.id, companyId: order.companyId, kind: order.kind, payment: order.payment, status: order.status,
          lines: order.lines, allocations: order.allocations,
          ...(order.transitLots === undefined ? {} : { transitLots: order.transitLots }),
          ...(order.fulfilmentEndDay === undefined ? {} : { fulfilmentEndDay: order.fulfilmentEndDay }),
          placedDay: order.placedDay, dispatchedDay: order.dispatchedDay, deliveredDay: order.deliveredDay,
          refusedDay: order.refusedDay, returnedDay: order.returnedDay,
          grossVnd: order.grossVnd, recognizedRevenueVnd: order.recognizedRevenueVnd, fees: order.fees, settlement: order.settlement,
        })),
      } }),
      ...(finance === undefined ? {} : { finance: {
        companyId: finance.companyId, creditLimits: finance.creditLimits, loans: finance.loans, supplierCredits: finance.supplierCredits,
      } }),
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
    const row = await db.get<any>('SELECT * FROM matches WHERE id=?', id), owner = parseOwner(req.headers.cookie)
    const member = owner && JSON.parse(row?.config_json ?? '{}').mode === 'PVP'
      ? await db.get('SELECT company_id FROM room_seats WHERE match_id=? AND owner_id=?', id, owner) : undefined
    if (!row || !owner || (JSON.parse(row.config_json).mode === 'PVP' ? !member : row.owner_id !== owner)) { bad(reply, 404, 'NOT_FOUND', 'Match not found'); return undefined }
    return get(db, id)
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
      app.log.error({ err: e }, 'resolve failed, retrying the round with only committed rerolls (E12)') // never refund committed rerolls
      out = run(deps.engine.validateCommands(state, state.companies[0]!.id, commands, content, cfg).accepted
        .filter(row => row.command.type === 'REROLL_SHOP'))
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
    const cfg: MatchConfig = JSON.parse(row.config_json), content = loadContent(state.contentVersion)
    const seats = await pvpSeats(db, state, now)
    const inputs = lockedInputs(seats, now, state.phaseDeadline!)
    let commands = deps.engine.roundCommands(state, cfg, content, inputs.humans, new Set(inputs.npcCompanyIds))
    for (const seat of seats) {
      if (!inputs.npcCompanyIds.includes(seat.companyId) || !seat.draft?.some(command => command.type === 'REROLL_SHOP')) continue
      const rerolls = deps.engine.validateCommands(state, seat.companyId, seat.draft, content, cfg).accepted
        .map(row => row.command).filter(command => command.type === 'REROLL_SHOP')
      if (!rerolls.length) continue
      // Takeover may replace ordinary decisions, never an already previewed reroll or its fee.
      const npc = commands.filter(row => row.companyId === seat.companyId && row.command.type !== 'REROLL_SHOP')
      const checked = deps.engine.validateCommands(state, seat.companyId, [...rerolls, ...npc.map(row => row.command)], content, cfg)
      commands = [...commands.filter(row => row.companyId !== seat.companyId), ...checked.accepted]
    }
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
    const cfg: MatchConfig = JSON.parse(row.config_json), content = loadContent(state.contentVersion)
    const picks = new Map<string, { regionId: string; categoryId: string }>()
    for (const seat of seats) if (seat.setup_pick_json) picks.set(seat.company_id, JSON.parse(seat.setup_pick_json))
    const next = deps.engine.startMatch(state, deps.engine.setupPicks(state, cfg, content, picks), content, now + cfg.prepareSeconds * 1000)
    await updateState(db, next)
    await db.run("UPDATE rooms SET status='ACTIVE' WHERE match_id=?", state.matchId)
    return next
  }
  const advanceReport = async (db: Db, state: MatchState, now: number) => {
    const row = await get(db, state.matchId), cfg: MatchConfig = JSON.parse(row.config_json)
    if (state.phase !== 'REPORT' || state.round >= cfg.weeks) return state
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
      return (await finish(db, row, state, loadContent(state.contentVersion), await pveCommands(db, state))).state
    }
    return state
  }

  const setOwner = (reply: any, owner: string) => reply.header('set-cookie', `${cookieName}=${owner}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${production ? '; Secure' : ''}`)
  const matchCount = async (db: Db, owner: string) => (await db.get<{ count: number }>(`SELECT (SELECT COUNT(*) FROM matches WHERE owner_id=?) +
    (SELECT COUNT(*) FROM rooms WHERE host_owner_id=? AND NOT EXISTS (SELECT 1 FROM matches WHERE matches.id=rooms.match_id)) AS count`, owner, owner))!.count
  const makeConfig = (id: string, version: string, mode: MatchConfig['mode'], content: Content, weeks: MatchConfig['weeks'] = 52): MatchConfig => {
    const seed = randomBytes(4).readUInt32BE(), starts = content.scenarioStarts ?? []
    return { matchId: id, seed, contentVersion: version, weeks, prepareSeconds: 30, mode,
      marketModel: DEFAULT_MARKET_MODEL, npcModel: version === 'an-phu-beta' ? DEFAULT_NPC_MODEL : 'utility-v2', events: DEFAULT_EVENTS, capacityRule: 'neutral', priceMath: 'integer', stateRules: 'v2',
      ...(starts.length ? { startWeekOfYear: starts[createRng(seedFor(seed, 'start-week', 0)).nextInt(starts.length)] } : {}) }
  }

  registerAuth(app, { deps, db, bad, purgeExpiredOpportunistically, parseSession, parseOwner, sessionCookieName, production, publicUrl, google, newId, setOwner })
  app.get('/api/health', async () => ({ ok: true }))
  let probe: Promise<unknown> | undefined
  app.get('/api/ready', async (_req, reply) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      // Share a stalled probe so repeated checks cannot exhaust the pool/SQLite queue.
      probe ??= db.get('SELECT 1 AS ok').then(value => { probe = undefined; return value }, error => { probe = undefined; throw error })
      await Promise.race([probe, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Readiness timeout')), 2_000) })])
      return { ok: true }
    } catch {
      app.log.error('Database readiness probe failed')
      return bad(reply, 503, 'NOT_READY', 'Database unavailable')
    } finally { clearTimeout(timer) }
  })
  registerMatches(app, { deps, loadContent, contentDigest, db, creations, MAX_MATCHES_PER_OWNER, Rollback, bad, failed, parseOwner, newId, matchCount, makeConfig, projection, setOwner, owned, get, parseState, companyFor, heartbeat, finalizeSetup, updateState, readPvp, lazyFinish })
  registerRooms(app, { deps, loadContent, contentDigest, db, creations, joinOwners, joinIps, joinGlobal, bad, failed, parseOwner, setOwner, newId, matchCount, MAX_MATCHES_PER_OWNER, Rollback, get, readPvp, heartbeat, makeConfig })
  registerRounds(app, { deps, loadContent, db, bad, failed, Rollback, owned, get, result, verifySavedResult, parseState, projection, updateState, finish, companyFor, pvpSeats, privateReport, finishPvp, heartbeat, advanceReport, readPvp, pveCommands, lazyFinish })
  app.addHook('onClose', async () => { await db.close() })
  registerDev(app, { deps, bad, failed })
  const webDist = deps.webDistPath ?? fileURLToPath(new URL('../../apps/web/dist/', import.meta.url))
  if (existsSync(webDist)) {
    const mime: Record<string, string> = {
      '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
      '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
      '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
    }
    app.setNotFoundHandler(async (req, reply) => {
      const notFound = () => bad(reply, 404, 'NOT_FOUND', 'Route not found')
      let path: string
      try { path = decodeURIComponent(req.url.split('?')[0]!) } catch { return notFound() }
      if (path === '/api' || path.startsWith('/api/') || !['GET', 'HEAD'].includes(req.method)
        || path.includes('\\') || path.includes('\0') || path.split('/').some(part => part.startsWith('.'))) return notFound()
      try {
        const root = await realpath(webDist)
        let file = resolve(root, `.${path}`)
        try {
          if (!(await stat(file)).isFile()) file = resolve(root, 'index.html')
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && (error as NodeJS.ErrnoException).code !== 'ENOTDIR') throw error
          if (extname(path)) return notFound()
          file = resolve(root, 'index.html')
        }
        file = await realpath(file)
        const within = relative(root, file)
        if (within.startsWith('..') || isAbsolute(within)) return notFound()
        reply.header('Cache-Control', 'no-cache').header('X-Content-Type-Options', 'nosniff')
        return reply.type(mime[extname(file)] ?? 'application/octet-stream').send(createReadStream(file))
      } catch (error) {
        if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return notFound()
        throw error
      }
    })
  }
  return app
}
