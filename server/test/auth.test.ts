import { describe, expect, it } from 'vitest'
import { emailText, hashToken, loginLink, memoryMailer, newLoginToken, normalizeEmail, TOKEN_TTL_MS, verifyToken } from '../src/auth.ts'

describe('magic-link auth helpers', () => {
  it('normalizes valid email and rejects malformed or oversized input', () => {
    expect(normalizeEmail(' A@B.vn ')).toBe('a@b.vn')
    for (const email of ['', 'a@', '@b.vn', 'a b@b.vn', 'a'.repeat(255)]) expect(normalizeEmail(email)).toBeNull()
  })

  it('creates unique base64url tokens and stores their SHA-256 digest', () => {
    const tokens = Array.from({ length: 1_000 }, newLoginToken)
    expect(new Set(tokens.map(({ token }) => token)).size).toBe(1_000)
    for (const { token, hash } of tokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]+$/)
      expect(hash).toMatch(/^[a-f0-9]{64}$/)
      expect(hashToken(token)).toBe(hash)
    }
  })

  it('checks validity, expiry, use and missing records', () => {
    const { token, hash } = newLoginToken()
    const row = { hash, expiresAt: 10_000, usedAt: null }
    expect(verifyToken(row, token, 9_999)).toBe('OK')
    expect(verifyToken(row, 'wrong-token', 9_999)).toBe('INVALID')
    expect(verifyToken(row, token, 10_000)).toBe('EXPIRED')
    expect(verifyToken({ ...row, usedAt: 1 }, token, 9_999)).toBe('USED')
    expect(verifyToken(undefined, token, 0)).toBe('INVALID')
    expect(verifyToken({ ...row, hash: 'not-a-sha256-hash' }, token, 0)).toBe('INVALID')
    expect(TOKEN_TTL_MS).toBe(15 * 60_000)
  })

  it('encodes links and gives the user a short Vietnamese email', () => {
    const link = loginLink('https://example.test/', 'a b&c')
    expect(link).toBe('https://example.test/?signin=1#confirm=a%20b%26c')
    expect(new URL(link).searchParams.has('confirm')).toBe(false)
    const email = emailText(link)
    expect(email.subject).toBe('Đăng nhập Thương Chiến Online')
    expect(email.text).toContain(link)
    expect(email.text).toContain('15 phút')
  })

  it('records emails in the in-memory mailer', async () => {
    const mailer = memoryMailer()
    await mailer.send('a@b.vn', 'subject', 'text')
    expect(mailer.sent).toEqual([{ to: 'a@b.vn', subject: 'subject', text: 'text' }])
  })
})
