import type { FastifyInstance } from 'fastify'
import {
  GetReportResponseSchema, GetStateResponseSchema, MatchParamsSchema, NextWeekQuerySchema, NextWeekResponseSchema,
  PutDraftRequestSchema, PutDraftResponseSchema, ReadyRequestSchema, ReadyResponseSchema,
  ReportAckRequestSchema, RoundParamsSchema, TechCommandSchema,
} from '@tc/contracts'
import type { Command, Content, MatchConfig, MatchState, OwnerMatchState, WeeklyReport } from '@tc/contracts'
import type { ServerDeps } from '../app.ts'
import type { Db } from '../db.ts'
import { shouldResolve, type SeatState } from '../pvp-barrier.ts'
import { stableJson } from '../state-digest.ts'
import { previewSectorDraft, previewTechDraft, sectorOwnerProjection, techOwnerProjection } from '../tech.ts'

function keepsRerolls(previous: Command[], proposed: Command[]): boolean {
  const committed = previous.filter(command => command.type === 'REROLL_SHOP').length
  const tech = proposed.filter(command => TechCommandSchema.safeParse(command).success)
  const rerolls = tech.filter(command => command.type === 'REROLL_SHOP').length
  // Purchases and focus changes before a reroll would let undo change its seeded generation.
  return rerolls >= committed && tech.slice(0, rerolls).every(command => command.type === 'REROLL_SHOP')
}

const rerollMessage = 'Lượt đổi cửa hàng đã chốt; phải giữ nguyên trước các lệnh công nghệ khác và không được hoàn phí.'

