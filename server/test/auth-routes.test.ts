import { afterEach, describe, expect, it, vi } from 'vitest'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { MeResponseSchema } from '@tc/contracts'
import { buildServer, type ServerDeps } from '../src/app.ts'
import { memoryMailer, TOKEN_TTL_MS } from '../src/auth.ts'
import { sqliteDb } from '../src/db.ts'

const apps: ReturnType<typeof buildServer>[] = []
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})
function harness(options: Partial<ServerDeps> = {}) {
  let now = 1_800_000_000_000
  const mailer = memoryMailer(), db = sqliteDb(':memory:')
  const app = buildServer({ engine, loadContent, dbPath: ':memory:', db, mailer, now: () => now, ...options })
  apps.push(app)
  return { app, mailer, db, advance: (ms: number) => { now += ms } }
}
function verifyUrl(text: string) {
  const link = new URL(text.match(/https?:\/\/[^\s]+/)![0])
  expect(link.pathname).toBe('/api/auth/verify')
  expect(link.searchParams.get('token')).toMatch(/^[A-Za-z0-9_-]{43}$/)
  return link.pathname + link.search
}
async function requestLink(h: ReturnType<typeof harness>, email = 'player@example.com') {
  const response = await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email } })
  expect(response.statusCode).toBe(204)
  expect(response.body).toBe('')
  return verifyUrl(h.mailer.sent.at(-1)!.text)
}
function cookies(header: string | string[] | undefined) {
  return header === undefined ? [] : Array.isArray(header) ? header : [header]
}
function cookiePair(header: string | string[] | undefined, name: string) {
  return cookies(header).find(cookie => cookie.startsWith(`${name}=`))!.split(';')[0]!
}

