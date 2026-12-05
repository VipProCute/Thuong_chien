import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { AuthGoogleStartResponseSchema, MeResponseSchema } from '@tc/contracts'
import { createGoogleFlow, exchangeGoogleToken, GOOGLE_CALLBACK, googleAuthorizationUrl, googleIdentity, readGoogleFlow, type GoogleConfig } from '../auth.ts'
import { upsertGoogleAccount, createSession, deleteSession, deleteSessionsForAccount, ownerForAccount, sessionFor } from '../auth-store.ts'
import type { ServerDeps } from '../app.ts'
import type { Db } from '../db.ts'

export function registerAuth(app: FastifyInstance, ctx: {
  deps: ServerDeps
  db: Db
  bad: (reply: any, status: number, code: string, message: string) => any
  purgeExpiredOpportunistically: (now: number) => Promise<void>
  parseSession: (header: unknown) => string | undefined
  parseOwner: (header: unknown) => string | undefined
  sessionCookieName: string
  production: boolean
  publicUrl: URL
  google: GoogleConfig | undefined
  newId: () => string
  setOwner: (reply: any, owner: string) => any
}) {
  const { deps, db, bad, purgeExpiredOpportunistically, parseSession, parseOwner, sessionCookieName, production, publicUrl, google, newId, setOwner } = ctx
  const flowCookieName = production ? '__Host-google_flow' : 'google_flow'
  const flowCookie = (value: string, age: number) => `${flowCookieName}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${production ? '; Secure' : ''}`
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.url.startsWith('/api/auth/')) reply.header('referrer-policy', 'no-referrer').header('cache-control', 'no-store')
    return payload
  })
  app.post('/api/auth/google', async (req, reply) => {
    if (!google) return bad(reply, 503, 'LOGIN_UNAVAILABLE', 'Google sign-in is not configured')
    if (!z.strictObject({}).safeParse(req.body).success) return bad(reply, 400, 'BAD_REQUEST', 'Expected an empty JSON object')
    const { flow, cookie } = createGoogleFlow(google.clientSecret, deps.now())
    reply.header('set-cookie', flowCookie(cookie, 600))
    return AuthGoogleStartResponseSchema.parse({ url: googleAuthorizationUrl(google, flow, publicUrl.origin) })
  })
  app.get(GOOGLE_CALLBACK, async (req, reply) => {
    reply.header('set-cookie', flowCookie('', 0))
    try {
      if (!google) throw new Error('Google sign-in disabled')
      const query = z.object({ state: z.string().min(1), code: z.string().min(1) }).parse(req.query)
      const cookie = new RegExp(`(?:^|;\\s*)${flowCookieName}=([A-Za-z0-9_.-]+)(?=;|$)`).exec(req.headers.cookie ?? '')?.[1]
      const flow = readGoogleFlow(cookie ?? '', google.clientSecret, deps.now())
      if (query.state !== flow.state) throw new Error('Invalid Google state')
      const response = await (deps.googleToken ?? exchangeGoogleToken)(new URLSearchParams({
        code: query.code, client_id: google.clientId, client_secret: google.clientSecret,
        redirect_uri: publicUrl.origin + GOOGLE_CALLBACK, grant_type: 'authorization_code', code_verifier: flow.verifier,
      }))
      const identity = googleIdentity(response, google.clientId, flow.nonce, deps.now())
      await purgeExpiredOpportunistically(deps.now())
      // Account linking and owner adoption share a lock so concurrent devices cannot split an account's seats.
      const login = await db.tx(async t => {
        const now = deps.now(), accountId = await upsertGoogleAccount(t, identity.sub, identity.email, now)
        const candidate = parseOwner(req.headers.cookie)
        const claimed = candidate && await t.get('SELECT id FROM accounts WHERE owner_id=? AND id<>?', candidate, accountId)
        const owner = await ownerForAccount(t, accountId) ?? (claimed ? undefined : candidate) ?? newId()
        await t.run('UPDATE accounts SET owner_id=? WHERE id=? AND owner_id IS NULL', owner, accountId)
        const { sessionToken } = await createSession(t, accountId, owner, now)
        return { owner, sessionToken }
      })
      setOwner(reply, login.owner)
      reply.header('set-cookie', `${sessionCookieName}=${login.sessionToken}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${production ? '; Secure' : ''}`)
      return reply.redirect('/?auth=ok', 303)
    } catch {
      app.log.error('Google sign-in failed')
      return reply.redirect('/?signin=1&auth=error', 303)
    }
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
}
