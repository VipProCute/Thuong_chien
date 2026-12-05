import { afterEach, expect, it, vi } from 'vitest'
import { createHash, createHmac } from 'node:crypto'
import { createGoogleFlow, exchangeGoogleToken, FLOW_TTL_MS, googleAuthorizationUrl, googleConfig, googleIdentity, readGoogleFlow } from '../src/auth.ts'

afterEach(() => vi.restoreAllMocks())
const now = 1_800_000_000_000
const config = { clientId: 'client', clientSecret: 'secret' }
const tokenResponse = (claims: unknown) => ({ id_token: `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature` })
const claims = { iss: 'https://accounts.google.com', aud: 'client', nonce: 'nonce', exp: now / 1000 + 100, iat: now / 1000, sub: 'google-123', email: ' Player@Example.com ', email_verified: true }

it('ERROR Google config disables absent credentials and rejects partial production or development config', () => {
  expect(googleConfig(undefined, undefined, undefined, false)).toBeUndefined()
  expect(googleConfig(' ', '', 'https://game.example', true)).toBeUndefined()
  expect(googleConfig('client', 'secret', undefined, false)).toEqual(config)
  expect(googleConfig('client', 'secret', 'https://game.example', true)).toEqual(config)
  for (const [id, secret, url, production] of [
    ['client', undefined, undefined, false], [undefined, 'secret', undefined, false], ['client', 'secret', undefined, true],
  ] as const) expect(() => googleConfig(id, secret, url, production)).toThrow('Google sign-in requires')
})

it('ERROR flow is random, HMAC-signed, expiring and binds the S256 authorization request', () => {
  const { flow, cookie } = createGoogleFlow('secret', now)
  expect(readGoogleFlow(cookie, 'secret', now)).toEqual(flow)
  expect(createGoogleFlow('secret', now).cookie).not.toBe(cookie)
  expect(new Set([flow.state, flow.nonce, flow.verifier]).size).toBe(3)
  const url = new URL(googleAuthorizationUrl(config, flow, 'https://game.example'))
  expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    client_id: 'client', redirect_uri: 'https://game.example/api/auth/google/callback', scope: 'openid email',
    prompt: 'select_account', response_type: 'code', state: flow.state, nonce: flow.nonce, code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'),
  })
  for (const invalid of ['', cookie + '.extra', cookie.replace(/.$/, '!'), cookie.slice(0, -1), cookie.split('.')[0] + '.' + 'a'.repeat(43)]) {
    expect(() => readGoogleFlow(invalid, 'secret', now)).toThrow()
  }
  expect(() => readGoogleFlow(cookie, 'other-secret', now)).toThrow()
  expect(() => readGoogleFlow(cookie, 'secret', now + FLOW_TTL_MS)).toThrow()
  expect(() => readGoogleFlow(cookie, 'secret', now - 1)).toThrow()
  const malformed = Buffer.from(JSON.stringify({ ...flow, verifier: 42 })).toString('base64url')
  const mac = createHmac('sha256', 'secret').update(`tc-google-flow:${malformed}`).digest('base64url')
  expect(() => readGoogleFlow(`${malformed}.${mac}`, 'secret', now)).toThrow()
})

it('ERROR validates all direct Google ID-token claims and normalizes verified email', () => {
  expect(googleIdentity(tokenResponse(claims), 'client', 'nonce', now)).toEqual({ sub: 'google-123', email: 'player@example.com' })
  expect(googleIdentity(tokenResponse({ ...claims, iss: 'accounts.google.com', azp: 'client' }), 'client', 'nonce', now)).toEqual({ sub: 'google-123', email: 'player@example.com' })
  for (const bad of [
    { iss: 'evil.example' }, { aud: 'other' }, { aud: ['client'] }, { azp: 'other' }, { nonce: 'other' },
    { exp: now / 1000 }, { exp: '9999999999' }, { iat: now / 1000 + 61 }, { iat: null },
    { sub: '' }, { sub: 'bad sub' }, { sub: 'x'.repeat(256) }, { email_verified: false }, { email_verified: 'true' },
    { email: 42 }, { email: 'bad' },
  ]) expect(() => googleIdentity(tokenResponse({ ...claims, ...bad }), 'client', 'nonce', now)).toThrow()
  for (const response of [null, {}, { id_token: 'malformed' }, { id_token: 'h.not-json.s' }]) {
    expect(() => googleIdentity(response, 'client', 'nonce', now)).toThrow()
  }
})

it('ERROR token exchange uses Google HTTPS, redirect refusal and a ten-second timeout', async () => {
  const form = new URLSearchParams({ code: 'private-code' })
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  const network = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"id_token":"token"}', { status: 200 }))
  expect(await exchangeGoogleToken(form)).toEqual({ id_token: 'token' })
  expect(timeout).toHaveBeenCalledWith(10_000)
  expect(network).toHaveBeenCalledWith('https://oauth2.googleapis.com/token', { method: 'POST', redirect: 'error', body: form, signal: expect.any(AbortSignal) })
  network.mockResolvedValueOnce(new Response('private failure', { status: 400 }))
  await expect(exchangeGoogleToken(form)).rejects.toThrow('Google token exchange failed')
  network.mockRejectedValueOnce(new Error('timeout'))
  await expect(exchangeGoogleToken(form)).rejects.toThrow('timeout')
})
