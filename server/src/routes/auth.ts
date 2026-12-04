import type { FastifyInstance } from 'fastify'
import { randomBytes } from 'node:crypto'
import { AuthRequestSchema, AuthConfirmRequestSchema, MeResponseSchema } from '@tc/contracts'
import { emailText, loginLink } from '../auth.ts'
import { consumeLoginToken, inspectLoginToken, createLoginToken, createSession, deleteSession, deleteSessionsForAccount, ownerForAccount, sessionFor, checkMailLimit } from '../auth-store.ts'
import type { ServerDeps } from '../app.ts'
import type { Db } from '../db.ts'

export function registerAuth(app: FastifyInstance, ctx: {
  deps: ServerDeps
  db: Db
  bad: (reply: any, status: number, code: string, message: string) => any
  purgeExpiredOpportunistically: (now: number) => Promise<void>
  parseNonce: (header: unknown) => string | undefined
  parseSession: (header: unknown) => string | undefined
  parseOwner: (header: unknown) => string | undefined
  nonceCookieName: string
  sessionCookieName: string
  production: boolean
  publicUrl: URL
  newId: () => string
  setOwner: (reply: any, owner: string) => any
}) {
  const { deps, db, bad, purgeExpiredOpportunistically, parseNonce, parseSession, parseOwner, nonceCookieName, sessionCookieName, production, publicUrl, newId, setOwner } = ctx
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.url.startsWith('/api/auth/')) reply.header('referrer-policy', 'no-referrer').header('cache-control', 'no-store')
    return payload
  })
  app.post('/api/auth/request', async (req, reply) => {
    const body = AuthRequestSchema.safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'BAD_EMAIL', 'Invalid email')
    const started = Date.now()
    const { email } = body.data, now = deps.now()
    await purgeExpiredOpportunistically(now)
    const limit = await checkMailLimit(db, req.ip, email, now)
    if (limit === 'IP_LIMIT' || limit === 'GLOBAL_LIMIT' || limit === 'CAPACITY') return bad(reply, 429, 'LOGIN_LIMIT', 'Login limit reached')
    const nonce = parseNonce(req.headers.cookie) ?? randomBytes(32).toString('base64url')
    reply.header('set-cookie', `${nonceCookieName}=${nonce}; HttpOnly; SameSite=Lax; Path=/; Max-Age=900${production ? '; Secure' : ''}`)
    if (limit === 'OK') {
      const { token } = await createLoginToken(db, email, now, nonce)
      const message = emailText(loginLink(publicUrl.origin, token))
      if (deps.mailer) void deps.mailer.send(email, message.subject, message.text).catch(() => app.log.error('Login mail delivery failed'))
    }
    // Equalize normal and address-suppressed requests independently of provider latency.
    await new Promise(resolve => setTimeout(resolve, Math.max(0, 100 - (Date.now() - started))))
    return reply.code(204).send()
  })
  app.get('/api/auth/verify', async (req, reply) => {
    reply.header('cache-control', 'no-store')
    const query = AuthConfirmRequestSchema.safeParse(req.query)
    return reply.redirect(loginLink('', query.success ? query.data.token : 'invalid'))
  })
  app.post('/api/auth/inspect', async (req, reply) => {
    const body = AuthConfirmRequestSchema.safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'INVALID', 'Invalid or expired link')
    const login = await inspectLoginToken(db, body.data.token, parseNonce(req.headers.cookie) ?? '', deps.now())
    if (login.result === 'WRONG_BROWSER') return bad(reply, 403, 'WRONG_BROWSER', 'Open this link in the requesting browser')
    if (login.result !== 'OK') return bad(reply, 400, login.result, 'Invalid or expired link')
    const [local, domain] = login.email!.split('@')
    return { email: `${local![0]}***@${domain}` }
  })
  app.post('/api/auth/confirm', async (req, reply) => {
    reply.header('cache-control', 'no-store')
    const body = AuthConfirmRequestSchema.safeParse(req.body)
    if (!body.success) return bad(reply, 400, 'INVALID', 'Invalid or expired link')
    // Consumption and owner adoption share a lock so concurrent devices cannot split an account's seats.
    const login = await db.tx(async t => {
      const now = deps.now(), consumed = await consumeLoginToken(t, body.data.token, now, parseNonce(req.headers.cookie) ?? '')
      if (consumed.result !== 'OK') return { result: consumed.result }
      const account = await t.get<{ id: string }>('SELECT id FROM accounts WHERE email=?', consumed.email!)
      if (!account) throw new Error('Account not found')
      const candidate = parseOwner(req.headers.cookie)
      const claimed = candidate && await t.get('SELECT id FROM accounts WHERE owner_id=? AND id<>?', candidate, account.id)
      const owner = await ownerForAccount(t, account.id) ?? (claimed ? undefined : candidate) ?? newId()
      await t.run('UPDATE accounts SET owner_id=? WHERE id=? AND owner_id IS NULL', owner, account.id)
      const { sessionToken } = await createSession(t, account.id, owner, now)
      return { result: 'OK' as const, owner, sessionToken }
    })
    if (login.result === 'WRONG_BROWSER') return bad(reply, 403, 'WRONG_BROWSER', 'Open this link in the requesting browser')
    if (login.result !== 'OK') return bad(reply, 400, login.result, 'Invalid or expired link')
    setOwner(reply, login.owner)
    reply.header('set-cookie', `${sessionCookieName}=${login.sessionToken}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${production ? '; Secure' : ''}`)
    return reply.code(204).send()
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
