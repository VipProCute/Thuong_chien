import { afterEach, describe, expect, it, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { Writable } from 'node:stream'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { AuthGoogleStartResponseSchema, MeResponseSchema } from '@tc/contracts'
import { buildServer, type ServerDeps } from '../src/app.ts'
import { FLOW_TTL_MS } from '../src/auth.ts'
import { sqliteDb } from '../src/db.ts'

const apps: ReturnType<typeof buildServer>[] = []
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})
function harness(options: Partial<ServerDeps> = {}) {
  let now = 1_800_000_000_000, nonce = ''
  const db = sqliteDb(':memory:')
  const claims: Record<string, unknown> = { iss: 'https://accounts.google.com', aud: 'client', sub: 'google-123', email: ' Player@Example.COM ', email_verified: true }
  const googleToken = vi.fn(async (_form: URLSearchParams): Promise<unknown> => ({
    id_token: `header.${Buffer.from(JSON.stringify({ exp: now / 1000 + 100, iat: now / 1000, nonce, ...claims })).toString('base64url')}.signature`,
  }))
  const app = buildServer({ engine, loadContent, dbPath: ':memory:', db, now: () => now,
    googleClientId: 'client', googleClientSecret: 'secret', googleToken, ...options })
  apps.push(app)
  return { app, db, claims, googleToken, advance: (ms: number) => { now += ms }, setNonce: (value: string) => { nonce = value } }
}
type Harness = ReturnType<typeof harness>
function cookies(header: string | string[] | undefined) {
  return header === undefined ? [] : Array.isArray(header) ? header : [header]
}
function cookiePair(header: string | string[] | undefined, name: string) {
  const cookie = cookies(header).find(value => value.startsWith(`${name}=`))
  expect(cookie).toBeDefined()
  return cookie!.split(';')[0]!
}
async function start(h: Harness) {
  const response = await h.app.inject({ method: 'POST', url: '/api/auth/google', payload: {}, headers: { host: 'attacker.example' } })
  expect(response.statusCode).toBe(200)
  const url = new URL(AuthGoogleStartResponseSchema.parse(response.json()).url)
  h.setNonce(url.searchParams.get('nonce')!)
  const prefix = process.env.NODE_ENV === 'production' ? '__Host-' : ''
  const cookie = cookiePair(response.headers['set-cookie'], prefix + 'google_flow')
  const header = cookies(response.headers['set-cookie'])[0]!
  expect(header).toContain('HttpOnly; SameSite=Lax; Path=/; Max-Age=600')
  return { cookie, state: url.searchParams.get('state')!, url }
}
function callback(h: Harness, flow: { cookie: string; state: string }, owner = '') {
  return h.app.inject({ url: `/api/auth/google/callback?state=${flow.state}&code=private-code`, headers: { cookie: `${flow.cookie}; ${owner}` } })
}
async function expectFailed(h: Harness, response: Awaited<ReturnType<typeof callback>>) {
  expect(response.statusCode).toBe(303)
  expect(response.headers.location).toBe('/?signin=1&auth=error')
  expect(cookies(response.headers['set-cookie'])).toHaveLength(1)
  expect(cookies(response.headers['set-cookie'])[0]).toContain('Max-Age=0')
  expect(await h.db.all('SELECT * FROM accounts')).toEqual([])
  expect(await h.db.all('SELECT * FROM sessions')).toEqual([])
}

