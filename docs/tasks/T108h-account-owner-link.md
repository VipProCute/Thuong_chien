# T108h — keep the account ↔ owner link when every session is logged out; tidy the used-link page

Owner paths (touch nothing else): `server/src/auth-store.ts`, `server/src/app.ts` (verify route only, if the store API changes), `server/test/auth-store.test.ts`, `server/test/auth-routes.test.ts`, `apps/web/src/screens/login/LoginScreen.tsx` (expired-stage copy only) + its test. No dependencies. Ponytail **full** (server), **lite** (the one UI tweak).

## Do exactly this
1. `accounts` gets `owner_id` (nullable; add with the same per-dialect migration style as other columns). On the first successful verify, set it to the browser's owner id; later verifies adopt `accounts.owner_id` (not the newest session). `ownerForAccount` reads the column. Existing rows: backfill from the newest session if null.
2. Test: sign in on device A, log out everywhere, sign in on device B → B adopts A's owner id and can read A's match.
3. Used/expired link page: the title and the alert show the same sentence twice. Keep the title ("Liên kết không còn hiệu lực") + one explanatory line; drop the duplicate alert text for `TOKEN_USED`/`TOKEN_EXPIRED` (keep the alert for other errors). Update the screen test.

## Acceptance (run, paste summary lines)
- `npm test -w server`, `npm run typecheck -w server`, `npm test -w apps/web`, `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
