# T100 — hide `eventRules` from public content (security review F09)

Owner paths (touch nothing else): `packages/contracts/src/api.ts` (`PublicContentSchema` only), `packages/content/src/public.ts`, `apps/web/src/screens/types.ts` (`PublicContent` type only), and tests: `packages/contracts/test/**`, `packages/content/test/**`, a new `server/test/public-content.test.ts`.
Do NOT edit `server/src/**` (another task has uncommitted edits there), `an-phu-m1.ts`, sim-core. No dependencies. Ponytail **full**. Coordinator approves this contract change: it is a removal from a public projection, no version bump needed beyond a line in `docs/contracts.md` "Changes" (you may edit that one line too).

## Why
`docs/reviews/security-server-pvp.md` F09: create-match and content responses include `eventRules` (first event week, gap range, warning accuracy). Players could infer hidden event timing. Seasons/calendar stay public.

## Do exactly this
1. `PublicContentSchema`: also strip `eventRules` (same destructuring as `cohorts`/`market`/`events`), so a response that carries it fails to parse.
2. `publicContent()` in `packages/content/src/public.ts`: also drop `eventRules`.
3. `PublicContent` type in `apps/web/src/screens/types.ts`: also omit `'eventRules'`. Check nothing in `apps/web/src` reads `content.eventRules` (grep); if something does, list it under Requests instead of changing it.
4. `docs/contracts.md` Changes: one line "0.9.1: public content no longer carries eventRules (F09)." and bump `packages/contracts/package.json` to 0.9.1.

## Tests
- contracts: `PublicContentSchema` rejects an object with `eventRules`; accepts the projection of An Phú.
- content: `publicContent(loadContent('an-phu-m1'))` has no `eventRules`, keeps seasons/calendar fields.
- server (new file, build the server the way existing server tests do): `POST /api/matches` response `content` and `GET /api/matches/:id/content` have no `eventRules` key.

## Acceptance (run, paste summary lines)
- `npm test -w packages/contracts`, `npm test -w packages/content`, `npx vitest run test/public-content.test.ts` inside `server`, `npm test -w apps/web`, `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