export function registerRounds(app: FastifyInstance, ctx: {
  deps: ServerDeps
  loadContent: ServerDeps['loadContent']
  db: Db
  bad: (reply: any, status: number, code: string, message: string) => any
  failed: (app: FastifyInstance, reply: any, status: number, code: string, message: string, err: unknown) => any
  Rollback: new (respond: () => unknown) => { respond: () => unknown }
  owned: (req: any, reply: any, id: string) => Promise<any>
  get: (db: Db, id: string) => Promise<any>
  result: (db: Db, id: string, round: number) => Promise<any>
  verifySavedResult: (saved: any) => void
  parseState: (row: any) => MatchState
  projection: (db: Db, state: MatchState, cfg: MatchConfig, companyId?: string) => Promise<OwnerMatchState>
  updateState: (db: Db, state: MatchState) => Promise<void>
  finish: (db: Db, row: any, state: MatchState, content: Content, commands: Command[]) => Promise<{ state: MatchState; report: WeeklyReport }>
  companyFor: (db: Db, req: any, id: string) => Promise<string>
  pvpSeats: (db: Db, state: MatchState, now: number) => Promise<SeatState[]>
  privateReport: (db: Db, id: string, round: number, companyId: string) => Promise<WeeklyReport | null>
  finishPvp: (db: Db, row: any, state: MatchState, now: number) => Promise<MatchState>
  heartbeat: (db: Db, id: string, companyId: string, now: number) => Promise<void>
  advanceReport: (db: Db, state: MatchState, now: number) => Promise<MatchState>
  readPvp: (db: Db, row: any, companyId: string, now: number) => Promise<MatchState>
  pveCommands: (db: Db, state: MatchState) => Promise<Command[]>
  lazyFinish: (db: Db, row: any) => Promise<MatchState>
}) {
  const { deps, loadContent, db, bad, failed, Rollback, owned, get, result, verifySavedResult, parseState, projection,
    updateState, finish, companyFor, pvpSeats, privateReport, finishPvp, heartbeat, advanceReport,
    readPvp, pveCommands, lazyFinish } = ctx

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
          const finalized = await finish(t, row, state, loadContent(state.contentVersion), await pveCommands(t, state))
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
        if (state.phase !== 'REPORT' || state.round >= (JSON.parse(row.config_json) as MatchConfig).weeks) throw new Rollback(() => bad(reply, 409, 'WRONG_PHASE', 'Match is not ready to start another week'))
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
  // Owner draft overlays only: no upkeep, next shop, NPC decisions or simulation days run in a preview.
  app.get('/api/matches/:id/rounds/:n/draft/preview', async (req, reply) => {
    const p = RoundParamsSchema.safeParse(req.params)
    if (!p.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid params')
    const row = await owned(req, reply, p.data.id); if (!row) return
    reply.header('Cache-Control', 'no-store')
    try {
      const respond = await db.tx(async t => {
        const current = await get(t, p.data.id), cfg: MatchConfig = JSON.parse(current.config_json)
        const companyId = cfg.mode === 'PVP' ? await companyFor(t, req, p.data.id) : parseState(current).companies[0]!.id
        const state = cfg.mode === 'PVP' ? await readPvp(t, current, companyId, deps.now()) : await lazyFinish(t, current)
        if (state.phase !== 'PREPARE' || state.round !== p.data.n) return () => bad(reply, 409, 'WRONG_PHASE', 'Draft is not for the current prepare round')
        const saved = await t.get<{ draft_json: string }>('SELECT draft_json FROM drafts WHERE match_id=? AND round=? AND company_id=?', p.data.id, p.data.n, companyId)
        const commands = saved ? PutDraftRequestSchema.parse(JSON.parse(saved.draft_json).draft).commands : []
        const content = loadContent(state.contentVersion)
        const checked = deps.engine.validateCommands(state, companyId, commands, content, cfg)
        const preview = previewSectorDraft(previewTechDraft(state, cfg, content, companyId, checked.accepted), cfg, content, companyId, checked.accepted)
        // A draft equipment change must not unlock private history before it is committed.
        const owner = await projection(t, state, cfg, companyId)
        const response = GetStateResponseSchema.parse({ state: { ...owner,
          company: preview.companies.find(company => company.id === companyId),
          tech: techOwnerProjection(preview, cfg, content, companyId),
          ...(owner.sector === undefined ? {} : { sector: sectorOwnerProjection(preview, cfg, content, companyId) }),
        } })
        return () => response
      })
      return respond()
    } catch (e) { return failed(app, reply, 500, 'PREVIEW_FAILED', 'Could not preview the draft', e) }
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
          const committed: Command[] = prev ? JSON.parse(prev.draft_json).response.accepted : []
          if (!keepsRerolls(committed, b.data.commands)) throw new Rollback(() => bad(reply, 409, 'REROLL_COMMITTED', rerollMessage))
          const checked = deps.engine.validateCommands(state, companyId, b.data.commands, loadContent(state.contentVersion), JSON.parse(currentRow.config_json))
          if (!keepsRerolls(committed, checked.accepted.map(row => row.command))) throw new Rollback(() => bad(reply, 409, 'REROLL_COMMITTED', rerollMessage))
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
        const committed: Command[] = prev ? JSON.parse(prev.draft_json).response.accepted : []
        if (!keepsRerolls(committed, b.data.commands)) return () => bad(reply, 409, 'REROLL_COMMITTED', rerollMessage)
        const checked = deps.engine.validateCommands(state, companyId, b.data.commands, loadContent(state.contentVersion), JSON.parse(currentRow.config_json))
        if (!keepsRerolls(committed, checked.accepted.map(row => row.command))) return () => bad(reply, 409, 'REROLL_COMMITTED', rerollMessage)
        const response = PutDraftResponseSchema.parse({ draft: b.data, version: state.version + 1, accepted: checked.accepted.map(c => c.command), rejected: checked.rejected })
        const next = { ...state, version: state.version + 1 }
        await t.run('INSERT INTO drafts VALUES(?,?,?,?,?,?) ON CONFLICT(match_id,round,company_id) DO UPDATE SET draft_json=excluded.draft_json,idempotency_key=excluded.idempotency_key,version=excluded.version', p.data.id, p.data.n, companyId, JSON.stringify({ draft: b.data, response }), b.data.idempotencyKey, next.version)
        await updateState(t, next)
        return () => response
      })
      return respond()
    } catch (e) { return failed(app, reply, 500, 'WRITE_FAILED', 'Could not save the draft', e) }
  })
}
