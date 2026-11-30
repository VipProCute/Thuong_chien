T108c Login screen for email magic link (mockup + props-only React)
Scope: docs/design/screens/09-login.html, apps/web/src/screens/login/
What: Mockup and LoginScreen with start (email + "Gửi liên kết đăng nhập", no-password helper), sent (masked email, resend countdown, change email), verifying, expired/used, error states (BAD_EMAIL, LOGIN_LIMIT, TOKEN_EXPIRED, TOKEN_USED, network), phone layout; maskEmail helper; labelled email input with autocomplete, aria-live status, 44 px targets.
Tests: login tests 12 passed (coordinator); worker ran web 130/130 and typecheck. Mockup checked in the design preview.
Limits: not wired into App or the auth API yet (T108b/e).
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
