import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { Writable } from 'node:stream'
import { Pool } from 'pg'
import type { FastifyInstance } from 'fastify'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { buildServer, type ServerDeps } from '../src/app.ts'
import { postgresDb, sqliteDb } from '../src/db.ts'
import { installShutdown } from '../src/main.ts'

const dirs: string[] = []
const apps: FastifyInstance[] = []
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  for (const app of apps.splice(0)) await app.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
function directory() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-deploy-')); dirs.push(dir)
  return dir
}
function build(options: Partial<ServerDeps> = {}) {
  const app = buildServer({ engine, loadContent, dbPath: ':memory:', now: () => 1_800_000_000_000, webDistPath: join(directory(), 'absent'), ...options })
  apps.push(app)
  return app
}

it.each([undefined, '', '   '])('ERROR production refuses missing/blank DATABASE_URL (%s) before SQLite', databaseUrl => {
  const dbPath = join(directory(), 'never-created', 'game.sqlite')
  const env = { ...process.env, NODE_ENV: 'production', TC_PUBLIC_URL: 'https://game.example', TC_DB_PATH: dbPath, DATABASE_URL: databaseUrl }
  if (databaseUrl === undefined) delete env.DATABASE_URL
  const result = spawnSync(process.execPath, ['src/main.ts'], { cwd: process.cwd(), env, encoding: 'utf8', timeout: 10_000 })
  expect(result.error).toBeUndefined()
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain('Production requires DATABASE_URL')
  expect(existsSync(join(dbPath, '..'))).toBe(false)
})

it.each(['env', 'flag'])('ERROR production refuses development tools via %s before SQLite or DB connection', mode => {
  const dbPath = join(directory(), 'never-created', 'game.sqlite')
  const result = spawnSync(process.execPath, ['src/main.ts', ...(mode === 'flag' ? ['--dev-tools'] : [])], {
    cwd: process.cwd(), encoding: 'utf8', timeout: 10_000,
    env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: 'postgres://private:secret@127.0.0.1:1/private', TC_DB_PATH: dbPath,
      TC_DEV_TOOLS: mode === 'env' ? '1' : '', TC_PUBLIC_URL: 'https://game.example' },
  })
  expect(result.error).toBeUndefined()
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain('Production forbids TC_DEV_TOOLS=1 and --dev-tools')
  expect(result.stderr).not.toContain('postgres://')
  expect(existsSync(join(dbPath, '..'))).toBe(false)
})

it('ERROR serves built assets and deep SPA links but not missing assets, traversal or unknown API routes', async () => {
  const dist = directory()
  mkdirSync(join(dist, 'assets'))
  writeFileSync(join(dist, 'index.html'), '<!doctype html><div>SPA fixture</div>')
  writeFileSync(join(dist, 'assets', 'app.js'), 'console.log("fixture")')
  writeFileSync(join(dist, '.env'), 'must not be served')
  const outside = directory()
  writeFileSync(join(outside, 'private.txt'), 'outside-secret')
  symlinkSync(outside, join(dist, 'outside'), process.platform === 'win32' ? 'junction' : 'dir')
  const app = build({ webDistPath: dist })
  for (const url of ['/', '/erp/warehouses?tab=stock']) {
    const response = await app.inject(url)
    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toContain('text/html')
    expect(response.body).toContain('SPA fixture')
    expect(response.headers['cache-control']).toBe('no-cache')
  }
  const script = await app.inject('/assets/app.js')
  expect(script.statusCode).toBe(200)
  expect(script.headers['content-type']).toContain('javascript')
  expect(script.body).toBe('console.log("fixture")')
  const head = await app.inject({ method: 'HEAD', url: '/assets/app.js' })
  expect(head.statusCode).toBe(200)
  expect(head.body).toBe('')
  for (const url of ['/api', '/api/no-such-route', '/api/no-such-route?token=secret', '/%61pi/no-such-route', '/assets/missing.js', '/.env', '/%2e%2e%2fprivate', '/assets%5cprivate', '/outside/private.txt']) {
    const response = await app.inject(url)
    expect(response.statusCode, url).toBe(404)
    expect(response.headers['content-type'], url).toContain('application/json')
    expect(response.body).not.toContain('SPA fixture')
  }
  expect((await app.inject({ method: 'POST', url: '/erp/warehouses' })).statusCode).toBe(404)
  expect((await app.inject('/api/health')).json()).toEqual({ ok: true })
})

