# T20 — "next week" transition REPORT → PREPARE (owner: `packages/contracts/src/api.ts` + test, `server/src/app.ts` one route + test, `apps/web/src/api/client.ts` one function + test)

Read `AGENTS.md` (Ponytail **full**), GDD §2 state diagram + REPORT row (90–111) and §10.3 rule "dừng ở REPORT, không tự chạy tuần mới" (870).

1. Contract: `NextWeekResponseSchema = { state: OwnerMatchStateSchema }` in `api.ts`; route params reuse `MatchParamsSchema`.
2. Server: `POST /api/matches/:id/next` — ownership check; only from REPORT with round < 12 → round + 1, phase PREPARE, `phaseDeadline = now() + 30_000`, version + 1, in one transaction; FINISHED or any other phase → 409 `WRONG_PHASE`; calling it twice must not skip a week (second call gets 409 because the phase is already PREPARE). The weekly carry-over of policies is already in state; nothing else changes.
3. Client: `nextWeek(matchId)` parsed with the schema.
4. Tests: REPORT → PREPARE once; second call 409; foreign owner 404; FINISHED 409; deadline set from injected `now`.

Run `npm test -w packages/contracts`, `npm test -w server`, `npx vitest run apps/web/test`, `npm run typecheck`.
