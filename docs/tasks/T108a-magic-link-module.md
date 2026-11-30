# T108a — email magic-link login: pure module (not wired into routes yet)

Owner paths (touch nothing else): new `server/src/auth.ts`, new `server/test/auth.test.ts`. Do NOT touch `app.ts` (another worker is refactoring it), packages, web. No dependencies (Node `crypto` only). Ponytail **full**.

## Decided (user, 2026-11-30)
Go-live login = email magic link. No passwords. Sending email needs a provider account at deploy, so the mailer is an interface; dev/test uses a console/in-memory mailer.

## Build `server/src/auth.ts` (pure logic + injected time; storage passed in as plain functions so it can sit on SQLite or Postgres later)
```ts
export interface Mailer { send(to: string, subject: string, text: string): Promise<void> }
export const memoryMailer = (): Mailer & { sent: { to: string; subject: string; text: string }[] } => …
export function normalizeEmail(raw: string): string | null          // trim, lowercase, simple RFC-ish check, max 254
export function newLoginToken(): { token: string; hash: string }     // 32 random bytes base64url; store only sha256 hash
export function hashToken(token: string): string
export const TOKEN_TTL_MS = 15 * 60_000                              // one-line why
export function loginLink(baseUrl: string, token: string): string    // `${baseUrl}/api/auth/verify?token=…`, URL-encoded
export function emailText(link: string): { subject: string; text: string }  // short Vietnamese text: "Đăng nhập Thương Chiến Online", the link, "hết hạn sau 15 phút", "bỏ qua nếu không phải bạn"
export function verifyToken(row: { hash: string; expiresAt: number; usedAt: number | null } | undefined, token: string, now: number):
  'OK' | 'INVALID' | 'EXPIRED' | 'USED'                              // constant-time hash compare (crypto.timingSafeEqual)
```
No database code; no route code.

## Tests (`server/test/auth.test.ts`)
- normalizeEmail: `' A@B.vn '` → `a@b.vn`; rejects `''`, `'a@'`, `'@b.vn'`, 255 chars, spaces inside.
- tokens: 1 000 tokens are unique, base64url, hash is 64 hex, `hashToken(token) === hash`.
- verifyToken: OK; wrong token INVALID; `now >= expiresAt` EXPIRED; used USED; undefined row INVALID.
- loginLink encodes the token; emailText contains the link and the 15-minute note.
- memoryMailer records sends.

## Acceptance (run, paste summary lines)
- `npx vitest run test/auth.test.ts` inside `server`
Do not commit. Final report in the AGENTS.md shape.