it('ERROR leaves frontend routes unavailable without dist (Vite development mode)', async () => {
  const app = build()
  expect((await app.inject('/')).statusCode).toBe(404)
  expect((await app.inject('/erp/warehouses')).statusCode).toBe(404)
  expect((await app.inject('/api/health')).statusCode).toBe(200)
})

it('ERROR private state, rooms, reports, drafts and errors are never cacheable', async () => {
  const app = build()
  const created = await app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
  expect(created.statusCode).toBe(200)
  const cookie = String(created.headers['set-cookie']).split(';')[0]!
  const id = created.json().state.matchId
  for (const url of ['/api/my/matches', `/api/matches/${id}/state`, `/api/matches/${id}/rounds/1/report`, `/api/matches/${id}/rounds/1/draft/preview`]) {
    const response = await app.inject({ url, headers: { cookie } })
    expect(response.headers['cache-control'], url).toBe('private, no-store')
  }
  const room = await app.inject({ method: 'POST', url: '/api/rooms', headers: { cookie }, payload: { contentVersion: 'an-phu-m1', displayName: 'Host' } })
  expect(room.statusCode).toBe(200)
  const view = await app.inject({ url: `/api/rooms/${room.json().room.matchId}`, headers: { cookie } })
  expect(view.statusCode).toBe(200)
  expect(view.headers['cache-control']).toBe('private, no-store')
  const unauthorized = await app.inject(`/api/matches/${id}/state`)
  expect(unauthorized.statusCode).toBe(404)
  expect(unauthorized.headers['cache-control']).toBe('private, no-store')
  expect((await app.inject({ url: `/api/matches/${id}/content`, headers: { cookie } })).headers['cache-control']).toBe('private, max-age=3600')
})

it('ERROR readiness detects a runtime DB failure while liveness stays cheap and readiness recovers', async () => {
  const db = sqliteDb(':memory:')
  const app = build({ db })
  expect((await app.inject('/api/ready')).statusCode).toBe(200)
  const get = vi.spyOn(db, 'get').mockRejectedValue(new Error('postgres://private:secret@db'))
  const response = await app.inject('/api/ready')
  expect(response.statusCode).toBe(503)
  expect(response.body).not.toContain('secret')
  get.mockClear()
  expect((await app.inject('/api/health')).statusCode).toBe(200)
  expect(get).not.toHaveBeenCalled()
  get.mockRestore()
  expect((await app.inject('/api/ready')).statusCode).toBe(200)
})

it('ERROR readiness returns within two seconds and shares an outstanding stalled probe', async () => {
  const db = sqliteDb(':memory:')
  const app = build({ db })
  await app.ready()
  let release!: () => void
  const get = vi.spyOn(db, 'get').mockImplementation(() => new Promise(done => { release = () => done({ ok: 1 }) }))
  const responses = await Promise.all([app.inject('/api/ready'), app.inject('/api/ready')])
  expect(responses.map(response => response.statusCode)).toEqual([503, 503])
  expect(get).toHaveBeenCalledOnce()
  release()
})

