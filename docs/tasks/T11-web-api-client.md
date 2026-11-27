# T11 — typed web API client + draft store (owner: `apps/web/src/api/**`, `apps/web/test/api.test.ts`)

Read `AGENTS.md` (Ponytail **full**), `docs/contracts.md`, `packages/contracts/src/api.ts`, `commands.ts`, `state.ts`, `report.ts`. GDD §2.1 (lines 112–122: drafts kept, undo before lock, no client timer as truth) and §10.3 (856–871). No UI in this task.

## Do exactly this (plain TS + React hooks only; no new dependency)
1. `apps/web/src/api/client.ts` — one function per endpoint in `api.ts`: `createMatch`, `startMatch`, `getState`, `putDraft`, `ready`, `getReport`. `fetch` with `credentials: 'include'`, base path `/api`, parse every response with the contract zod schema, throw `ApiError {status, code, message}` on `{error}` bodies or schema mismatch.
2. `apps/web/src/api/draft.ts` — a small draft store for the current round: `useDraft(matchId, round, version)` returning `{ commands, add(cmd), replace(type, key, cmd), undo(), clear(), save(), status: 'idle'|'saving'|'saved'|'conflict'|'error' }`. One command per (type + target key) — editing a delivery limit twice keeps the last. `save()` sends `putDraft` with `expectedVersion` and a fresh `idempotencyKey` (`crypto.randomUUID()`); on 409 status becomes `conflict` and the caller re-reads state. Persist the unsaved draft in `sessionStorage` keyed by match+round (wrapped in try/catch) so closing the tab does not lose confirmed edits (GDD §10.3).
3. `apps/web/src/api/useMatch.ts` — `useMatch(matchId)` polling `getState` every 2 s while phase is LOCKED/RESOLVING, otherwise on demand; exposes `secondsLeft` computed from server `phaseDeadline` minus the server time offset measured from the response `Date` header (never trusts the client clock alone).
4. Test `apps/web/test/api.test.ts` (vitest, mock `fetch` with `vi.fn`): client parses a valid state; `{error}` body throws ApiError with code; draft replace-by-key keeps one command; undo restores the previous list; 409 sets `conflict`. Pure logic of the draft store lives in a plain function (`reduceDraft`) so it is tested without React.

Run `npx vitest run apps/web/test` and `npm run typecheck -w apps/web`.
