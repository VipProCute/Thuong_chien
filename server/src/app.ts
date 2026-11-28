import Fastify, { type FastifyInstance } from 'fastify'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import {
  CreateMatchRequestSchema, CreateMatchResponseSchema, GetReportResponseSchema, GetStateResponseSchema,
  MatchParamsSchema, NextWeekQuerySchema, NextWeekResponseSchema, OwnerMatchStateSchema, PutDraftRequestSchema, PutDraftResponseSchema,
  ReadyRequestSchema, ReadyResponseSchema, RoundParamsSchema, StartMatchRequestSchema,
  StartMatchResponseSchema, WeeklyReportSchema, PlanRequestSchema, PlanResultSchema,
} from '@tc/contracts'
import type { Command, Company, Content, MatchConfig, MatchState, PlanRequest, PlanResult, RoundResult, ValidatedCommand, WeeklyReport } from '@tc/contracts'
import type { ResolveWeek, ValidateCommands } from '@tc/contracts'
import { createRng, seedFor, eventSchedule, newsFor, type roundCommands, type setupPicks } from '@tc/sim-core'
import { publicContent } from '@tc/content'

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
const parseOwner = (header: unknown) => typeof header === 'string' ? /(?:^|;\s*)owner=([A-Za-z0-9_-]+)/.exec(header)?.[1] : undefined

export function buildServer(deps: ServerDeps): FastifyInstance {
  const app = Fastify()
  const db = new DatabaseSync(deps.dbPath)
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, config_json TEXT NOT NULL, state_json TEXT NOT NULL, version INTEGER NOT NULL, phase TEXT NOT NULL, round INTEGER NOT NULL, deadline INTEGER);
    CREATE TABLE IF NOT EXISTS drafts(match_id TEXT NOT NULL, round INTEGER NOT NULL, company_id TEXT NOT NULL, draft_json TEXT NOT NULL, idempotency_key TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(match_id,round,company_id));
    CREATE TABLE IF NOT EXISTS round_results(match_id TEXT NOT NULL, round INTEGER NOT NULL, report_json TEXT NOT NULL, state_hash TEXT NOT NULL, UNIQUE(match_id,round));
    CREATE TABLE IF NOT EXISTS ledger_entries(match_id TEXT NOT NULL, tx_id TEXT NOT NULL, round INTEGER NOT NULL, company_id TEXT NOT NULL, entry_json TEXT NOT NULL, PRIMARY KEY(match_id,tx_id));`)
  const resultColumns = new Set((db.prepare('PRAGMA table_info(round_results)').all() as { name: string }[]).map(column => column.name))
  if (!resultColumns.has('commands_json')) db.exec('ALTER TABLE round_results ADD COLUMN commands_json TEXT')
  if (!resultColumns.has('prepare_state_json')) db.exec('ALTER TABLE round_results ADD COLUMN prepare_state_json TEXT')
  const get = (id: string) => db.prepare('SELECT * FROM matches WHERE id=?').get(id) as any
  const result = (id: string, round: number) => db.prepare('SELECT * FROM round_results WHERE match_id=? AND round=?').get(id, round) as any
  const parseState = (row: any): MatchState => JSON.parse(row.state_json)
  const projection = (state: MatchState, cfg: MatchConfig) => {
    const content = deps.loadContent(state.contentVersion)
    const own = state.companies[0]!
    const balances = state.ledgerBalances.find(b => b.companyId === own.id)
    return OwnerMatchStateSchema.parse({
      matchId: state.matchId, contentVersion: state.contentVersion, round: state.round, phase: state.phase,
      phaseDeadline: state.phaseDeadline, version: state.version, company: own,
      ...(cfg.startWeekOfYear === undefined ? {} : { startWeekOfYear: cfg.startWeekOfYear }),
      marketNews: state.round === 0 ? [] : newsFor(cfg, content, eventSchedule(cfg, content), state.round).slice(0, 8),
      competitors: state.publicSignals.filter(s => s.companyId !== own.id).slice(0, 3),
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

  app.post('/api/matches', async (req, reply) => {
    const parsed = CreateMatchRequestSchema.safeParse(req.body)
    if (!parsed.success) return bad(reply, 400, 'BAD_REQUEST', parsed.error.message)
    try {
      const owner = parseOwner(req.headers.cookie) ?? newId()
      const count = db.prepare('SELECT COUNT(*) AS count FROM matches WHERE owner_id=?').get(owner) as { count: number }
      if (count.count >= MAX_MATCHES_PER_OWNER) return bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached')
      const content = deps.loadContent(parsed.data.contentVersion), id = newId()
      const seed = randomBytes(4).readUInt32BE()
      const starts = content.scenarioStarts ?? []
      const config: MatchConfig = {
        matchId: id, seed, contentVersion: parsed.data.contentVersion, weeks: 12, prepareSeconds: 30,
        mode: parsed.data.mode, marketModel: DEFAULT_MARKET_MODEL, npcModel: DEFAULT_NPC_MODEL, events: DEFAULT_EVENTS,
        ...(starts.length ? { startWeekOfYear: starts[createRng(seedFor(seed, 'start-week', 0)).nextInt(starts.length)] } : {}),
      }
      const state = deps.engine.createInitialState(config, content, [
        { id: 'player', name: 'Doanh nghiệp của bạn', profile: 'PLAYER' },
        { id: 'npc_cost', name: 'Nhà bán giá tốt', profile: 'COST_LEADER' },
        { id: 'npc_coverage', name: 'Nhà phân phối phủ rộng', profile: 'COVERAGE_BUILDER' },
        { id: 'npc_digital', name: 'Nhà vận hành tối ưu', profile: 'DIGITAL_OPTIMIZER' },
      ])
      const response = CreateMatchResponseSchema.parse({ state: projection(state, config), content: publicContent(content) })
      db.prepare('INSERT INTO matches VALUES(?,?,?,?,?,?,?,?)').run(id, owner, JSON.stringify(config), JSON.stringify(state), state.version, state.phase, state.round, state.phaseDeadline)
      reply.header('set-cookie', `owner=${owner}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`)
      return response
    } catch (e) { return failed(app, reply, 400, 'INVALID_MATCH', 'Could not create the match', e) }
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
    const row = owned(req, reply, p.data.id); if (!row) return
    try { const state = lazyFinish(row); return GetStateResponseSchema.parse({ state: projection(state, JSON.parse(row.config_json)) }) } catch (e) { return failed(app, reply, 500, 'RESOLVE_FAILED', 'Could not resolve the week', e) }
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