it('ERROR production emits a useful error event without credentials, cookies, query tokens or email bodies', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  let output = ''
  const logStream = new Writable({ write(chunk, _encoding, done) { output += chunk.toString(); done() } })
  const app = build({ publicUrl: 'https://game.example', logStream, loadContent: () => {
    throw new Error('postgres://user:db-secret@db/private email-body-secret query-token-secret')
  } })
  const response = await app.inject({ method: 'POST', url: '/api/matches?token=query-token-secret',
    headers: { cookie: '__Host-owner=cookie-secret', authorization: 'Bearer auth-secret' }, payload: { contentVersion: 'an-phu-m1' } })
  expect(response.statusCode).toBe(400)
  app.log.error({ err: new Error('email-body-secret'), cookie: 'cookie-secret', authorization: 'auth-secret',
    databaseUrl: 'db-secret', body: 'email-body-secret', url: '?token=query-token-secret',
    req: { method: 'GET', url: '?token=query-token-secret', headers: { cookie: 'cookie-secret', authorization: 'auth-secret' }, body: 'email-body-secret' },
    res: { statusCode: 500, headers: { 'set-cookie': 'cookie-secret' } },
  }, 'Sanitized operational event')
  expect(output).toContain('INVALID_MATCH')
  expect(output).toContain('Request failed')
  expect(output).toContain('Sanitized operational event')
  expect(JSON.parse(output.trim().split('\n')[0]!).level).toBe(50)
  for (const secret of ['db-secret', 'cookie-secret', 'auth-secret', 'email-body-secret', 'query-token-secret']) expect(output).not.toContain(secret)
})

it('ERROR idle PostgreSQL pool errors are handled with a sanitized log', async () => {
  const on = vi.spyOn(Pool.prototype, 'on')
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const db = postgresDb('postgres://user:db-secret@127.0.0.1:1/private')
  try {
    const index = on.mock.calls.findIndex(([event]) => event === 'error')
    expect(index).toBeGreaterThanOrEqual(0)
    const pool = on.mock.contexts[index] as Pool
    expect(() => pool.emit('error', new Error('postgres://user:db-secret@db email-body-secret'))).not.toThrow()
    expect(log.mock.calls).toEqual([['Database pool connection failed']])
  } finally { await db.close() }
})

it.each(['SIGTERM', 'SIGINT'] as const)('ERROR %s drains once and removes both signal listeners', async signal => {
  const handlers = new Map<string, () => void>()
  vi.spyOn(process, 'on').mockImplementation((event, handler) => { handlers.set(String(event), handler as () => void); return process })
  const off = vi.spyOn(process, 'off')
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
  const app = build()
  const close = vi.spyOn(app, 'close')
  installShutdown(app)
  await app.ready()
  handlers.get(signal)!()
  handlers.get(signal === 'SIGTERM' ? 'SIGINT' : 'SIGTERM')!()
  await close.mock.results[0]!.value
  await Promise.resolve()
  expect(close).toHaveBeenCalledOnce()
  expect(exit).toHaveBeenCalledWith(0)
  expect(off).toHaveBeenCalledWith('SIGTERM', handlers.get('SIGTERM'))
  expect(off).toHaveBeenCalledWith('SIGINT', handlers.get('SIGINT'))
})

it.each(['timeout', 'failure'])('ERROR shutdown exits with failure on %s without logging secrets', async mode => {
  const handlers = new Map<string, () => void>()
  vi.spyOn(process, 'on').mockImplementation((event, handler) => { handlers.set(String(event), handler as () => void); return process })
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
  vi.useFakeTimers()
  const app = { close: vi.fn(() => mode === 'timeout' ? new Promise(() => {}) : Promise.reject(new Error('secret'))),
    addHook: vi.fn(), log: { error: vi.fn() } }
  installShutdown(app as unknown as FastifyInstance)
  handlers.get('SIGTERM')!()
  if (mode === 'timeout') await vi.advanceTimersByTimeAsync(10_000)
  else await Promise.resolve()
  expect(app.close).toHaveBeenCalledOnce()
  expect(exit).toHaveBeenCalledWith(1)
  expect(app.log.error).toHaveBeenCalledWith(mode === 'timeout' ? 'Server shutdown timed out' : 'Server shutdown failed')
})
