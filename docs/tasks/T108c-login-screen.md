# T108c — login screen for email magic link (design + React, props only)

Owner paths (touch nothing else): new `docs/design/screens/09-login.html`, new folder `apps/web/src/screens/login/**` (component + test). Do NOT touch App.tsx, `api/**`, other screens, server, packages. No dependencies. **Ponytail lite: full visual fidelity.**

## Read first
`docs/design/README.md`, `tokens.css`, `components.css`, `screens/00-components.html`, `screens/07-lobby.html` (closest: centered cards, inputs, alerts), `apps/web/src/screens/lobby/LobbyScreen.tsx` (props-only style, error mapping, a11y patterns to copy).

## Build
1. Mockup `09-login.html` (existing `tc-*` classes only): (a) start: card "Đăng nhập" with an email input, primary "Gửi liên kết đăng nhập", helper "Không cần mật khẩu. Liên kết hết hạn sau 15 phút."; (b) sent: "Kiểm tra hộp thư" with the masked email (`a***@gmail.com`), a "Gửi lại" button disabled with a 60 s countdown, "Đổi email"; (c) errors: invalid email, too many requests, network; (d) verifying ("Đang đăng nhập…") and link expired/used states with a "Gửi liên kết mới" action; (e) phone 390 px.
2. `LoginScreen.tsx` props: `stage: 'start' | 'sent' | 'verifying' | 'expired'`, `email?: string`, `resendIn: number`, `busy: boolean`, `error?: { code: string }`, `onSend(email)`, `onResend()`, `onChangeEmail()`. Error codes → Vietnamese: `BAD_EMAIL`, `LOGIN_LIMIT`, `TOKEN_EXPIRED`, `TOKEN_USED`, other → network message. Label on the input, `type="email"`, `autocomplete="email"`, `aria-live="polite"` for status/errors, 44 px targets, disabled while busy. Export a tiny `maskEmail(email)` helper.
3. Tests: each stage renders its copy; `maskEmail('anh@gmail.com') === 'a**@gmail.com'` (keep first char, mask the rest of the local part); onSend gets the trimmed email; resend disabled while `resendIn > 0`; each error code maps to its message.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
