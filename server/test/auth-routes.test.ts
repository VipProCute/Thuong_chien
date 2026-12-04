import { afterEach, describe, expect, it, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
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
type Harness = ReturnType<typeof harness>
function cookies(header: string | string[] | undefined) {
  return header === undefined ? [] : Array.isArray(header) ? header : [header]
}
function cookiePair(header: string | string[] | undefined, name: string) {
  const cookie = cookies(header).find(value => value.startsWith(`${name}=`))
  expect(cookie).toBeDefined()
  return cookie!.split(';')[0]!
}
async function requestLink(h: Harness, email = 'player@example.com', headers: Record<string, string> = {}) {
  const count = h.mailer.sent.length
  const response = await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email }, headers })
  expect(response.statusCode).toBe(204)
  expect(response.body).toBe('')
  expect(h.mailer.sent).toHaveLength(count + 1)
  const link = new URL(h.mailer.sent[count]!.text.match(/https?:\/\/[^\s]+/)![0])
  expect(link.pathname).toBe('/')
  expect(link.searchParams.get('signin')).toBe('1')
  expect(link.searchParams.has('confirm')).toBe(false)
  const token = new URLSearchParams(link.hash.slice(1)).get('confirm')!
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
  const prefix = process.env.NODE_ENV === 'production' ? '__Host-' : ''
  const nonce = cookiePair(response.headers['set-cookie'], `${prefix}login_nonce`)
  const nonceHeader = cookies(response.headers['set-cookie']).find(value => value.startsWith(`${prefix}login_nonce=`))!
  expect(nonceHeader).toContain('HttpOnly')
  expect(nonceHeader).toContain('SameSite=Lax')
  if (prefix) expect(nonceHeader).toContain('Secure')
  return { token, nonce, link }
}
function confirm(h: Harness, token: string, cookie: string) {
  return h.app.inject({ method: 'POST', url: '/api/auth/confirm', payload: { token }, headers: { cookie } })
}
function preview(h: Harness, token: string, cookie = '') {
  return h.app.inject({ method: 'POST', url: '/api/auth/inspect', payload: { token }, headers: { cookie } })
}

