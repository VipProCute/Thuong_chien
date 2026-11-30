# T108e — auth DTOs (contracts 0.9.3) + web client calls for magic-link login

Owner paths (touch nothing else): `packages/contracts/src/api.ts` (new auth schemas only), `packages/contracts/test/**` (new test), `packages/contracts/package.json` (0.9.2 → 0.9.3), `docs/contracts.md` (one Changes line), `apps/web/src/api/client.ts` (new calls only), `apps/web/test/**` (new test). Do NOT touch server, App.tsx, screens. No dependencies. Ponytail **full**. Coordinator approves this contract addition.

## Server routes (built next in T108b; code against exactly this)
- `POST /api/auth/request` body `{ email }` → 204; 400 `BAD_EMAIL`; 429 `LOGIN_LIMIT`. Always 204 for a valid email, whether or not an account exists (no account enumeration).
- `GET /api/auth/verify?token=…` (opened from the email) → sets the session cookie and redirects 302 to `/?login=ok`, or to `/?login=expired` / `/?login=used` / `/?login=invalid`.
- `GET /api/auth/me` → `{ account: { email } }` or 401 `NOT_SIGNED_IN`.
- `POST /api/auth/logout` → 204.

## Do exactly this
1. contracts `api.ts`: `EmailSchema = z.string().trim().toLowerCase().max(254).email()` (or the same regex as `server/src/auth.ts` `normalizeEmail` — read it and keep them consistent), `AuthRequestSchema = z.strictObject({ email: EmailSchema })`, `AccountViewSchema = z.strictObject({ email: EmailSchema })`, `MeResponseSchema = z.strictObject({ account: AccountViewSchema })`, `LoginResultSchema = z.enum(['ok','expired','used','invalid'])`; export types. Version 0.9.3 + Changes line.
2. web `client.ts`: `requestLogin(email)`, `getMe()` (returns `null` on 401 `NOT_SIGNED_IN`, throws `ApiError` otherwise), `logout()`; follow the existing request helper and error mapping. Plus `readLoginResult(search: string)` that parses `?login=` with `LoginResultSchema` (null if absent/invalid).
3. Tests: contracts — trims/lowercases email, rejects bad emails and extra keys; web — each call's method/path/body, 401→null, 429 → `ApiError('LOGIN_LIMIT')`, `readLoginResult('?login=ok')`.

## Acceptance (run, paste summary lines)
- `npm test -w packages/contracts`, `npm test -w apps/web`, `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
