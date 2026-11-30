import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { MyMatchesResponseSchema } from '@tc/contracts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-my-matches-')); dirs.push(dir)
  const dbPath = join(dir, 'test.sqlite')
  let now = 1000
  const app = buildServer({ engine, loadContent, dbPath, now: () => now, trustProxy: 1 })
  return { app, dbPath, advance: () => { now += 1000 } }
}
const cookieOf = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0]! : value!).split(';')[0]!
const list = async (app: ReturnType<typeof buildServer>, cookie?: string) => {
  const response = await app.inject({ method: 'GET', url: '/api/my/matches', headers: cookie ? { cookie } : {} })
  expect(response.statusCode).toBe(200)
  return MyMatchesResponseSchema.parse(response.json()).matches
}

it('lists only the owner’s PvE and seated PvP matches including lobbies', async () => {
  const h = harness()
  try {
    const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    const cookie = cookieOf(created.headers['set-cookie'])
    const id = created.json().state.matchId
    await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    h.advance()
    const room = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: 'an-phu-m1', displayName: 'Host' } })
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', headers: { cookie }, payload: { inviteCode: room.json().room.inviteCode, displayName: 'Guest' } })
    expect(joined.statusCode).toBe(200)
    expect(await list(h.app)).toEqual([])
    expect(await list(h.app, cookie)).toEqual([
      { matchId: room.json().room.matchId, mode: 'PVP', phase: 'SETUP', round: 0, roomStatus: 'LOBBY', updatedAt: 2000 },
      { matchId: id, mode: 'STANDARD_PVE', phase: 'SETUP', round: 0, updatedAt: 1000 },
    ])
    h.advance()
    const started = await h.app.inject({ method: 'POST', url: `/api/rooms/${room.json().room.matchId}/start`, headers: { cookie: cookieOf(room.headers['set-cookie']) } })
    expect(started.statusCode).toBe(200)
    expect((await list(h.app, cookie))[0]).toMatchObject({ roomStatus: 'SETUP', updatedAt: 3000 })
    h.advance()
    const pveStarted = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: { regionId: 'industrial', categoryId: 'C07' } })
    expect(pveStarted.statusCode).toBe(200)
    expect((await list(h.app, cookie))[0]).toMatchObject({ matchId: id, phase: 'PREPARE', updatedAt: 4000 })
  } finally { await h.app.close() }
})

it('limits the combined list and puts finished matches last', async () => {
  const h = harness()
  try {
    await h.app.ready()
    const db = new DatabaseSync(h.dbPath)
    const owner = 'a'.repeat(32)
    try {
      const insert = db.prepare('INSERT INTO matches(id,owner_id,config_json,state_json,version,phase,round,deadline,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
      for (let i = 0; i < 21; i++) insert.run(`match${i}`, owner, '{}', '{}', 0, 'SETUP', 0, null, i)
    } finally { db.close() }
    const matches = await list(h.app, `owner=${owner}`)
    expect(matches).toHaveLength(20)
    expect(matches.map(row => row.updatedAt)).toEqual(Array.from({ length: 20 }, (_, i) => 20 - i))
    const db2 = new DatabaseSync(h.dbPath)
    try { db2.prepare('UPDATE matches SET phase=? WHERE id=?').run('FINISHED', 'match20') } finally { db2.close() }
    expect((await list(h.app, `owner=${owner}`)).map(row => row.updatedAt)).toEqual(Array.from({ length: 20 }, (_, i) => 19 - i))
    const db3 = new DatabaseSync(h.dbPath)
    try { db3.prepare('DELETE FROM matches WHERE id=?').run('match0') } finally { db3.close() }
    expect((await list(h.app, `owner=${owner}`)).at(-1)).toMatchObject({ matchId: 'match20', phase: 'FINISHED' })
  } finally { await h.app.close() }
})

it('keys join limits on the forwarded client address when trusting one proxy', async () => {
  const h = harness()
  try {
    for (let i = 0; i <= 20; i++) {
      const response = await h.app.inject({ method: 'POST', url: '/api/rooms/join', headers: { 'x-forwarded-for': '203.0.113.1', cookie: `owner=${i.toString(16).padStart(32, '0')}` }, payload: { inviteCode: 'AAAAAAAA', displayName: 'Guest' } })
      expect(response.statusCode).toBe(i < 20 ? 404 : 429)
    }
    const other = await h.app.inject({ method: 'POST', url: '/api/rooms/join', headers: { 'x-forwarded-for': '203.0.113.2', cookie: `owner=${'f'.repeat(32)}` }, payload: { inviteCode: 'AAAAAAAA', displayName: 'Guest' } })
    expect(other.statusCode).toBe(404)
  } finally { await h.app.close() }
})
