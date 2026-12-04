import type { FastifyInstance } from 'fastify'
import { CreateRoomRequestSchema, JoinRoomRequestSchema, MatchParamsSchema } from '@tc/contracts'
import type { Company, Content, MatchConfig, MatchState } from '@tc/contracts'
import type { ServerDeps } from '../app.ts'
import type { Db } from '../db.ts'
import type { createLimiter } from '../limits.ts'
import { inviteCode, inviteHash, roomView } from '../rooms.ts'

export function registerRooms(app: FastifyInstance, ctx: {
  deps: ServerDeps
  loadContent: ServerDeps['loadContent']
  contentDigest: (id: string) => string
  db: Db
  creations: ReturnType<typeof createLimiter>
  joinOwners: ReturnType<typeof createLimiter>
  joinIps: ReturnType<typeof createLimiter>
  joinGlobal: ReturnType<typeof createLimiter>
  bad: (reply: any, status: number, code: string, message: string) => any
  failed: (app: FastifyInstance, reply: any, status: number, code: string, message: string, err: unknown) => any
  parseOwner: (header: unknown) => string | undefined
  setOwner: (reply: any, owner: string) => any
  newId: () => string
  matchCount: (db: Db, owner: string) => Promise<number>
  MAX_MATCHES_PER_OWNER: number
  Rollback: new (respond: () => unknown) => { respond: () => unknown }
  get: (db: Db, id: string) => Promise<any>
  readPvp: (db: Db, row: any, companyId: string, now: number) => Promise<MatchState>
  heartbeat: (db: Db, id: string, companyId: string, now: number) => Promise<void>
  makeConfig: (id: string, version: string, mode: MatchConfig['mode'], content: Content, weeks?: MatchConfig['weeks']) => MatchConfig
}) {
  const { deps, loadContent, contentDigest, db, creations, joinOwners, joinIps, joinGlobal, bad, failed, parseOwner, setOwner, newId, matchCount, MAX_MATCHES_PER_OWNER, Rollback, get, readPvp, heartbeat, makeConfig } = ctx

  app.post('/api/rooms', async (req, reply) => {
    const body = CreateRoomRequestSchema.extend({ contentVersion: CreateRoomRequestSchema.shape.contentVersion.default('an-phu-beta') }).safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'BAD_REQUEST', 'Invalid body')
    if (!creations.hit(req.ip, deps.now())) return bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached')
    const owner = parseOwner(req.headers.cookie) ?? newId()
    try {
      loadContent(body.data.contentVersion)
      const response = await db.tx(async t => {
        if (await matchCount(t, owner) >= MAX_MATCHES_PER_OWNER) throw new Rollback(() => bad(reply, 429, 'MATCH_LIMIT', 'Match limit reached'))
        const id = newId(), now = deps.now()
        let code = inviteCode()
        while (await t.get('SELECT 1 FROM rooms WHERE invite_hash=?', inviteHash(code))) code = inviteCode()
        // shortcut: invite code stored plain for the host view, hash-only once auth lands
        await t.run('INSERT INTO rooms(match_id,host_owner_id,invite_hash,host_invite,status,content_version,created_at,weeks) VALUES(?,?,?,?,?,?,?,?)', id, owner, inviteHash(code), code, 'LOBBY', body.data.contentVersion, now, body.data.weeks ?? 52)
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
        await get(t, p.data.id)
        if (room.status === 'SETUP') return roomView(t, p.data.id, owner, deps.now())
        if (room.status !== 'LOBBY') throw new Rollback(() => bad(reply, 409, 'ROOM_CLOSED', 'Room is closed'))
        const seats = await t.all<any>('SELECT * FROM room_seats WHERE match_id=? ORDER BY company_id', p.data.id)
        const content = loadContent(room.content_version), config = makeConfig(p.data.id, room.content_version, 'PVP', content, room.weeks ?? 12)
        const players: Pick<Company, 'id' | 'name' | 'profile'>[] = seats.map(seat => ({ id: seat.company_id, name: seat.display_name, profile: 'PLAYER' }))
        const profiles = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'] as const
        const names = ['Nhà bán giá tốt', 'Nhà phân phối phủ rộng', 'Nhà vận hành tối ưu']
        for (let i = 0; players.length < 8; i++) players.push({ id: `npc_${i + 1}`, name: `${names[i % 3]} ${i + 1}`, profile: profiles[i % 3]! })
        const state = deps.engine.createInitialState(config, content, players)
        await t.run('INSERT INTO matches(id,owner_id,config_json,state_json,version,phase,round,deadline,updated_at,content_digest) VALUES(?,?,?,?,?,?,?,?,?,?)', p.data.id, owner, JSON.stringify(config), JSON.stringify(state), state.version, state.phase, state.round, state.phaseDeadline, deps.now(), contentDigest(state.contentVersion))
        await t.run("UPDATE rooms SET status='SETUP' WHERE match_id=?", p.data.id)
        return roomView(t, p.data.id, owner, deps.now())
      })
    } catch (e) { if (e instanceof Rollback) return e.respond(); return failed(app, reply, 500, 'START_FAILED', 'Could not start the room', e) }
  })
}
