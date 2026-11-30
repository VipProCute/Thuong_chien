import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export interface Mailer {
  send(to: string, subject: string, text: string): Promise<void>
}

export const memoryMailer = (): Mailer & { sent: { to: string; subject: string; text: string }[] } => {
  const sent: { to: string; subject: string; text: string }[] = []
  return { sent, async send(to, subject, text) { sent.push({ to, subject, text }) } }
}

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function newLoginToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: hashToken(token) }
}

// Short-lived links limit the window for a stolen email URL to be used.
export const TOKEN_TTL_MS = 15 * 60_000

export function loginLink(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/$/, '')}/api/auth/verify?token=${encodeURIComponent(token)}`
}

export function emailText(link: string): { subject: string; text: string } {
  return {
    subject: 'Đăng nhập Thương Chiến Online',
    text: `Đăng nhập Thương Chiến Online\n\n${link}\n\nLiên kết hết hạn sau 15 phút. Bỏ qua email này nếu không phải bạn yêu cầu đăng nhập.`,
  }
}

export function verifyToken(
  row: { hash: string; expiresAt: number; usedAt: number | null } | undefined,
  token: string,
  now: number,
): 'OK' | 'INVALID' | 'EXPIRED' | 'USED' {
  if (!row) return 'INVALID'
  const actual = Buffer.from(hashToken(token), 'hex')
  const expected = Buffer.from(row.hash, 'hex')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return 'INVALID'
  if (row.usedAt !== null) return 'USED'
  if (now >= row.expiresAt) return 'EXPIRED'
  return 'OK'
}
