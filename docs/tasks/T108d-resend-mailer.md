# T108d — Resend mailer adapter (fetch, no dependency) + deploy notes

Owner paths (touch nothing else): new `server/src/mailer-resend.ts`, new `server/test/mailer-resend.test.ts`, `docs/DEPLOY.md` (add an "Email login" section), `render.yaml` (env var keys only, values marked `sync: false`).
Do NOT touch `app.ts`, `auth.ts`, packages, web. No dependencies (global `fetch`). Ponytail **full**.

## Read first
`server/src/auth.ts` (`Mailer` interface), `docs/DEPLOY.md`, `render.yaml`.

## Do exactly this
1. `resendMailer({ apiKey, from, fetchImpl = fetch, timeoutMs = 10_000 }): Mailer` — `POST https://api.resend.com/emails` with `Authorization: Bearer <apiKey>`, JSON `{ from, to: [to], subject, text }`; throws a fixed `Error('MAIL_FAILED')` on non-2xx, network error or timeout (`AbortSignal.timeout`); never includes the API key or the email body in the thrown message or logs.
2. `mailerFromEnv(env = process.env): Mailer` — `RESEND_API_KEY` + `MAIL_FROM` set → `resendMailer`; otherwise a console mailer that prints only `login link for <masked email>: <link>` in non-production and **throws at startup** in production (`NODE_ENV=production` without a key must not silently drop logins). Reuse `memoryMailer` shape from `auth.ts` if helpful.
3. `render.yaml`: add `RESEND_API_KEY` and `MAIL_FROM` (and `TC_PUBLIC_URL` for building links) to `tc-api` with `sync: false`.
4. `docs/DEPLOY.md` "Email login": what the user must create (a Resend account, a verified sending domain or the test sender, an API key), which env vars, that keys go only into the Render dashboard, never into the repo.

## Tests (mock `fetchImpl`)
- sends the right URL, headers, body; 2xx resolves; 500 and a thrown fetch → `MAIL_FAILED` with no key in the message; timeout path aborts.
- `mailerFromEnv`: key+from → Resend; dev without key → console mailer; production without key → throws.

## Acceptance (run, paste summary lines)
- `npx vitest run test/mailer-resend.test.ts` inside `server`
Do not commit. Final report in the AGENTS.md shape.
