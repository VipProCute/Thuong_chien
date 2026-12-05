import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { EmailSchema } from '@tc/contracts'

export const GOOGLE_CALLBACK = '/api/auth/google/callback'
export const FLOW_TTL_MS = 10 * 60_000
const random = () => randomBytes(32).toString('base64url')
const flowSchema = z.strictObject({
  state: z.string().regex(/^[\w-]{43}$/), nonce: z.string().regex(/^[\w-]{43}$/),
  verifier: z.string().regex(/^[\w-]{43}$/), until: z.number().finite(),
})
export type GoogleFlow = z.infer<typeof flowSchema>
export type GoogleConfig = { clientId: string; clientSecret: string }

export function googleConfig(clientId: string | undefined, clientSecret: string | undefined, publicUrl: string | undefined, production: boolean): GoogleConfig | undefined {
  const id = clientId?.trim(), secret = clientSecret?.trim()
  if (!id && !secret) return undefined
  if (!id || !secret || (production && !publicUrl?.trim())) throw new Error('Google sign-in requires GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and, in production, TC_PUBLIC_URL')
  return { clientId: id, clientSecret: secret }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

const signFlow = (value: string, secret: string) => createHmac('sha256', secret).update(`tc-google-flow:${value}`).digest('base64url')
export function createGoogleFlow(secret: string, now: number): { flow: GoogleFlow; cookie: string } {
  const flow = { state: random(), nonce: random(), verifier: random(), until: now + FLOW_TTL_MS }
  const value = Buffer.from(JSON.stringify(flow)).toString('base64url')
  return { flow, cookie: `${value}.${signFlow(value, secret)}` }
}

export function readGoogleFlow(cookie: string, secret: string, now: number): GoogleFlow {
  const [value, mac, extra] = cookie.split('.')
  if (!value || !mac || extra !== undefined || !/^[\w-]{43}$/.test(mac)) throw new Error('Invalid Google flow')
  if (!timingSafeEqual(Buffer.from(mac), Buffer.from(signFlow(value, secret)))) throw new Error('Invalid Google flow')
  const flow = flowSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')))
  if (flow.until <= now || flow.until > now + FLOW_TTL_MS) throw new Error('Expired Google flow')
  return flow
}

export function googleAuthorizationUrl(config: GoogleConfig, flow: GoogleFlow, origin: string): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: origin + GOOGLE_CALLBACK, response_type: 'code',
    scope: 'openid email', prompt: 'select_account', state: flow.state, nonce: flow.nonce,
    code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'), code_challenge_method: 'S256',
  }).toString()
  return url.href
}

export async function exchangeGoogleToken(form: URLSearchParams): Promise<unknown> {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), body: form,
  })
  if (!response.ok) throw new Error('Google token exchange failed')
  return response.json()
}

export function googleIdentity(response: unknown, clientId: string, nonce: string, now: number): { sub: string; email: string } {
  const { id_token } = z.object({ id_token: z.string().regex(/^[\w-]+\.[\w-]+\.[\w-]+$/) }).parse(response)
  // Google returns this ID token directly over TLS; OIDC Core §3.1.3.7 permits skipping signature verification here.
  const claims = z.object({
    iss: z.enum(['https://accounts.google.com', 'accounts.google.com']), aud: z.literal(clientId),
    azp: z.literal(clientId).optional(), nonce: z.literal(nonce), exp: z.number().finite().gt(now / 1000),
    iat: z.number().finite().max(now / 1000 + 60), sub: z.string().regex(/^[\x21-\x7e]{1,255}$/),
    email_verified: z.literal(true), email: EmailSchema,
  }).parse(JSON.parse(Buffer.from(id_token.split('.')[1]!, 'base64url').toString('utf8')))
  return { sub: claims.sub, email: claims.email }
}