describe('magic-link auth routes', () => {
  it('requests, verifies, reads the account and logs out without losing owner access', async () => {
    const h = harness()
    const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    expect(created.statusCode).toBe(200)
    const owner = cookiePair(created.headers['set-cookie'], 'owner')
    const stateUrl = `/api/matches/${created.json().state.matchId}/state`
    const link = await requestLink(h, ' Player@Example.COM ')
    expect(h.mailer.sent).toHaveLength(1)
    expect(h.mailer.sent[0]).toMatchObject({ to: 'player@example.com', subject: 'Đăng nhập Thương Chiến Online' })
    const verified = await h.app.inject({ method: 'GET', url: link, headers: { cookie: owner, origin: 'https://email.example' } })
    expect(verified.statusCode).toBe(302)
    expect(verified.headers.location).toBe('/?login=ok')
    expect(verified.headers['cache-control']).toBe('no-store')
    expect(cookiePair(verified.headers['set-cookie'], 'owner')).toBe(owner)
    const session = cookiePair(verified.headers['set-cookie'], 'session')
    expect(cookies(verified.headers['set-cookie']).find(cookie => cookie.startsWith('session=')))
      .toBe(`${session}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`)
    const me = await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: `${owner}; ${session}` } })
    expect(me.statusCode).toBe(200)
    expect(me.headers['cache-control']).toBe('no-store')
    expect(MeResponseSchema.parse(me.json())).toEqual({ account: { email: 'player@example.com' } })
    const logout = await h.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: `${owner}; ${session}` } })
    expect(logout.statusCode).toBe(204)
    expect(cookies(logout.headers['set-cookie'])).toEqual(['session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'])
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: session } })).statusCode).toBe(401)
    expect(await h.db.all('SELECT * FROM sessions')).toEqual([])
    expect((await h.app.inject({ method: 'GET', url: stateUrl, headers: { cookie: owner } })).statusCode).toBe(200)
  })

  it('adopts an existing account owner on a fresh device and replaces a different browser owner', async () => {
    const h = harness()
    const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    const owner = cookiePair(created.headers['set-cookie'], 'owner')
    const stateUrl = `/api/matches/${created.json().state.matchId}/state`
    const first = await h.app.inject({ method: 'GET', url: await requestLink(h), headers: { cookie: owner } })
    expect(first.statusCode).toBe(302)
    const firstSession = cookiePair(first.headers['set-cookie'], 'session')
    expect((await h.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: firstSession } })).statusCode).toBe(204)
    expect(await h.db.all('SELECT * FROM sessions')).toEqual([])
    for (const cookie of ['', `owner=${'f'.repeat(32)}`]) {
      expect((await h.app.inject({ method: 'GET', url: stateUrl, headers: { cookie } })).statusCode).toBe(404)
      const verified = await h.app.inject({ method: 'GET', url: await requestLink(h), headers: { cookie } })
      expect(verified.headers.location).toBe('/?login=ok')
      expect(cookiePair(verified.headers['set-cookie'], 'owner')).toBe(owner)
      const session = cookiePair(verified.headers['set-cookie'], 'session')
      const headers = { cookie: `${owner}; ${session}` }
      expect((await h.app.inject({ method: 'GET', url: stateUrl, headers })).statusCode).toBe(200)
      expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers })).json()).toEqual({ account: { email: 'player@example.com' } })
    }
  })

  it('creates a new owner when the first login has no owner cookie', async () => {
    const h = harness()
    const verified = await h.app.inject({ method: 'GET', url: await requestLink(h) })
    expect(verified.headers.location).toBe('/?login=ok')
    expect(cookiePair(verified.headers['set-cookie'], 'owner')).toMatch(/^owner=[0-9a-f]{32}$/)
    expect(cookiePair(verified.headers['set-cookie'], 'session')).toMatch(/^session=[A-Za-z0-9_-]{43}$/)
  })

  it('redirects expired, used, replaced and malformed tokens without setting cookies', async () => {
    const h = harness()
    const expired = await requestLink(h)
    h.advance(TOKEN_TTL_MS)
    const expiredResponse = await h.app.inject({ method: 'GET', url: expired })
    expect(expiredResponse.headers.location).toBe('/?login=expired')
    expect(expiredResponse.statusCode).toBe(302)
    expect(expiredResponse.headers['set-cookie']).toBeUndefined()
    const used = await requestLink(h)
    expect((await h.app.inject({ method: 'GET', url: used })).headers.location).toBe('/?login=ok')
    const replaced = await requestLink(h)
    await requestLink(h)
    for (const [url, result] of [
      [used, 'used'], [replaced, 'invalid'], ['/api/auth/verify', 'invalid'],
      ['/api/auth/verify?token=', 'invalid'], ['/api/auth/verify?token=bogus', 'invalid'],
      [`/api/auth/verify?token=${'a'.repeat(43)}`, 'invalid'],
      [`/api/auth/verify?token=${'a'.repeat(43)}&token=${'b'.repeat(43)}`, 'invalid'],
    ]) {
      const response = await h.app.inject({ method: 'GET', url: url! })
      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(`/?login=${result}`)
      expect(response.headers['set-cookie']).toBeUndefined()
    }
  })

  it('allows only one concurrent verification of the same link', async () => {
    const h = harness(), url = await requestLink(h)
    const replies = await Promise.all([
      h.app.inject({ method: 'GET', url }), h.app.inject({ method: 'GET', url }),
    ])
    expect(replies.map(reply => reply.headers.location).sort()).toEqual(['/?login=ok', '/?login=used'])
    expect(await h.db.all('SELECT email FROM accounts')).toEqual([{ email: 'player@example.com' }])
    expect(await h.db.all('SELECT owner_id FROM sessions')).toHaveLength(1)
  })

  it('rolls back token consumption if session creation fails so the link can be retried', async () => {
    const h = harness(), url = await requestLink(h)
    await h.db.exec("CREATE TRIGGER reject_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'private database failure'); END;")
    const failed = await h.app.inject({ method: 'GET', url })
    expect(failed.statusCode).toBe(500)
    expect(failed.json()).toEqual({ error: { code: 'INTERNAL', message: 'Internal error' } })
    expect(failed.headers['set-cookie']).toBeUndefined()
    expect(await h.db.all('SELECT used_at FROM login_tokens')).toEqual([{ used_at: null }])
    expect(await h.db.all('SELECT * FROM accounts')).toEqual([])
    await h.db.exec('DROP TRIGGER reject_session')
    expect((await h.app.inject({ method: 'GET', url })).headers.location).toBe('/?login=ok')
  })

  it('rejects invalid request bodies with BAD_EMAIL and does not send mail', async () => {
    const h = harness()
    for (const payload of [{ email: 'invalid' }, { email: '' }, { email: 5 }, {}, { email: 'p@example.com', extra: true }]) {
      const response = await h.app.inject({ method: 'POST', url: '/api/auth/request', payload })
      expect(response.statusCode).toBe(400)
      expect(response.json()).toEqual({ error: { code: 'BAD_EMAIL', message: 'Invalid email' } })
    }
    expect(h.mailer.sent).toEqual([])
  })

  it('limits normalized email addresses to five requests per fifteen minutes', async () => {
    const h = harness()
    for (let i = 0; i < 5; i++) await requestLink(h, i % 2 ? ' Player@Example.com ' : 'player@example.com')
    const limited = await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email: 'PLAYER@example.com' }, remoteAddress: '127.0.0.2' })
    expect(limited.statusCode).toBe(429)
    expect(limited.json().error.code).toBe('LOGIN_LIMIT')
    expect(h.mailer.sent).toHaveLength(5)
    h.advance(TOKEN_TTL_MS)
    await requestLink(h)
    expect(h.mailer.sent).toHaveLength(6)
  })

  it('limits an IP to twenty requests per hour independently of email', async () => {
    const h = harness()
    for (let i = 0; i < 20; i++) await requestLink(h, `player${i}@example.com`)
    const request = { method: 'POST' as const, url: '/api/auth/request', payload: { email: 'new@example.com' } }
    const limited = await h.app.inject(request)
    expect(limited.statusCode).toBe(429)
    expect(limited.json().error.code).toBe('LOGIN_LIMIT')
    expect(h.mailer.sent).toHaveLength(20)
    expect((await h.app.inject({ ...request, remoteAddress: '127.0.0.2' })).statusCode).toBe(204)
    h.advance(3_600_000)
    expect((await h.app.inject(request)).statusCode).toBe(204)
  })

  it('responds identically for existing and unknown accounts', async () => {
    const h = harness()
    await h.app.inject({ method: 'GET', url: await requestLink(h) })
    for (const email of ['player@example.com', 'unknown@example.com']) {
      const response = await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email } })
      expect(response.statusCode).toBe(204)
      expect(response.body).toBe('')
      expect(response.headers['set-cookie']).toBeUndefined()
    }
    expect(await h.db.all('SELECT email FROM accounts')).toEqual([{ email: 'player@example.com' }])
  })

  it('prefers the configured public URL and otherwise uses the request origin or host', async () => {
    const configured = harness({ publicUrl: 'https://game.example/', allowedOrigins: ['https://web.example'] })
    const origin = harness({ allowedOrigins: ['https://web.example'] })
    const host = harness()
    for (const [h, headers, base] of [
      [configured, { origin: 'https://web.example' }, 'https://game.example'],
      [origin, { origin: 'https://web.example' }, 'https://web.example'],
      [host, { host: 'localhost:8787' }, 'http://localhost:8787'],
    ] as const) {
      const response = await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email: 'p@example.com' }, headers })
      expect(response.statusCode).toBe(204)
      expect(h.mailer.sent[0]!.text).toContain(`${base}/api/auth/verify?token=`)
    }
  })

  it('returns a fixed mail failure while retaining a usable token', async () => {
    const h = harness()
    const send = vi.spyOn(h.mailer, 'send').mockRejectedValue(new Error('secret provider credentials'))
    const response = await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email: 'p@example.com' } })
    expect(response.statusCode).toBe(503)
    expect(response.json()).toEqual({ error: { code: 'MAIL_FAILED', message: 'Could not send login email' } })
    expect(await h.db.all('SELECT used_at FROM login_tokens')).toEqual([{ used_at: null }])
    const verified = await h.app.inject({ method: 'GET', url: verifyUrl(send.mock.calls[0]![2]) })
    expect(verified.headers.location).toBe('/?login=ok')
  })

  it('fails closed when no mailer is injected while owner-only routes still work', async () => {
    const h = harness({ mailer: undefined })
    const response = await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email: 'p@example.com' } })
    expect(response.statusCode).toBe(503)
    expect(response.json().error.code).toBe('MAIL_FAILED')
    expect((await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })).statusCode).toBe(200)
  })

  it('rejects missing, malformed and expired sessions and permits idempotent logout', async () => {
    const h = harness()
    for (const cookie of ['', 'session=bogus', `session=${'a'.repeat(43)}`]) {
      const response = await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })
      expect(response.statusCode).toBe(401)
      expect(response.json()).toEqual({ error: { code: 'NOT_SIGNED_IN', message: 'Not signed in' } })
    }
    const verified = await h.app.inject({ method: 'GET', url: await requestLink(h) })
    const session = cookiePair(verified.headers['set-cookie'], 'session')
    h.advance(30 * 24 * 60 * 60_000)
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: session } })).statusCode).toBe(401)
    for (let i = 0; i < 2; i++) expect((await h.app.inject({ method: 'POST', url: '/api/auth/logout' })).statusCode).toBe(204)
  })

  it('applies the Origin hook to login requests and logout, not email navigation', async () => {
    const h = harness()
    const link = await requestLink(h)
    for (const url of ['/api/auth/request', '/api/auth/logout']) {
      const response = await h.app.inject({ method: 'POST', url, headers: { origin: 'https://untrusted.example' }, payload: { email: 'p@example.com' } })
      expect(response.statusCode).toBe(403)
      expect(response.json().error.code).toBe('BAD_ORIGIN')
    }
    const verified = await h.app.inject({ method: 'GET', url: link, headers: { origin: 'https://untrusted.example' } })
    expect(verified.headers.location).toBe('/?login=ok')
  })

  it('uses only secure host-prefixed cookies in production and clears the right session cookie', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const h = harness({ publicUrl: 'https://game.example' })
    const owner = `__Host-owner=${'a'.repeat(32)}`
    const verified = await h.app.inject({ method: 'GET', url: await requestLink(h), headers: { cookie: owner } })
    expect(cookiePair(verified.headers['set-cookie'], '__Host-owner')).toBe(owner)
    const session = cookiePair(verified.headers['set-cookie'], '__Host-session')
    for (const cookie of cookies(verified.headers['set-cookie'])) {
      expect(cookie).toContain('; HttpOnly; SameSite=Lax; Path=/; Max-Age=')
      expect(cookie).toContain('; Secure')
      expect(cookie).not.toMatch(/;\s*Domain=/i)
    }
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: `session=${session.split('=')[1]}` } })).statusCode).toBe(401)
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: `${owner}; ${session}` } })).statusCode).toBe(200)
    const logout = await h.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: session } })
    expect(logout.statusCode).toBe(204)
    expect(cookies(logout.headers['set-cookie'])).toEqual(['__Host-session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Secure'])
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: session } })).statusCode).toBe(401)
  })
})
