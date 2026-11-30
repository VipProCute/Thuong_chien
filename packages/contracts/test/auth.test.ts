import { expect, it } from 'vitest'
import { AccountViewSchema, AuthConfirmRequestSchema, AuthRequestSchema, LoginResultSchema, MeResponseSchema } from '../src/index.ts'

it('normalizes and validates auth email DTOs strictly', () => {
  expect(AuthRequestSchema.parse({ email: '  USER@Example.COM  ' })).toEqual({ email: 'user@example.com' })
  expect(AccountViewSchema.parse({ email: ' USER@Example.COM ' })).toEqual({ email: 'user@example.com' })
  expect(MeResponseSchema.parse({ account: { email: 'USER@example.com' } })).toEqual({ account: { email: 'user@example.com' } })
  for (const email of ['not-an-email', 'a@b', 'a b@example.com', `${'x'.repeat(243)}@example.com`]) {
    expect(AuthRequestSchema.safeParse({ email }).success).toBe(false)
  }
  expect(AuthRequestSchema.safeParse({ email: 'user@example.com', extra: true }).success).toBe(false)
  expect(AccountViewSchema.safeParse({ email: 'user@example.com', extra: true }).success).toBe(false)
  expect(LoginResultSchema.safeParse('ok').success).toBe(true)
  expect(LoginResultSchema.safeParse('success').success).toBe(false)
})