describe('magic-link auth routes', () => {
  it('binds confirmation to the requesting browser and keeps scanner GETs non-consuming', async () => {
    const h = harness()
    const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    const owner = cookiePair(created.headers['set-cookie'], 'owner')
    const { token, nonce, link } = await requestLink(h, ' Player@Example.COM ')
    expect(h.mailer.sent[0]).toMatchObject({ to: 'player@example.com', subject: 'Đăng nhập Thương Chiến Online' })
    const legacy = await h.app.inject({ method: 'GET', url: `/api/auth/verify?token=${token}`, headers: { cookie: owner } })
    expect(legacy.statusCode).toBe(302)
    expect(legacy.headers.location).toBe(link.pathname + link.search + link.hash)
    expect(legacy.headers['referrer-policy']).toBe('no-referrer')
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/confirm' })).statusCode).toBe(404)
    expect(legacy.headers['set-cookie']).toBeUndefined()
    expect((await preview(h, token, owner)).statusCode).toBe(403)
    expect((await confirm(h, token, owner)).statusCode).toBe(403)
    expect(await h.db.all('SELECT * FROM accounts')).toEqual([])
    expect(await h.db.all('SELECT * FROM sessions')).toEqual([])
    const view = await preview(h, token, `${owner}; ${nonce}`)
    expect(view.statusCode).toBe(200)
    expect(view.headers['set-cookie']).toBeUndefined()
    expect(view.headers['cache-control']).toContain('no-store')
    expect(view.json().email).toContain('@')
    expect(view.json().email).not.toBe('player@example.com')
    const verified = await confirm(h, token, `${owner}; ${nonce}`)
    expect(verified.statusCode).toBe(204)
    expect(cookiePair(verified.headers['set-cookie'], 'owner')).toBe(owner)
    const session = cookiePair(verified.headers['set-cookie'], 'session')
    const me = await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: session } })
    expect(MeResponseSchema.parse(me.json())).toEqual({ account: { email: 'player@example.com' } })
    expect((await preview(h, token, nonce)).statusCode).toBe(400)
    expect((await confirm(h, token, nonce)).statusCode).toBe(400)
  })

  it('sets no-referrer and no-store on successful and rejected auth responses', async () => {
    const h = harness()
    const responses = [
      await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email: 'p@example.com' } }),
      await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email: 'bad' } }),
      await h.app.inject({ method: 'POST', url: '/api/auth/inspect', payload: { token: 'bad' } }),
      await h.app.inject({ method: 'POST', url: '/api/auth/inspect', headers: { 'content-type': 'application/json' }, payload: '{' }),
      await h.app.inject({ method: 'POST', url: '/api/auth/confirm', payload: { token: 'bad' } }),
      await h.app.inject({ method: 'POST', url: '/api/auth/confirm', headers: { origin: 'https://evil.example' }, payload: { token: 'bad' } }),
      await h.app.inject({ method: 'GET', url: '/api/auth/me' }),
      await h.app.inject({ method: 'GET', url: '/api/auth/verify?token=bad' }),
      await h.app.inject({ method: 'POST', url: '/api/auth/logout' }),
      await h.app.inject({ method: 'POST', url: '/api/auth/logout-all' }),
    ]
    for (const response of responses) {
      expect(response.headers['referrer-policy']).toBe('no-referrer')
      expect(response.headers['cache-control']).toBe('no-store')
    }
    expect(responses[3]!.statusCode).toBe(400)
    expect(responses[5]!.statusCode).toBe(403)
    expect(responses[7]!.headers.location).toBe('/?signin=1#confirm=invalid')
  })

  it('preserves owner access after logout but revokes the session; logout-all revokes every session', async () => {
    const h = harness()
    const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    const owner = cookiePair(created.headers['set-cookie'], 'owner')
    const stateUrl = `/api/matches/${created.json().state.matchId}/state`
    const first = await requestLink(h)
    const session1 = cookiePair((await confirm(h, first.token, `${owner}; ${first.nonce}`)).headers['set-cookie'], 'session')
    h.advance(60_000)
    const second = await requestLink(h)
    const result = await confirm(h, second.token, second.nonce)
    expect(cookiePair(result.headers['set-cookie'], 'owner')).toBe(owner)
    const session2 = cookiePair(result.headers['set-cookie'], 'session')
    expect((await h.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: session1 } })).statusCode).toBe(204)
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: session1 } })).statusCode).toBe(401)
    expect((await h.app.inject({ method: 'GET', url: stateUrl, headers: { cookie: owner } })).statusCode).toBe(200)
    expect((await h.app.inject({ method: 'POST', url: '/api/auth/logout-all', headers: { cookie: session2 } })).statusCode).toBe(204)
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: session2 } })).statusCode).toBe(401)
    expect(await h.db.all('SELECT * FROM sessions')).toEqual([])
    expect((await h.app.inject({ method: 'GET', url: stateUrl, headers: { cookie: owner } })).statusCode).toBe(200)
  })

  it('does not let a second account adopt an owner already associated with the first', async () => {
    const h = harness()
    const created = await h.app.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    const owner = cookiePair(created.headers['set-cookie'], 'owner')
    const first = await requestLink(h, 'first@example.com')
    expect((await confirm(h, first.token, `${owner}; ${first.nonce}`)).statusCode).toBe(204)
    const second = await requestLink(h, 'second@example.com')
    const result = await confirm(h, second.token, `${owner}; ${second.nonce}`)
    if (result.statusCode === 204) {
      const otherOwner = cookiePair(result.headers['set-cookie'], 'owner')
      expect(otherOwner).not.toBe(owner)
      const state = await h.app.inject({ method: 'GET', url: `/api/matches/${created.json().state.matchId}/state`, headers: { cookie: otherOwner } })
      expect(state.statusCode).toBe(404)
    } else {
      expect(result.statusCode).toBe(403)
      expect(result.headers['set-cookie']).toBeUndefined()
    }
  })

  it('rejects invalid, expired and used tokens without setting cookies', async () => {
    const h = harness(), expired = await requestLink(h)
    h.advance(TOKEN_TTL_MS)
    for (const token of [expired.token, 'bogus', 'a'.repeat(43), '']) {
      for (const response of [await preview(h, token, expired.nonce), await confirm(h, token, expired.nonce)]) {
        expect(response.statusCode).toBe(400)
        expect(response.headers['set-cookie']).toBeUndefined()
      }
    }
    const used = await requestLink(h)
    expect((await confirm(h, used.token, used.nonce)).statusCode).toBe(204)
    expect((await confirm(h, used.token, used.nonce)).statusCode).toBe(400)
  })

  it('permits only one concurrent confirmation and rolls back failed session creation', async () => {
    const h = harness(), first = await requestLink(h)
    const replies = await Promise.all([confirm(h, first.token, first.nonce), confirm(h, first.token, first.nonce)])
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([204, 400])
    expect(await h.db.all('SELECT * FROM sessions')).toHaveLength(1)
    h.advance(60_000)
    const second = await requestLink(h)
    await h.db.exec("CREATE TRIGGER reject_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'private database failure'); END;")
    const failed = await confirm(h, second.token, second.nonce)
    expect(failed.statusCode).toBe(500)
    expect(failed.body).not.toContain('private database failure')
    expect(failed.headers['set-cookie']).toBeUndefined()
    await h.db.exec('DROP TRIGGER reject_session')
    expect((await confirm(h, second.token, second.nonce)).statusCode).toBe(204)
  })

  it('keeps independently issued links usable despite repeated requests and failed delivery', async () => {
    const h = harness(), first = await requestLink(h)
    const suppressed = await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email: 'PLAYER@example.com' }, remoteAddress: '127.0.0.2' })
    expect(suppressed.statusCode).toBe(204)
    expect(suppressed.body).toBe('')
    expect(h.mailer.sent).toHaveLength(1)
    h.advance(60_000)
    const second = await requestLink(h)
    h.advance(60_000)
    vi.spyOn(h.mailer, 'send').mockRejectedValueOnce(new Error('private provider failure'))
    await h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email: 'player@example.com' } })
    expect((await confirm(h, first.token, first.nonce)).statusCode).toBe(204)
    expect((await confirm(h, second.token, second.nonce)).statusCode).toBe(204)
  })

  it('shares address suppression and IP limits across server instances', async () => {
    const h = harness()
    const other = harness({ db: { ...h.db, close: async () => {} }, mailer: h.mailer })
    await requestLink(h)
    const suppressed = await other.app.inject({ method: 'POST', url: '/api/auth/request', remoteAddress: '127.0.0.2', payload: { email: 'PLAYER@example.com' } })
    expect(suppressed.statusCode).toBe(204)
    expect(suppressed.body).toBe('')
    expect(h.mailer.sent).toHaveLength(1)
    for (let i = 0; i < 20; i++) {
      await (i % 2 ? h.app : other.app).inject({ method: 'POST', url: '/api/auth/request', remoteAddress: '127.0.0.3', payload: { email: `p${i}@example.com` } })
    }
    const limited = await h.app.inject({ method: 'POST', url: '/api/auth/request', remoteAddress: '127.0.0.3', payload: { email: 'another@example.com' } })
    expect(limited.statusCode).toBe(429)
    expect(h.mailer.sent).toHaveLength(21)
  })

  it('rejects invalid bodies and gives the same accepted shape for known, unknown and suppressed addresses', async () => {
    const h = harness()
    for (const payload of [{ email: 'invalid' }, { email: '' }, { email: 5 }, {}, { email: 'p@example.com', extra: true }]) {
      expect((await h.app.inject({ method: 'POST', url: '/api/auth/request', payload })).statusCode).toBe(400)
    }
    const first = await requestLink(h)
    expect((await confirm(h, first.token, first.nonce)).statusCode).toBe(204)
    const results = await Promise.all(['player@example.com', 'unknown@example.com'].map(email =>
      h.app.inject({ method: 'POST', url: '/api/auth/request', payload: { email }, remoteAddress: '127.0.0.4' })))
    for (const response of results) { expect(response.statusCode).toBe(204); expect(response.body).toBe('') }
  })

  it('uses a fixed HTTPS public URL in production regardless of Host', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const h = harness({ publicUrl: 'https://game.example' })
    const { link, token, nonce } = await requestLink(h, 'p@example.com', { host: 'attacker.example' })
    expect(link.origin).toBe('https://game.example')
    const result = await confirm(h, token, nonce)
    expect(result.statusCode).toBe(204)
    for (const cookie of cookies(result.headers['set-cookie'])) {
      expect(cookie).toContain('; Secure')
      expect(cookie).not.toMatch(/;\s*Domain=/i)
    }
    cookiePair(result.headers['set-cookie'], '__Host-owner')
    cookiePair(result.headers['set-cookie'], '__Host-session')
  })

  it('fails production startup without a valid HTTPS public URL', () => {
    for (const publicUrl of ['', 'http://game.example', 'not a url']) {
      const result = spawnSync(process.execPath, ['src/main.ts'], {
        cwd: process.cwd(), encoding: 'utf8', timeout: 10_000,
        env: { ...process.env, NODE_ENV: 'production', TC_PUBLIC_URL: publicUrl, TC_DB_PATH: ':memory:', DATABASE_URL: 'postgres://unused:unused@127.0.0.1:1/unused', RESEND_API_KEY: 'test', MAIL_FROM: 'test@example.com', PORT: '0' },
      })
      expect(result.status).not.toBe(0)
      expect(result.error).toBeUndefined()
      expect(result.stderr + result.stdout).toMatch(/TC_PUBLIC_URL/i)
    }
  })

  it('checks full trusted origins on all mutating auth endpoints', async () => {
    const h = harness({ publicUrl: 'https://game.example', allowedOrigins: ['https://game.example', 'https://game.example:8443'] })
    for (const origin of ['http://game.example', 'https://game.example:444', 'https://evil.example']) {
      for (const url of ['/api/auth/request', '/api/auth/inspect', '/api/auth/confirm', '/api/auth/logout', '/api/auth/logout-all']) {
        const response = await h.app.inject({ method: 'POST', url, headers: { origin, host: 'game.example' }, payload: { email: 'p@example.com', token: 'bogus' } })
        expect(response.statusCode).toBe(403)
        expect(response.json().error.code).toBe('BAD_ORIGIN')
      }
    }
    const allowed = await h.app.inject({ method: 'POST', url: '/api/auth/request', headers: { origin: 'https://game.example:8443' }, payload: { email: 'p@example.com' } })
    expect(allowed.statusCode).toBe(204)
  })
})
