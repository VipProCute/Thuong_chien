# T110a — "my matches" API + trustProxy from env

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/main.ts`, `packages/contracts/src/api.ts` (new DTO only), `packages/contracts/package.json` (0.9.4 → 0.9.5), `docs/contracts.md` (one line), `packages/contracts/test/**`, new `server/test/my-matches.test.ts`, `render.yaml` (one env var), `docs/DEPLOY.md` (one line). No dependencies. Ponytail **full**. Coordinator approves the DTO below.

## Do exactly this
1. Contracts: `MyMatchSchema = z.strictObject({ matchId: MatchIdSchema, mode: z.enum(['STANDARD_PVE','PVP']), phase: PhaseSchema, round, roomStatus: RoomStatusSchema.optional(), updatedAt: EpochMsSchema })`, `MyMatchesResponseSchema = z.strictObject({ matches: z.array(MyMatchSchema).max(20) })`. 0.9.5.
2. `GET /api/my/matches`: for the caller's owner id (cookie; logged-in accounts already adopt the account's owner id), list PvE matches they own and PvP rooms they hold a seat in, newest first, max 20, FINISHED included last; nothing about other players. No cookie → `{ matches: [] }`. Add an `updated_at` column to `matches` if there is none (set on every state write; per-dialect migration like the others).
3. `trustProxy`: `ServerDeps.trustProxy?: boolean | number`, passed to `Fastify({ trustProxy })`; `main.ts` reads `TC_TRUST_PROXY` (`1` → 1 hop); replace the existing `// shortcut:` comment; `render.yaml` sets `TC_TRUST_PROXY=1`; one line in DEPLOY.md.
4. Tests: own PvE match and PvP seat listed; another owner's match never listed; 21 matches → 20 newest; no cookie → empty; with `trustProxy: 1` and `X-Forwarded-For`, the per-IP limiter keys on the forwarded IP.

## Acceptance (run, paste summary lines)
- `npm test -w server`, `npm run typecheck -w server`, `npm test -w packages/contracts`
Do not commit. Final report in the AGENTS.md shape.