describe('Google OIDC auth routes', () => {
  it('ERROR happy path creates account/session, adopts owner and sends PKCE verifier only to token endpoint', async () => {
    const h = harness()
    const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    const owner = cookiePair(created.headers['set-cookie'], 'owner')
    const flow = await start(h), result = await callback(h, flow, owner)
    expect(result.statusCode).toBe(303)
    expect(result.headers.location).toBe('/?auth=ok')
    expect(cookiePair(result.headers['set-cookie'], 'owner')).toBe(owner)
    expect(cookiePair(result.headers['set-cookie'], 'google_flow')).toBe('google_flow=')
    const session = cookiePair(result.headers['set-cookie'], 'session')
    expect(MeResponseSchema.parse((await h.app.inject({ url: '/api/auth/me', headers: { cookie: session } })).json())).toEqual({ account: { email: 'player@example.com' } })
    expect(await h.db.all('SELECT email,google_sub,owner_id FROM accounts')).toEqual([{ email: 'player@example.com', google_sub: 'google-123', owner_id: owner.split('=')[1] }])
    const form = h.googleToken.mock.calls[0]![0]
    expect(Object.fromEntries(form)).toMatchObject({ code: 'private-code', client_id: 'client', client_secret: 'secret', redirect_uri: 'http://localhost:5173/api/auth/google/callback', grant_type: 'authorization_code' })
    expect(form.get('code_verifier')).toMatch(/^[\w-]{43}$/)
    expect(flow.url.searchParams.has('code_verifier')).toBe(false)
    expect((await callback(h, { ...flow, cookie: '' })).headers.location).toBe('/?signin=1&auth=error')
  })

  it('ERROR legacy email account links without duplication; later login reuses sub and original owner', async () => {
    const h = harness(); await h.app.ready()
    const owner = 'a'.repeat(32)
    await h.db.run('INSERT INTO accounts(id,email,created_at,owner_id) VALUES (?, ?, ?, ?)', 'legacy', 'player@example.com', 0, owner)
    const first = await callback(h, await start(h))
    expect(cookiePair(first.headers['set-cookie'], 'owner')).toBe(`owner=${owner}`)
    h.claims.email = 'renamed@example.com'
    const second = await callback(h, await start(h), `owner=${'b'.repeat(32)}`)
    expect(cookiePair(second.headers['set-cookie'], 'owner')).toBe(`owner=${owner}`)
    expect(await h.db.all('SELECT id,email,google_sub FROM accounts')).toEqual([{ id: 'legacy', email: 'renamed@example.com', google_sub: 'google-123' }])
    expect(await h.db.all('SELECT * FROM sessions')).toHaveLength(2)
  })

  it.each(['state', 'cookie', 'tamper', 'expired-flow', 'code', 'provider-error'])('ERROR rejects %s before token exchange', async kind => {
    const h = harness(), flow = await start(h)
    if (kind === 'state') flow.state = 'wrong'
    if (kind === 'cookie') flow.cookie = ''
    if (kind === 'tamper') flow.cookie += 'a'
    if (kind === 'expired-flow') h.advance(FLOW_TTL_MS)
    const response = kind === 'code' || kind === 'provider-error'
      ? await h.app.inject({ url: `/api/auth/google/callback?state=${flow.state}${kind === 'provider-error' ? '&error=access_denied' : ''}`, headers: { cookie: flow.cookie } })
      : await callback(h, flow)
    await expectFailed(h, response)
    expect(h.googleToken).not.toHaveBeenCalled()
  })

  it.each([
    ['aud', 'wrong'], ['nonce', 'wrong'], ['exp', 1], ['email_verified', false], ['email', 42], ['iss', 'wrong'],
    ['azp', 'wrong'], ['iat', 9_999_999_999], ['sub', ''],
  ])('ERROR rejects invalid ID-token claim %s without creating anything', async (key, value) => {
    const h = harness(), flow = await start(h)
    h.claims[key as string] = value
    await expectFailed(h, await callback(h, flow))
  })

  it('ERROR rejects network/token failures and rolls back account creation if session persistence fails', async () => {
    const h = harness(), flow = await start(h)
    h.googleToken.mockRejectedValueOnce(new Error('private-code private-token'))
    await expectFailed(h, await callback(h, flow))
    h.googleToken.mockResolvedValueOnce({ id_token: 'broken' })
    await expectFailed(h, await callback(h, await start(h)))
    await h.db.exec("CREATE TRIGGER reject_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'private database failure'); END;")
    await expectFailed(h, await callback(h, await start(h)))
  })

  it('ERROR failed linking rolls back existing email account changes and does not steal linked emails', async () => {
    const h = harness(); await h.app.ready()
    await h.db.run("INSERT INTO accounts(id,email,created_at) VALUES ('legacy','player@example.com',0)")
    await h.db.exec("CREATE TRIGGER reject_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'failure'); END;")
    expect((await callback(h, await start(h))).headers.location).toBe('/?signin=1&auth=error')
    expect(await h.db.all('SELECT id,google_sub,owner_id FROM accounts')).toEqual([{ id: 'legacy', google_sub: null, owner_id: null }])
    await h.db.exec('DROP TRIGGER reject_session')
    await callback(h, await start(h))
    h.claims.sub = 'another-google-sub'
    expect((await callback(h, await start(h))).headers.location).toBe('/?signin=1&auth=error')
    expect(await h.db.all('SELECT id FROM accounts')).toEqual([{ id: 'legacy' }])
    expect(await h.db.all('SELECT * FROM sessions')).toHaveLength(1)
  })

  it('ERROR another account cannot adopt an already claimed owner', async () => {
    const h = harness(), owner = `owner=${'a'.repeat(32)}`
    await callback(h, await start(h), owner)
    h.claims.sub = 'second-sub'; h.claims.email = 'second@example.com'
    const result = await callback(h, await start(h), owner)
    expect(result.statusCode).toBe(303)
    expect(cookiePair(result.headers['set-cookie'], 'owner')).not.toBe(owner)
  })

  it('ERROR logout revokes sessions without revoking independent owner access; logout-all revokes every session', async () => {
    const h = harness()
    const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    const owner = cookiePair(created.headers['set-cookie'], 'owner'), stateUrl = `/api/matches/${created.json().state.matchId}/state`
    const session1 = cookiePair((await callback(h, await start(h), owner)).headers['set-cookie'], 'session')
    const session2 = cookiePair((await callback(h, await start(h))).headers['set-cookie'], 'session')
    expect((await h.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: session1 } })).statusCode).toBe(204)
    expect((await h.app.inject({ url: '/api/auth/me', headers: { cookie: session1 } })).statusCode).toBe(401)
    expect((await h.app.inject({ url: stateUrl, headers: { cookie: owner } })).statusCode).toBe(200)
    expect((await h.app.inject({ method: 'POST', url: '/api/auth/logout-all', headers: { cookie: session2 } })).statusCode).toBe(204)
    expect((await h.app.inject({ url: '/api/auth/me', headers: { cookie: session2 } })).statusCode).toBe(401)
    expect(await h.db.all('SELECT * FROM sessions')).toEqual([])
    expect((await h.app.inject({ url: stateUrl, headers: { cookie: owner } })).statusCode).toBe(200)
    expect((await h.app.inject({ method: 'POST', url: '/api/auth/logout-all' })).statusCode).toBe(204)
  })

  it('ERROR origin checks use full trusted origins and start accepts only empty JSON', async () => {
    const h = harness({ publicUrl: 'https://game.example', allowedOrigins: ['https://game.example:8443'] })
    for (const origin of ['http://game.example', 'https://game.example:444', 'https://evil.example']) {
      for (const url of ['/api/auth/google', '/api/auth/logout', '/api/auth/logout-all']) {
        const result = await h.app.inject({ method: 'POST', url, payload: {}, headers: { origin } })
        expect(result.statusCode).toBe(403)
        expect(result.json().error.code).toBe('BAD_ORIGIN')
      }
    }
    for (const payload of [{ email: 'player@example.com' }, [], null]) expect((await h.app.inject({ method: 'POST', url: '/api/auth/google', headers: { 'content-type': 'application/json' }, payload: JSON.stringify(payload) })).statusCode).toBe(400)
    expect((await h.app.inject({ method: 'POST', url: '/api/auth/google', payload: {}, headers: { origin: 'https://game.example:8443' } })).statusCode).toBe(200)
  })

  it('ERROR disabled credentials warn once, return 503, and leave anonymous play available', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const h = harness({ googleClientId: undefined, googleClientSecret: undefined })
    for (let n = 0; n < 2; n++) {
      const response = await h.app.inject({ method: 'POST', url: '/api/auth/google', payload: {} })
      expect(response.statusCode).toBe(503)
      expect(response.json().error.code).toBe('LOGIN_UNAVAILABLE')
    }
    expect(warn).toHaveBeenCalledOnce()
    expect((await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })).statusCode).toBe(200)
    await expectFailed(h, await h.app.inject('/api/auth/google/callback?code=private-code&state=s'))
  })

  it('ERROR production fixes callback origin, secures cookies, and logs only fixed callback failure text', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    let logs = ''
    const logStream = new Writable({ write(chunk, _encoding, done) { logs += chunk.toString(); done() } })
    const h = harness({ publicUrl: 'https://game.example', logStream })
    const flow = await start(h)
    expect(flow.url.searchParams.get('redirect_uri')).toBe('https://game.example/api/auth/google/callback')
    const result = await callback(h, flow)
    expect(result.headers.location).toBe('/?auth=ok')
    cookiePair(result.headers['set-cookie'], '__Host-owner')
    cookiePair(result.headers['set-cookie'], '__Host-session')
    for (const cookie of cookies(result.headers['set-cookie'])) { expect(cookie).toContain('; Secure'); expect(cookie).not.toMatch(/;\s*Domain=/i) }
    h.googleToken.mockRejectedValueOnce(new Error('private-code private-token'))
    await callback(h, await start(h))
    expect(logs).toContain('Google sign-in failed')
    expect(logs).not.toContain('private-code')
    expect(logs).not.toContain('private-token')
  })

  it('ERROR auth responses carry no-store/no-referrer and removed magic-link routes are unavailable', async () => {
    const h = harness()
    const responses = [
      await h.app.inject({ method: 'POST', url: '/api/auth/google', payload: {} }),
      await h.app.inject({ method: 'POST', url: '/api/auth/google', headers: { 'content-type': 'application/json' }, payload: '{' }),
      await h.app.inject('/api/auth/google/callback'), await h.app.inject('/api/auth/me'),
      await h.app.inject({ method: 'POST', url: '/api/auth/logout' }),
    ]
    for (const response of responses) { expect(response.headers['referrer-policy']).toBe('no-referrer'); expect(response.headers['cache-control']).toBe('no-store') }
    for (const url of ['/api/auth/request', '/api/auth/verify', '/api/auth/inspect', '/api/auth/confirm']) {
      expect((await h.app.inject({ method: 'POST', url, payload: {} })).statusCode).toBe(404)
      expect((await h.app.inject(url)).statusCode).toBe(404)
    }
  })

  it.each([
    { GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: '', TC_PUBLIC_URL: 'https://game.example' },
    { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: 'secret', TC_PUBLIC_URL: 'https://game.example' },
    { GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', TC_PUBLIC_URL: '' },
    { GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', TC_PUBLIC_URL: 'http://game.example' },
  ])('ERROR partial Google configuration fails production startup clearly', env => {
    const result = spawnSync(process.execPath, ['src/main.ts'], {
      cwd: process.cwd(), encoding: 'utf8', timeout: 10_000,
      env: { ...process.env, NODE_ENV: 'production', TC_DB_PATH: ':memory:', DATABASE_URL: 'postgres://unused:unused@127.0.0.1:1/unused', PORT: '0', ...env },
    })
    expect(result.status).not.toBe(0)
    expect(result.error).toBeUndefined()
    expect(result.stderr + result.stdout).toMatch(/TC_PUBLIC_URL.*Google sign-in configuration.*GOOGLE_CLIENT_ID.*GOOGLE_CLIENT_SECRET/)
  })
})
