import { expect, it } from 'vitest'
import { AccountViewSchema, AuthGoogleStartResponseSchema, MeResponseSchema } from '../src/index.ts'

it('ERROR normalizes and validates account email DTOs strictly', () => {
  expect(AccountViewSchema.parse({ email: ' USER@Example.COM ' })).toEqual({ email: 'user@example.com' })
  expect(MeResponseSchema.parse({ account: { email: 'USER@example.com' } })).toEqual({ account: { email: 'user@example.com' } })
  for (const email of ['not-an-email', 'a@b', 'a b@example.com', `${'x'.repeat(243)}@example.com`]) {
    expect(AccountViewSchema.safeParse({ email }).success).toBe(false)
  }
  expect(AccountViewSchema.safeParse({ email: 'user@example.com', extra: true }).success).toBe(false)
})

it('ERROR Google start response requires a URL and rejects extra properties', () => {
  const response = { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=abc' }
  expect(AuthGoogleStartResponseSchema.parse(response)).toEqual(response)
  for (const value of [{}, { url: 'not a url' }, { ...response, token: 'secret' }]) {
    expect(AuthGoogleStartResponseSchema.safeParse(value).success).toBe(false)
  }
})
